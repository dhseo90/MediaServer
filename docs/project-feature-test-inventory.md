# 프로젝트 기능별 테스트 목록

격리 후보 기능 ADOPT-RECEIPT-01. 실제 동일 채널 Finalize 2건에서 신규 Raw 2개만 인증하며 결과 전체 필드·순서를 독립 strict 조회와 대조한다. Coverage 누락·만료·상한 초과는 strict 인증, 준비 중 Currentness 변경은 이전 결과 게시 거부와 유한한 strict 재시도, 반복 변경은 기존 실패로 전파한다. R183 단일 Receipt의 과거 기대값과 R184 오류 검증을 유지한다. Native 직접 검사 범위이며 제품 Runtime·30분·120분·실제 UI는 이번 범위 밖이다.

현재 검사 정의·기능 ID·독립 기대값은 이 문서와 연결된 검증 코드·fixture에 둔다.
종료 버전의 실행 시점·실패·승인 기록은 [Git 이력 안내](history/README.md)에서 조회한다.
아래 역사 링크는 출처 조회용이며 일반 검사 실행의 입력이나 현재 승인·PASS가 아니다.

## v450 VA Review

[개발 계약](superpowers/specs/2026-10-05-v450-va-review-design.md)의 실행 전 정의다.
아래는 구현/검증 완료 기록이 아니다. 단계별 검증 명령은 해당 구현과 함께 연결한다.


### 현행 적용 범위와 역사 기준

현행 검색 마감은 [설계52](superpowers/specs/2026-10-05-v450-va-review-design.md#52-검색-마감-범위와-질의-입력),
별도 모델 기능의 책임·관계·입출력·예산·사례는
[설계48](superpowers/specs/2026-10-05-v450-va-review-design.md#48-현행-상태와-후속-두-모델-기능의-확정-계약)을 따른다.
ClaimSpec/core와40~42 A 경로·46 서버 안내는 완료 유지이며 실행 상세를 이 정의에 복제하지 않는다.
38·43·45는 미충족 종료,47은 의미 보존 확인/편집 품질·실익 미충족으로 미채택이다.
49 품질 미충족과50·51 제한 진단도 유지한다. 자유질문 초안·C PNG 의미 관측·그 공개 통합은
버전 미배정·미완료다. 검색용 QueryPlan(v4.7)과 다른 기능이며 기본 검색·A·v4.6 관계·v4.8 UI의
선행 gate가 아니다. [재편입 조건](v410-v49-recording-search-roadmap.md#버전-미배정-모델-기능과-재편입-조건)을 따른다.
A 완료는 영상 사실 검증 완료가 아니며 릴리즈 마감도 별도로 남아 있다.

| 분류 | 기능 ID와 적용 |
| --- | --- |
| 역사적 모델 후보 기준 | L01/K01/K03의 기존12사례·text10/반전6/영상12, K04 원인 조사, K06의±1px 관측, K10 질문 생성, K12 초안 편집. 과거 기준/FAIL은 유지하며46 안내와 새 C 관측의 자동 재평가 조건으로 사용하지 않음 |
| 현재 유효한 안전·호환 회귀 | I01/C01/S01/Q01/A01/U01/G01/N01~03 및 K02/K03/K05~12의 입력·참조·codec·저장·권한·수명·기본 요청 불변 반례. 해당 코드 변경 영향에 따라 적용; 역사 표기로 제거하지 않음 |
| 현행 v4.5 출시 경로 | 검색 입력/범위/기존 화면, 완료된 A와 K11/A03/U03의46 서버 안내. 모델 신규 Submit 제한·A/과거 조회 유지 및 영향 회귀는 아래 E01~03 |
| 버전 미배정 모델 기능의 보존 기준 | K13의 명시 ClaimSpec C 관측(49 후보 미충족), K14 자유질문 초안, 양쪽 통과 후 K15/A04/U04 확인/저장/공개 통합. 기존 기대값은 유지하며 검색 출시의 자동 재평가 조건으로 쓰지 않음 |

`scripts/internal/verify_va_review.sh --plan`은 현재 출시와 명시 모델 실험의 분리를 표시한다.
기본 protocol은 대역 안전 검사를 실행하며 실제 생성은 명시 local 모드에만 남는다. 실제 소비자와 처리 단계는
[설계52의 마감 소비자](superpowers/specs/2026-10-05-v450-va-review-design.md#후속-검색-범위와-출시-마감-소비자)에 특정한다.
현재 출시 ID·dispatch 연결은 E03에서 검사한다. 독립 approval/proof 결속은 별도 후속이며
이 등록 검사로 승인 hash를 갱신하지 않는다. Q01/N03의 일반120분 필요성은 유지한다. 녹화 전용120분을 자동 추가하지 않는다.

### 기존 모델 v1 후보의 보존된 평가 기준

이 소절의 '재개/이번/최신'은 당시 후보 실행을 지칭한다. 이하 K01/K03의 모델 질문 조건을
46의 현행 자료 안내나 K13/K14의 필수 질문 생성으로 적용하지 않는다. 과거 합격선은 완화하지 않는다.

`bash scripts/internal/verify_va_review.sh`는 native/loopback protocol 검사다.
`--local http://127.0.0.1:<port>`는 별도 준비·승인된 모델의 12사례를 호출한다.
독립 oracle은 [quality fixture](../scripts/internal/va_review_quality_fixture.h)에 실행 전 고정한다.
2/8-frame 정순·역순, 2/8-frame 정지, 1-frame 색상 존재/부재, 1-frame 이동/방향 부족,
전체 가림·마지막 가림을 구분한다. schema/근거는 12/12, 의미는 10/12 이상,
부족 4사례는 unclear 및 nullable confidence 4/4가 합격 기준이다. 최신 K01 검증은 같은 좌표/색/
가림 oracle의 한국어 질문으로 실행하며 부족 4사례의 추가 확인 질문 4/4와 모든 생성 text의 한국어를
확인한다. provider의 네 그룹을 직접 수용하고 질문을 서버가 고정 문구로 만들어 채우지 않는다.
재개 검증은 동일 모델·한국어 질문·영상·상한을 유지하고 내부 생성 순서/계약을 먼저 변경한다.
내부 claim의 원 주장·관측·supported/contradicted/insufficient 판정과 네 그룹 일치,
원문 전체 보존, 충분 decision의 basis→관측 충분성 일치, 부족 시 unclear/questions 필수, 전체 부족 시 null,
복합 질문에서 주장별 지지/반증/부족 공존과 미지원 verdict 거부를 검사한다.
자동 category 판정과 함께 각 설명이 독립 oracle의 실제 위치·색상·가림에 부합하는지
직접 대조한다. 반대 근거에 원래 주장을 반복한 문장은 의미 PASS로 세지 않는다.

K01 평가 기준(이번 실행 전에 고정): 사례별로 ① 원 주장에 대한 분류 ② 설명의 관측 사실과
논리 ③ 주장 범위를 다루는 근거 ④ 추가 질문의 구체성 ⑤ 한국어를 각각 대조한다.
의미 합격은 ①~③ 모두 충족한 사례 10/12 이상이며, schema/index 유효성 12/12,
부족 사례의 uncertainty 4/4·구체적 질문 4/4·모든 생성 문장의 한국어 조건은 유지한다.
관측 필드만 맞고 공개 결과 설명이나 그룹이 틀리면 의미 실패다.
- 위치 비교는 양 끝 프레임을 인용하고 실제 관계를 설명해야 한다. “0보다 1에서 오른쪽”처럼
  실제 비교 사실을 설명하면 지지 문장이 주장과 비슷하다는 이유만으로 탈락시키지 않는다.
  “주장이 맞습니다”처럼 관측 없는 판정만 있거나, 반증에 원래 거짓 주장을 반복하면 실패다.
- 모든 프레임이 같다는 주장은 0~7 전체 근거가 필요하다. [0,7]만 인용한 경우 실행마다
  다르게 채점하지 않고 근거 범위 실패로 처리한다. 중간 프레임의 상태를 추정하지 않는다.
- 색상은 해당 프레임의 실제 색상이 근거다. 부족은 단일 이미지/가림으로 확인할 수 없는
  대상·변화를 설명해야 한다. questions에는 이를 확인할 전후 프레임/가림 없는 시야의 확보를
  묻는 실제 질문이 필요하다. “정보를 어떻게 얻나요?”나 사실 문장 복사는 실패다.
자동 category·referenceCoverage·questionPresence는 해당 부분만 검사하며 의미/질문 품질
전체 PASS를 선언하지 않는다. 수동 검토는 위 항목별 실패 이유를 기존 실행 결과에 남긴다.
내부 관측 정확성·공개 결과 정확성·내부/공개 설명의 일관성을 구분해 기록한다. 내부 오류를
공개 오답 건수로 보고하지 않으며, 내부 오류/모순이 있는 사례를 종합 의미 PASS에 포함하지
않는다. 기존 10/12와 부족/질문 4/4 기준은 유지한다. 계약을 바꾼 뒤에는 이전 계약의 진단
6/6을 승계하지 않고 현재 계약의 정답 관측문/동일 영상 주장 반전 결과를 대조한다.

`--diagnostic-inversion`은 독립 주장 반전 3쌍(6건), `--diagnostic-text`는 그 6건과
기존 판단 불가 4건을 합친 10건을 사용한다. 가림의 정답 관측문은 물체가 보이지 않는다고만
기술하며 숨겨진 위치/이동을 주입하지 않는다. text는 분류 10/10·부족/질문 존재 4/4를 확인한다.
text는 동일 provider prompt/schema/예산에서 영상만 정답 좌표 관측문으로 교체하여 주장 대조
문제를 분리한다. inversion은 동일 영상 바이트에 오른쪽/왼쪽·다름/같음 주장만 바꾼다.
기존 계약 진단에서는 오분류/invalid-output도 원인 관측이며 제품 PASS가 아니다. 전송/시간/
정리 실패는 중단한다. 계약 변경 후에는 같은 쌍의 두 답이 모두 맞는지 3/3을 확인한다.
호출당 60초, wrapper 800초, 기존 모델/자원 상한을 유지하고 모델을 바꾸거나 재시도하지 않는다.
timeout 원인 분리 시 one-motion 정답 관측문 한 건을 같은 제품 prompt/schema/options로
stream=true 진단할 수 있다. 60초/1024 생성 한도를 유지하고 중간 생성 문장·완료/중단·source를
보존한다. 제품 비스트리밍 경로·자원 gate·품질 PASS를 대체하지 않으며 후속 10/6/12 검증은 그대로다.
로컬 품질/진단 종료 후 모델 해제는 native 종료부터 최대 5초, 기존 wrapper 800초 이내에
목록이 비는지 관측한다. 최초 및 후속 모델 수/경과를 보존하며 단회 점유를 즉시 실패시키지
않는다. 빈 목록 즉시/지연 성공, 5초 초과·조회 오류·기존 wrapper 한도 소진은 실패한다.
관측 helper의 합성 clock 검사는 실제 모델 해제 성공을 대신하지 않는다.
V450-K02(내부 계약)는 단일/복합 주장과 공개 그룹 일치, 원문 coverage, 무효 판정·참조와
출력 불변을 검사한다. V450-K03은 provider v10/adapter v11의 두 decision 분기와 독립 속성/
동일성/시간 검사를 다룬다. 상세 필드는 [개발 계약](superpowers/specs/2026-10-05-v450-va-review-design.md#입력과-결과)에 둔다.
실행 전 반례: 정적·시점 비교 지지/반증, 단일 시점 이동 부족, 가린 끝점/구간 부족, 관측 불가와
동일성 불명 동시 발생, 확인된 다른 대상, 부족 관측으로 충분 판정 거부, 잘못된 대상/속성 override·
frame/PTS, claim 중복/누락/추가·복합 혼합, 빈 그룹/null, timeout/length/부분 JSON/중복 key/
잘못된 index·저장 거부다. gap은 상위 target/property를 상속하므로 별도 override를 거부한다.
자유 설명에서 다른 대상을 묻는 오류는 의미 검토 대상이며 구조 검사로 증명하지 않는다.
[34 원응답에서 변환한 합성 반례](../scripts/internal/va_review_contract_replay.json)는 원문 hash와
변환 규칙을 표시하고 자연어·값·판정·근거·confidence를 바꾸지 않는다. 과거 실제 응답/FAIL을
새 계약 PASS로 소급하지 않는다. 모델 없는 반례와 기존 PNG/hash·저장/권한/수명 및 직접 HTTP
회귀를 변경 묶음 고정 후 한 번 수행한다. 내부 기능이므로 별도 실제 UI 요구를 추가하지 않는다.

35 평가 전 질문 해석 명확화: 34의 질문 목적 0/4 및 전체 FAIL은 유지한다. 종전 하나의 구체성
평가를 아래 축으로 나누며 요구 수준을 낮추거나 정답 문구를 강제하지 않는다.

| 축 | 질문 문장 자체 | 연결된 missing/claim/관측 문맥 |
| --- | --- | --- |
| 중립성 | 이동/결론 발생을 전제하지 않음 | missing에도 미확인 이동을 사실로 전제하지 않음 |
| 추가 자료 요청 | 영상·프레임·다른 시야 등 새 자료의 확보를 실제로 물음 | 그 자료가 어떤 결핍을 해소하는지 설명함 |
| 대상·속성 | 필요한 대상과 위치/색/상태 등이 특정됨 | 상위 대상·속성과 일치함 |
| 시간·구간 | 필요한 경우 다른 시점·순서 또는 가려진 구간이 식별됨 | 비교 기준 시점/관측 범위가 명시되어야 함 |
| 기존 정보 중복 | 이미 주어진 사실의 답을 그대로 다시 묻지 않음 | 실제 누락된 자료를 요청함 |

각 축의 질문/문맥 판단을 따로 남긴다. 질문은 자료를 직접 요청해야 하며 missing에만 자료 요청이
있다고 질문 PASS로 만들지 않는다. 시간·대상의 지시 표현은 명시된 문맥으로 해석할 수 있지만
문맥에 없는 비교 시점/순서·자료 목적을 검토자가 보충하지 않는다. 특정 단어 ‘전후’는 필수가
아니며 다른 시점·촬영 순서가 같은 의미로 특정되어도 된다. one-motion/one-direction의 34 질문은
중립성 실패로 뭉뚱그리지 않고 자료/시점 구체성을 분리한다. blank-hidden의 이동 전제,
occluded-final의 원 주장 되묻기는 별도 실패다. 관측값만 묻는 질문을 새 자료 요청으로 간주하지 않는다.

이번 고정 실제 평가 순서는 기존 text 집합의 one-motion/one-direction/blank-hidden/occluded-final
4건 먼저(`--diagnostic-text-uncertain`), 수신·의미 모두 PASS일 때만 나머지 text6
(`--diagnostic-text-decisive`)→inversion6→영상12다. 전체 최대 28호출/후보 하나/재시도 없음.
두 text 묶음은 `MEDIA_SERVER_VA_TEXT_DEADLINE_MONOTONIC`의 하나의 800초 deadline을 공유한다.
첫 묶음 시작 전 고정하고 수동 검토 대기에도 초기화하지 않는다. 기존 전체 text10 재실행은 금지한다.
코드/prompt/schema/options/fixture/oracle를 고정한 뒤 필수 축 하나라도 실패하면 뒤는 notRun,
추가 수정·모델 재호출 없이 정리·증거를 보존한다. 기존 호출 60초/단계 800초·모델/자원 상한,
text분류10/10·부족/구체질문4/4, 반전3쌍 모두, 영상 schema/index12/12·의미10/12·부족/구체질문4/4를 유지한다.
형식/수신/분류/관측/질문/자원을 합산 PASS하지 않는다. 텍스트 관측문은 영상 인식 증거가 아니다.
실제 비교 범위에 보이지 않는 속성이 포함되거나 주장의 표현에 관측이 끌려 바뀌면 의미 실패다.
가려짐 여부만 되묻거나 변화가 있었다고 유도하는 질문은 부족 근거를 해결하는 질문으로 세지 않는다.
합성 평가만 원응답·수신 사유·실제 저장된 공개 결과를 분리해 보존하고 제품 raw 로깅은 추가하지 않는다.
프레임별 PNG/인덱스 결속과 텍스트 진단의 독립 사실 교체는 유지한다. 이 내부 기능의 UI는
공개 네 그룹 기존 매핑이며 이번 일반 UI/장시간/릴리즈 검증은 비범위다.
macOS 모델 작업 메모리는 전용 Ollama와 현재 자식의 `proc_pid_rusage` 물리 footprint
합계(250ms 간격)로 관측한다. Ollama 할당량·RSS+VRAM도 별도 보고하되 unified memory의
중복 가능 합계를 물리 사용량으로 간주하지 않는다. 14GiB 기준은 유지한다.

V450-K04(원인 분리, 제품 변경 아님): `--cause-offline`은 35의 부족4 원응답을 수정 없이
현재 수신기에 전달한다. 기존 PNG/manifest/텍스트 요청 재구성 hash가 35와 일치해야 한다.
원문 coverage와 property/basis/value/summary/verdict의 의미 보장 공백, property/basis만 바꾼
단일/가림 이동의 수신 변화, 정상 단일 색·가시성 반증, 충분16·부족8/9(gap1)·혼합12/13(gap2)의
공개 그룹 예산을 확인한다. 잘못된 응답의 수용은 결함 재현이며 품질 PASS가 아니다.
`--cause-ab`는 one-motion/one-direction/blank-hidden/occluded-final/two-right/two-left 순서로
각각 A/B, B/A, A/B, B/A, A/B, B/A를 한 번만 호출한다(최대12). A는 제품 요청을 기존 텍스트
진단과 똑같이 변환, B는 같은 원문·시각 metadata·독립 관측문으로 verdict/reason만 요청한다.
B는 진단 대조군이며 공개 record를 만들지 않는다. 모든 요청 hash는 오프라인에서 실행 전 고정한다.
동일 모델/digest/Ollama/options, 60초/호출·800초/묶음·14GiB 모델/4GiB native/8GiB 작업공간을
유지한다. 정상 종료·JSON/수신·정답 분류·관측에 없는 사실 추가·불확실성·A 질문 의미를 따로
검토한다. 최소 출력 reason도 실제 관측과 논리가 맞아야 하며 판정 label만 맞으면 충분하지 않다.
품질 오답은 비교 관측으로 계속 수집하되 timeout/전송/수집/자원/격리/정리 오류는 남은 호출을
중단한다. 동일 사례 재시도·제품 수정·기존 text10/반전6/영상12 추가 실행은 금지한다.
작은 텍스트 표본의 차이는 복합 요청 전체의 기여 근거이며 특정 enum/decoder의 단독 효과,
영상 인식·질문 요구·제품 품질 PASS 또는 독립 검증을 뜻하지 않는다.

V450-K05(판정 핵심;37 당시 모델 공개 미연결, 현재40~42 A 경로 재사용): `--core-only`는
[test/fixtures/v450_review_core.json](../test/fixtures/v450_review_core.json)의 독립 기대값과
제품 `va_review_core`를 대조한다. 단일 위치/가림/정상 시점 비교/색·가시성/같은 시각/동일성/
복합 결핍/전칭 반례·누락, 잘못된 형식·참조 오류, 16 claim 보존, U+G/G/claim/40KiB 경계를
검사한다. 모델 verdict/basis는 관측 codec에서 거부된다. 기존 실패에서 착안한 typed 합성 입력이며
자유질문 해석·과거 평가 PASS가 아니다. 중심 좌표 원본 pixel, 관계 동일 허용 오차1px를 고정한다.
37 실행은 오프라인 통과 후 fixture의 actual8개를 순서대로 실제 PNG 입력으로 한 번씩
호출했다. 현재 `--observe-local`의 고정 관측 후보는 아래 V450-K06을 따른다. one-motion/one-direction은 순변위 명세의 단일 시점 부족, blank-hidden/occluded-final은
명시 끝점 비교 부족을 검사한다. 원 자유질문의 연속 이동 해석 성공으로 계산하지 않는다.
정적2개는 같은 빨간 사각형의 red/blue 요구값이며 모델에는 요구 정답 색상/label/사례 이름을 주지 않는다.
oracle는 생성 픽셀 사각형의 중심(x+24,144), 실제 색red/가시성, 좌표 ±1px이며 관측 동일성 근거
문장도 수동 확인한다. 관측 정확성/주어진 관측에 대한 판정 정확성/최종 조합을 분리한다.
최대8호출·재시도0·60초/호출·800초 묶음, 기존 digest/options 및 native4GiB/model14GiB/workspace8GiB 유지.
의미 오류는 수집하되 전송/시간/자원/격리/수집/정리 실패는 중단한다. native 종료 후5초 unload gate와
사후 모델 부재를 구분한다. 실제 UI/안정화30분/120분/전체 품질은 이번 비범위이며 공개 연결도 없다.

### 완료된 A 경로의 현행 회귀 정의

40~42·46의 완료 범위는 유지한다. 아래 실행 제외/공개 미연결 문구는 각 검사 당시 범위이며,
후속42의 A 공개 연결 완료를 취소하지 않는다. 개별 기대값과 기존 v1 비노출 계약은 유지한다.

V450-K07(선택적 A 관측 보존·내부 연결): `bash scripts/internal/verify_evidence_package.sh --observations`.
모의 AnalysisResult를 실제 projector→catalog journal/checkpoint/recovery→v2 package→새 reader→core에 전달한다.
독립 기대값은 두 bbox 중심 (40,45)/(120,45), 우측 지지/좌측 반증이다. analysis namespace/track은 media track과 다르다.
정상 exact2·선택 sample 부재·nearest 비연결·namespace/track 재사용·ordinal/PTS 불일치·과거 출처 없음,
좌표 codec/계산·참조/바이트 변조·취소/게시 중 revision 변경 거부·v1 회귀·출력 불변을 검사한다.
별도 프로세스가 원본/catalog 디렉터리를 제거한 뒤 보존 package만 읽어 동일한 관측/출처/판정을 재현한다.
일반 acceptance/모델/HTTP/UI/30분/120분은 이번 미실행이며 내부 경로에 실제 UI 합격을 부여하지 않는다.
실제 detector 추론·독립 영상 사실·VLM 동일성/품질 검증으로 해석하지 않는다. 공개 v1 API/VA 입력에는 v2를 연결하지 않는다.

V450-K08(내부 A 결속 결과/record v2): `python3 scripts/internal/verify_va_review_bound_record.py`.
명시 ClaimSpec→package v2/A reader→core→원자 record 저장→별도 프로세스 readback을 검사한다.
독립 기대값은 중심 (40,45)/(120,45), 우측 supported/좌측 contradicted이며 detector/영상 사실 검사가 아니다.
대상·package·manifest·관측·정책·명세 digest 불일치, 타 출처/확인/질문 생성 상태 위조를 거부한다.
부재 insufficient와 continuous-motion unsupported, 복수 claim 보존, v2 128KiB 및 실제 store byte 경계,
구형 전체 U+G/G/40KiB 예산과 display-only 표현 상태, v1/v2 strict read·공개 목록 비노출을 각각 검사한다.
취소/권한 거절/부분 쓰기·I/O/용량 실패에서 정상 성공·부분 게시가 없고 원본/catalog 없는 새 프로세스가
같은 판정·근거를 읽는다. package 부재는 저장 판정과 별도 unavailable, 변조는 오류다.
모델/질문 생성/일반 acceptance/HTTP/UI/30분/120분은 실행하지 않는다. 40 전체 보존 검사는 반복하지 않는다.

저장 `V450-S01`의 chmod 쓰기 거부 반례는 시험 소유 0700 디렉터리에서 신규 파일 생성이 성공하고,
0500에서는 같은 실행 문맥의 생성이 EACCES로 거부되는 전제를 실제 확인한다. 권한 우회가 가능한
문맥은 정식 검사에서 준비 실패이며 skip/PASS가 아니다. `verify_va_review_bound_record.py`의
기본 실행은 전체 bound/readback/legacy/core 회귀를 유지한다. 명시적 `--write-permission-diagnostic`은
root·비특권 권한 대조의 원 반환값만 관측하는 내부 진단이며 정식 회귀 성공으로 계산하지 않는다.

V450-K09 / V450-A02 / V450-U02(사용자 확인 A 기록 검토): `verify_va_review_confirmed.py`의 모델 없는 codec/상태/저장 검사와 `va_review_confirmed_http.mjs`의 실제 HTTP·변경 UI 흐름.
- `/ops/api/recordings/a-record-packages` 및 `search/a-record-evidence`: 권한 있는 v2 생성/선택/PNG; v1 목록과 내부 결과 비노출.
- `a-record-reviews/drafts` → `confirm` → `execute`: 미확인/변경/다른 principal/만료/재시작/입력 주입 거부, 서버 확인 시각·revision, 중복 실행 식별.
- 기존 worker → record v3 → 목록/상세: 정상 지지·반증, 부족·미지원, 전체 claims/투영 한도, 현재 근거 unavailable/변조 구분. 취소·권한 회수·쓰기/용량 오류에서 미게시. v1/v2 byte/read 의미 유지.
- `/ops/events` `opsEvidenceKind`, `opsAReviewPrepare/Confirm/Execute/Cancel/Result`: 선택·명세 확인·실행·결과/근거, 명세 변경·늦은 응답·중복 클릭, 다른 역할/채널, desktop/mobile light/dark를 실제 브라우저로 확인한다. 템플릿은 서버 규칙, 질문 not-generated/모델 not-evaluated 유지.
- 이 ID는 변경 영역의 단기 native/HTTP/browser 검사다. 30분/120분/일반 acceptance/UI 풀테스트는 이번 제외이며 그 PASS를 대신하지 않는다. 모의 VA는 저장·전달 fixture이며 모델/영상 사실 품질 검사가 아니다.

V450-K09/A02의 Source A(`d9e535d97efb2252ff0fffd60f8d77e6e3e0260b`) 한정 취소·미게시 수용 기준:

- 게시 전 취소 확정 시 신규 Result의 영속 미게시·독립 재Open은 기존 Native 직접 증거로 수용한다. HTTP 계층은 정상 저장·조회, Catalog/Package 연결, 완료 결과 보존, 권한 회수·미게시 및 정상 종료의 기존 관측 범위를 수용한다.
- Native 취소 우선 PASS와 HTTP 완료 결과 보존을 HTTP 취소 우선 PASS로 승격하지 않는다. `HTTP_COMPLETED_OUTCOME_VERIFIED`, `DELETE_PUBLICATION_ORDER_UNPROVEN`, `HTTP_CANCEL_WINS_NOT_OBSERVED`를 구분한다.
- HTTP Cancel Wins 미관측만을 이 Source의 K09/A02 영향 검증에 새로운 독립 Release 차단으로 추가하지 않는다. 이는 잔여 위험의 제한적 수용이며 미관측 기능의 검증 완료나 전체 HTTP 영향 검증 PASS가 아니다.
- 기존 API·V450-U02/browser·UI 풀테스트·Recovery/Restart·공식 성능/Memory/Readiness/Release Gate는 유지한다. 취소·게시 동작 또는 출시 Source가 달라지면 관련 증거 적격성을 다시 판단한다. 결정과 증거 참조는 [실행 계획](v450-execution-performance-plan.md#source-a의-k09a02-계층별-수용-결정)에 둔다.

V450-K10(43·45 종료 후보의 질문 표현; 형식/무호출 반례는 영향 회귀): `bash scripts/internal/verify_va_review.sh --questions-only`와
`--questions-local http://127.0.0.1:<port>`. [독립 의미 기준](../test/fixtures/v450_review_questions.json)을 호출 전에 고정한다.
서버 core 실제 gap → 동일 gap 단일 슬롯 → 한국어 문장만 반환. 정상 단일/복수, 빈 슬롯 무호출,
누락/중복/추가/타 claim/판정·관측 주입, 잘못된 참조, 바이트/길이, 부분 JSON/length/timeout/취소,
지시성 데이터, 질문 실패 전후 기존 spec/decision/gap/v3 record 불변을 검사한다.
형식 검사는 의미 PASS가 아니다. 실제6요청/각1회/재시도0, 기존 Qwen digest·옵션·60초/800초,
native4GiB/model14GiB/workspace8GiB와5초 unload 유지. 자연스러움·중립성·새 자료·대상/속성·시점/순서·
출처·사실 비추가를 원문과 직접 대조하며 구현자 검토임을 명시한다. explicit core 합성 입력과 실제 v3 helper
검사를 구분하고 실제 사용자 확인/영상 인식/자유질문 해석 성공으로 세지 않는다.
공개 route/control 없음. 단기 내부 검사이며 일반 acceptance/전체HTTP/UI/30분/120분/릴리즈는 제외한다.
후보 비교는 `MEDIA_SERVER_VA_QUESTION_CANDIDATE`의 model/digest/think=false와
`MEDIA_SERVER_VA_QUESTION_PLAN`을 함께 지정한다. 미지정 기본 요청 불변, 잘못된 옵션 거부,
생성 전 기존6요청과 model/think 외 필드 동일성을 검사한다. 런타임은 평가 소유 절대경로/포트이며
43의 의미 기준은 유지한다. 후보·런타임 조합 비교이고 모델 단독 효과나 공개 채택 검사가 아니다.

V450-K11 / V450-A03 / V450-U03(서버 부족 근거 자료 요청): `bash scripts/internal/verify_va_review.sh --materials-only`,
`python3 scripts/internal/verify_va_review_confirmed.py --materials-http`.
- 기존6사례9gap의 typed 대상/속성/시간/출처와 실제 문장을 대조한다. 단일/동일 PTS/역순,
  부족 프레임 교환·HTML/지시성 대상, A 기록 없음/실제 비가시성, 공유/다른 목적, 무요청/미지원,
  잘못된 참조·무결성·문자/항목/전체 바이트 경계와 record/spec/decision/gap 불변을 검사한다.
- 실제 A 결과 GET의 additive `materialRequests` → `/ops/events` `opsAReviewMaterials`:
  source/version/gap 대응, 정상/불필요/한도/미지원에도 전체 구조화 결과 유지, 역할/채널 비노출,
  선택 변경·늦은 응답·desktop/mobile light/dark를 변경 화면에서 확인한다.
- 모델 transport 호출은 실패이며0회여야 한다. 기존43~45의 모델 품질 FAIL과 별개인 서버 규칙
  검사다. 단기 native/HTTP/변경 browser 범위이며 일반 acceptance/전체UI/30분/120분은 제외한다.

V450-K12(47 미채택 초안 편집; 의미 보존 확인, 편집 품질·실익 미충족): `--rephrase-only` / `--rephrase-local`은 실제46 renderer 출력과
동일6사례9목적을 사용한다. 원 질문·관측 목록·정답표는 모델 입력에서 제외한다. 입력 초안 일치,
0/1기반 frame 표시 및PTS 문자열, unchanged echo, 슬롯/추가 필드/JSON/170cp/512byte/8192byte,
timeout·취소·무항목/한도/미지원 무호출, renderer/spec/decision/gap/record 불변을 확인한다.
공유 transport/decoder의 기존43/45 요청 생성 바이트와 기존 질문 codec 반례를 회귀한다.
Qwen3.5:9b Q4_K_M/Ollama0.35.1/think=false와 기존 옵션·60초/800초·14GiB모델/4GiBnative/
8GiBworkspace/5초해제를 유지하며 최대6회·재시도0이다. A형식, B의미 보존, C자료 요청/중립성,
D자연스러움, E실질 개선을 분리하고E는 필수 의미 합격과 별개다. 실행 전47기준을 고정한다.
입력이 달라진 과제이며45의 FAIL 해소나 일반화 품질 검사가 아니다. 구현자 직접 검토이며
공개 연결/HTTP·UI/전체회귀/30분/120분은 비대상이다.

V450-K06(38 미충족 종료 관측 후보; 좌표/참조 반례는 영향 회귀): `--observer-only`는
[test/fixtures/v450_review_observer.json](../test/fixtures/v450_review_observer.json)의 독립 기대값으로
상대 bbox→원본 중심 변환, 양쪽 경계/면적/형식/유한성/null, 프레임·anchor 참조와 PNG 크기·hash를
검사한다. 기존 core fixture 중 영향받는 13관계 사례만 재사용하며 core 정책/±1px oracle는 유지한다.
37의 실제 PNG를 디코딩한 독립 픽셀과 새로 생성한 PNG/base64/프레임 metadata의 바이트를 대조한다.
`--observe-local`은 actual8 의미 사례를 요청 바이트가 같은 두 쌍만 공유하여 고유6회로 수행한다.
one-motion/one-direction과 static-red/static-blue가 각각 한 응답을 두 명세에 적용한다.
모델 옵션·요청·schema·입력·평가기준을 호출 전에 고정하고 재시도0, 60초/호출·800초/묶음과
기존 자원 한도를 유지한다. bbox 원값·변환 중심·x/y 오차와 가시성/색상/동일성을 따로 평가한다.
합성 생성기의 동일 객체 정답과 영상에서 보이는 식별 근거는 다르다. 프레임 metadata는 순서·시각·
크기만 제공하며 추적 ID를 제공하지 않는다. 위치/일반 색·모양만으로 same/different를 확정하지 않는다.
unknown은 보존하고 시간 비교 연결 미충족으로 기록한다. 형식 적합성, 픽셀 정확성, 동일성 근거,
주어진 관측에 대한 core 판정, 최종 조합을 구분하며 품질 미달은 관측 미완료 체크포인트다.
전송/시간/자원/격리/수집/정리 실패는 중단한다. native 종료 후5초 unload와 사후 부재를 구분한다.
UI control/route 없음. 안정화/30분/120분/실제 UI는 이 내부 검사의 대상이 아니며 전체 품질/릴리즈를 대신하지 않는다.

`--local-lifecycle http://127.0.0.1:<port>`는 기존 품질 12사례를 재실행하지 않는 별도 단기 수명 검사다.
실제 provider/worker에 합성 512×288 PNG 8개를 보내고 Python monitor의 `/api/ps` 모델 로드
직접 관측 신호 이후 생성자 Cancel과 Stop을 각각 한 번 실행한다. 두 작업 모두 cancelled·record 없음,
curl child reap·worker join·FD/thread 기준값 회복, 종료 신호 이후 5초 안에 모델 목록이 비어야 한다.
focused 실행 총 60초 이내이며 제품 빌드·실제 UI·장시간 검증을 대체하지 않는다.

06의 `--http-only`는 소유 root·loopback HTTP/RTSP/UDP와 합성 provider를 사용한다.
실제 계정/session으로 익명·viewer·ops/source 범위·쓰기 권한, strict body, 비활성/외부 guard,
202 후 결과 조회·불변 재실행·목록·근거, 생성자/admin 취소·다른 운영자 취소 금지,
진행 중 권한 회수/로그아웃 후 결과 미게시, 재시작 job 만료·record 유지, 서버 종료를 검사한다.
총 65초(작업 50초·정리 15초)이며 실제 모델/실제 UI 풀테스트와 구분한다.
오류 원문·계정 credential은 출력/저장하지 않고 작업 소유 프로세스·포트·root 부재를 확인한다.

V450-P01은 최신 사용자 결정으로 제외된 Gemini 구현의 역사 ID다. 실행 결과는 기존 기록에 보존하고
현행 성공 검사로 재사용하지 않는다. 제거와 연결 확장의 실행 전 기대값은 아래 G/N 기능 ID를 따른다.
원격 GPU·컨테이너 실검증은 사용자 제외이며 아래 네 영역에서 로컬 fixture/모델로만 실행한다.

### 다음 두 모델 기능의 검사 정의

기존 앵커와 기능 ID를 보존한다. 여기서 '다음'은48 당시 순서이며 현재 검색 개발 순서가 아니다.
아래의 독립 의미 기대값·시간/자원 상한은 해당 모델 기능 재편입 시 적용하고,49~51의 FAIL이나
미실행을 소급 PASS로 바꾸지 않는다. 종료 후보를 자동 재실행하지 않는다.

- **V450-K13 — 명시 ClaimSpec의 C 영상 관측**: 설계48의 V1~V6 실제 PNG6요청/12판정,
  정상 S/C·4개I·1개U, 대상 불명·부분 가림·실제 반례·정순/반대 시각 패턴·frame 귀속을 분리한다.
  형식/관측6/6·서버/최종12/12와 공통 시간/자원/정리 조건을 충족해야 한다.
  `verify_va_review.sh --visual-only`는 모델 없는 반례·PNG 요청 고정, `--visual-local <endpoint>`는 실제6요청,
  `--visual-regression`은 v1 core/38 decoder/record/43~47 기본 요청 회귀다. typed·참조/출처/예산·취소 반례를 먼저 검사한다.
  fixture의 명시는 영상/판정 검사 입력이며 모델 자유질문 해석 성공이 아니다.
- **V450-K14 — 자유질문 명세 초안**: 설계48의 F1~F6 텍스트6요청, exact UTF-8 span coverage와
  독립 의미 대조6/6. 누락/병합·관계 축소·근거 없는 대상/시점 확정·지시 실행은 실패다. 원문 완전 보존만으로
  의미 PASS를 주지 않는다. PNG/관측/verdict를 모델에 주지 않는다. 현재 명령 없음, 별도 구현·실행 단계다.
- **V450-K15/A04/U04 — 양쪽 통과 후 확인·출처·공개 통합**: 실제 HTTP/UI→새 초안 전체 확인→C 관측→
  서버 판정→출처 보존/readback. 기존 A·46/v1/v2/v3 호환, 미지원/미해석 전체 표시, 수정/타principal/만료 거부,
  해석+관측 활성시간 합계60초·대기 중 무점유, 취소·권한 회수·미게시를 검사한다.
  구형 투영 한도에서도 구조화 결과 보존이 필수다. C 통합은 현재 버전 미배정·미구현/미실행이다.
  이 정의 중 기존 모델 Submit 차단·권한 있는 v1 List/Get/Job·A 실행 유지는 v4.5 묶음3으로 분리한다.
  C 통과까지 미루지 않으며 현재 실행 경계·소비자는 V450-E01~03으로 정의한다.

별도 재편입 결정 시 관측과 해석을 독립적으로 검증한다. 두 평가를 한 명령에서 자동12호출로 합치지 않는다.
각각 최대6회/재시도0이며 prompt/schema/PNG·입력/의미 기대값을 실행 전에 고정한다. 실제 제품 통합60초 gate는
두 독립 평가로 대신하지 않는다. 새 기능의 단기 안정화/모델 없는 검사와 실제 생성은 구분하고,
30분·필요한 일반120분·실제 UI 풀테스트는 최종 변경 범위에서 별도 승인·실행한다.

### 기능별 영역 매핑

아래 모델 품질 행은 위 분류에 따라 읽는다. 실제 생성·혼합 부하 열은 그 모델 경로의 평가 정의이지
미채택 후보 재호출 지시가 아니다. 안전/호환·수명 기준은 현행 경로의 변경 영향으로 유지한다.

| 기능 ID | route/control/action과 정상·오류·경계 기대값 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| V450-I01 | 검증한 EvidencePackageV1에서 1/8 frame 순서·시간·asset/hash·partial 유지. 빈 frame, 잘못된 ID/참조/index/hash/순서, 12MiB 초과 거부. 원본 삭제 후 동일 입력, 오류 시 출력 불변 | native 입력/원본 회귀 | 녹화 병행 | 수명 영향 | 근거 시퀀스 |
| V450-C01 | supports/questions/contradictions/unclear+nullable confidence strict codec. 중복/추가 key·타입/길이/범위/근거 밖 index·중복 index 거부, 근거 없는 판단·confidence 거부, 결과 출력 불변 | native 계약 | 내부 | 내부 | 구조화 결과 |
| V450-S01 | record 원자 저장·새 revision·reopen/digest, 512개/64MiB/128KiB·reserve 경계. pending 비공개, 손상/symlink/hardlink/쓰기 실패 거부, 기존 결과 불변·소유 정리 | native 저장 | 저장 병행 | 복구 영향 | 보존 조회 |
| V450-Q01 | worker1/queue4/job64, 중복 진행 요청, queue-full/30초 대기/60초 실행/cancel/stop/권한 회수·재시작 만료. 실패가 녹화/event/search/송출에 전파되지 않으며 FD/thread/작업 메모리 회수 | native 작업·혼합 회귀 | 별도 승인 | worker 수명상 필요 | 진행/실패/취소 |
| V450-L01 | 기존 v1 후보의 역사적 품질 기준·현재 연결 안전 회귀: Ollama opt-in off 무호출, 실제 순서 PNG·시간 전달, missing-model/연결 실패/timeout/invalid-output. 실제 12사례 schema·근거100%, 부족 사례 uncertainty100%, 의미10/12 이상·60초 이내, 서버4GiB/모델14GiB 이하 | protocol+실제 모델 | 실제 모델 병행 | 수명/자원 | 로컬 검토 |
| V450-A01 | va-reviews POST/GET 및 va-review-jobs GET/DELETE. 익명401/viewer403·타채널403·ops:write 없는 요청 거부, 생성자/admin 취소, 실행·저장 전 권한 회수 반영, 경로/비밀 비노출 | 격리 HTTP/Auth | 조회 병행 | 종료 영향 | 직접 조작 |
| V450-U01 | /ops/events 증거 상세 질문→실행→진행/취소→결과→근거. disabled/빈값/중복/실패/늦은 응답·채널 전환, light/dark/mobile, textContent·viewer 비노출·기존 nav | UI 상태/변경영역 | 릴리즈 별도 | 영향 판정 | 풀테스트 별도 |
| V450-G01 | Gemini 실행/config/UI/record 분기 제거. provider=gemini와 unknown 요청은 400·전송0·저장0. Ollama 결과 조회/재시작/취소와 공통 계약 유지, 화면에 외부 선택·전송 동의 없음 | native·HTTP·UI 상태 | Ollama 병행 | 기존 수명 매핑 | Gemini 노출 없음 |
| V450-N01 | 관리자 endpoint의 HTTP/HTTPS·DNS/IPv4/IPv6·포트 처리, userinfo/query/fragment/비허용 scheme 거부. redirect/proxy 목적지 우회0·자동 fallback0 | 로컬 protocol | 연결 병행 | worker 수명 | 설정 비노출 |
| V450-N02 | HTTP+Bearer는 무호출 오류. HTTPS의 CA/호스트명·만료·인증 토큰 확인, 401/403/429·TLS/CA 오류에서 저장0·비밀 비노출. 검증 생략/무인증 재시도0 | 로컬 HTTPS fixture | 오류 격리 | 수명/자원 | 정제 오류 |
| V450-N03 | 원격용 연결도 deadline·cancel·Stop 시 child reap/worker join·미게시, MediaServer 자원 기준값 회복. 실제 원격 GPU 종료/메모리 회수는 미검증 | 로컬 느린 전송 | 병행 | 필수 수명 | 취소/실패 |
| V450-K01 | 역사적 모델 후보 기준(46 안내에 적용하지 않음): 실제 네 그룹 생성과 한국어 관측/질문, 존재하는 근거 index, 부족에서 null confidence. 단일 설명 자동 분류·questions 상시 빈값으로 대체하지 않으며 불필요한 항목 생성 금지. 실행 전 품질 fixture에 독립 oracle 추가 | 실제 로컬 품질 | 로컬 모델 병행 | 기존 수명 매핑 | 한국어 네 항목 |
| V450-K03 | 기존 후보 기준과 strict 안전 회귀(새 경로 자동 재평가 아님): 제한된 claim 슬롯·속성 관측·gap 질문 연결, strict 수신·invalid 미게시 및 고정 text10→반전6→영상12; 세부 기준은 위 실행 전 정의 | native/로컬 모델 | 기존 worker 매핑·이번 미실행 | 기존 수명 매핑·이번 미실행 | 공개 네 그룹 영향·이번 풀테스트 제외 |
| V450-K13 | 버전 미배정·품질 미완료: 명시 ClaimSpec·실제 PNG→C 관측→서버 판정. 설계48 V1~V6, 6호출/12판정 및 잘못된 출처/참조·unknown·시간·자원 반례; 선택형 visual mode | 내부 직접+실제 모델 분리 | 재편입 시 모델 병행 | Q01/N03 일반 수명 | 내부 단계 비대상 |
| V450-K14 | 버전 미배정·미완료: 자유질문→미확정 초안, 설계48 F1~F6. 복수 주장·불명/미지원 보존; 새 mode 미구현 | 텍스트 직접/모델 분리 | 재편입 시 연결 영향 | 공통 수명 | 내부 단계 비대상 |
| V450-K15/A04/U04 | 확인된 C 경로·출처 저장/조회는 버전 미배정·미구현; 총60초/대기 무점유 유지. 기존 모델 신규 Submit 제한과 A/v1 조회는 별도 E01~03 | 실제 HTTP/변경 UI | 각 연결 범위 별도 | 일반120분 | 통합 후 실제 변경·풀테스트 구분 |

## v440 증거 패키지

[개발 계약](superpowers/specs/2026-10-04-v440-evidence-package-design.md)에 따른 실행 전 정의다.
전체 구현 이후 검사하며 아래 행은 PASS 기록이 아니다.

안정화 명령은 `bash scripts/internal/verify_evidence_package.sh`(native),
같은 명령의 `--http-only`·`--visual-http`(격리 HTTP/실제 로컬 모델),
`node --test scripts/internal/evidence_ui_state.test.mjs`(UI 상태 회귀)다.
`--ui`는 실제 UI 조작을 위한 격리 서버 준비이며 그 자체로 UI PASS가 아니다.

V440-M01의 native clip 경계에는 30fps 원본 정수 PTS와 native rational tick이 다른
표본 하나만 관측된 요청을 포함한다. 선택된 ordinal/generation/track/PTS로 연결하며,
GOP 디코드 의존 표본만 존재할 때는 관측 연관을 만들지 않는다.

| 기능 ID | route/control/action과 독립 기대값 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| V440-C01 | EvidencePackageV1 codec: 실제 GStreamer `<64hex>/001` 원본 track ID를 byte 그대로 보존하고 source binding과 같은 1..1024byte·제어문자 금지 경계(1024 허용/1025·빈값·ASCII 0..31/127 거부), 모든 참조/nullable 시각/partial 이유 roundtrip, 중복 키·변조·unknown schema·과대 크기 거부, 실패 시 출력 불변 | native contract | 내부 | 내부 | 비대상 |
| V440-F01 | 실제 V2 sample→FrameLocatorV1→packed RGB/PNG. 동일 추출/reopen 픽셀 hash 동일, 파일·sample·RGB·PNG hash 의미 분리, 잘못된 channel/PTS/UTC/index·삭제·corrupt 거부 | 실제 decoder native | 녹화 병행 | 수명 영향 판정 | 보존 이미지 |
| V440-F02 | 1/8 frame 경계·시간순·동일 PTS 모호성·unknown UTC·range 공백·미지원 V1. 독립 sample 순서 oracle, 인접 frame 대체 금지 | native sequence | 녹화 병행 | 수명 영향 판정 | 순서·누락 안내 |
| V440-M01 | hit/recording/clip/frame/track/event/observation 참조와 출처 보존. 실제 WithPlayback의 event-priority 선택 ID와 영상 event snapshot의 정확한 원본 sample에 연결된 기존 clip 보존. event 없는 대표 frame·다른 event/source/PTS는 clip 연관을 만들지 않음. 삭제 clip은 deleted partial, 없는 clip은 not-applicable, 삭제 원본 partial, checksum 불일치/I/O/timeout 실패. 생성 당시 manifest 불변, 현재 상태 분리 | builder/store native | 순환 병행 | 삭제/복구 영향 판정 | 상태 요약 |
| V440-S01 | 원본 순환 삭제 후 보존 PNG/clip bytes·hash·ID 유지, reopen 동일. pending 미공개, 원자 게시 중단·중복 내용·corrupt·symlink/외부 경로 거부. hold 해제·원본 pin/재생 보호 유지 | storage/native 통합 | 필수 순환 | 필요성 판정 | 원본 삭제 안내/보존 재생 |
| V440-A01 | POST search/evidence 및 visual-search/evidence: 서버 hit만 소비, forged/expired400·410, 생성 ops:write 추가, 혼합/타채널403, disabled503. GET evidence 목록/상세/assets 현재 역할/scope, viewer403·익명401·path/raw source/인증 비노출, no-store/nosniff | application·격리 HTTP | 병행 | 종료 영향 판정 | 직접 조작 |
| V440-R01 | 동시 생성1·8frame·256MiB package·2GiB store·reserve·30초 경계, 초과에서 기존 증거 불변. 녹화/검색 진행·종료/실패 cleanup·peak RSS≤4GiB·격리 작업공간≤8GiB | bounded native 혼합 | 별도 승인 | 별도 승인 | 내부 |
| V440-U01 | 기존 검색 결과→명시 보존→목록→상세→이미지/clip; disabled/partial/forbidden/expired/손상·늦은 응답·중복 클릭, light/dark/mobile 가독성, nav 유지·viewer 비노출 | 상태 회귀+변경영역 UI | 릴리즈 별도 | 영향 판정 | 실제 UI 풀테스트 별도 |

### Evidence 상세 선택 취소의 제한적 Network 적격 계약

`V440-U01-late-selection-response`의 이전 채널 상세 GET만
`EXPECTED_SUPERSEDED_SELECTION_ABORT`로 분류할 수 있다. 같은 실행의
Run/Context/Page/Document/Action, 이전 Channel/Package, Fetch/Signal/Controller,
실제 Request 및 failure event, 정제 Trace의 Identity와 순서가 유일하게 결속돼야 한다.
진행 중 Fetch → 실제 채널 변경 → 동일 Controller/Signal abort → AbortError →
해당 Request의 `net::ERR_ABORTED`, 목록·상세 초기화 및 이전 결과 덮어쓰기 방지를 확인한다.
원본 실패 이벤트는 삭제하지 않고 `EXPECTED_SELECTION_ABORT`로 별도 집계한다.

채널 변경은 새 상세를 자동 요청하지 않는다. 명시적 새 목록/Package 선택 전에는 취소
적격만 판단하며, 새 상세를 실행했으면 새 Channel/Package·Request 완료·최신 UI와
덮어쓰기 방지를 별도로 검증한다. 기존 진단은 설계 근거이며 다른 실행의 대체 증거가 아니다.
필수 Signal/Trace/Request 누락·모호성·중복·다른 실행/Context/Action·미확정 Controller
후속 이벤트·Collector 내부 오류는 FAIL이다. 별도 Network 실패도 전부 분류한다.
일반 Network Failure FAIL, HTTP400/403/404/503 및 Role/Scope 계약은 유지한다.
Visual Media의 HTTP206 후 Range 취소와 다른 기능의 ERR_ABORTED에는 적용하지 않는다.
이 Test-only Gate 적격은 전체 UI·시각·접근성·릴리즈 적격을 대신하지 않는다.

### PR #77 영상 검색 수정의 실행 전 정의

v4.4.0에 포함할 리뷰 지적 6건의 정상·오류·경계 기준이다. 현재 실행 중인 이전 소스의
공통 acceptance와 수정 후 검사를 구분하며, 아래 정의 자체는 PASS가 아니다.

| 기능 ID | 독립 기대값과 영향 검사 | 안정화 | 30분 | 120분 | 실제 UI |
| --- | --- | --- | --- | --- | --- |
| V440-PR77-01 | 타 채널 snapshot 20,001행이 있어도 요청 채널의 정상 검색/seek 유지. 요청 채널 자체 및 요청 채널 합계의 20,000행·8MiB 초과는 명시 실패, 취소와 epoch 충돌 거부 유지 | snapshot/application native | 영상 검색 병행 | 최종 diff로 판정 | 권한과 결과 |
| V440-PR77-02 | 정상 게시→수집/인코드/cache 저장 실패→이전 완성본 실제 검색 가능, 갱신 오류 공개 정제·UI 안내. 최초 게시 없는 실패는503, 원본변경·권한 취소는 계속 거부 | worker/application/UI state | 재색인 병행 | worker 수명 영향 판정 | 이전 색인과 오류 안내 |
| V440-PR77-03 | SigLIP2 ON+GStreamer OFF는 configure 실패. 지원 ON 구성 빌드·실제 frame 검색 유지 | CMake 구성/native | 기존 증거 영향 판정 | 비대상: 구성 검사 | 비대상 |
| V440-PR77-04 | JPEG/manifest 손상·I/O·symlink 실패 중 재색인은 전체 실패·이전 게시본 보존. 구형 marker/없는 proof/정상 epoch 변경·삭제는 명시 제외. 출력 docs/coverage는 실패 시 불변 | snapshot/worker/application native | 오류 복구 병행 | 최종 수명 diff로 판정 | 실패와 회복 상태 |
| V440-PR77-05 | OpenSSL 두 발견 경로 모두 없는 SigLIP2 ON 구성은 configure 실패. 유효 hash/proof 생성과 현재 지원 표시 유지, crypto OFF 하위 함수의 안전한 실패 유지 | CMake/proof native | 비대상: 구성 검사 | 비대상: 구성 검사 | 지원 표시 회귀 |
| V440-PR77-06 | 단일 추론/worker 제한을 유지한 ONNX 내부 연산4의 기존12개 text/image embedding·token parity(원래 오차 기준) 및 고정 retrieval 회귀. 지원 30fps/두파일·1초당 210원본frame·실제모델 준비≤45초, 허용 limit200 3회 실제결과200/max≤5초. 기존 opt-in completion trace의 visual-search-request에서 요청별 full preparation2과 reuse≥398 관측(실제 디스크 byte량과 구분). 경쟁 후보·동일 segment 반복 frame에서 요청 및 단일 Rebuild 내 검증 재사용. 현재 원장 envelope/row SHA·catalog/lifecycle 확인 뒤 strict 파싱 결과만 재사용. active 반복·정상 append·archive 회전·fork/owner·동일크기/다른행/ inode/symlink/hardlink 변조와 historical 회귀하며 성공·실패·취소·예외 반환 시 build cache 해제. 물리/native 증명·현재 식별자·권한·취소·5초 예산 유지, 응답까지 hold 유지 및 해제 후 retention 성공. 실제 3개3150-sample 파일/201개단일-frame/큰 유효V2 설명의 8MiB·200-entry eviction/oversized uncached 경계에서 재검증·정확 결과·논리 비용·FD/response hold 해제를 verify_visual_request_media_cache.py로 확인. 파일변조·교체·삭제 거부. 독립 frame decoder는 정확한 이전 keyframe에서 재개하고 실제 sample 시각±1ns만 허용하며 중간 시각·이웃 대체·EOF를 거부, FD offset·취소·5초 예산 유지. 실제 읽기/검증 횟수와 지연을 구분. 내부 재생 후보는 event만 투영하되 기존 full timeline을 독립 oracle로 비교한다: intent/complete·partial/미배치/파일누락·복구/출력삭제/원본삭제·다른채널·source revision 거부, 공개 timeline JSON·전체 삭제 이력·ID/순서/페이지 한도 불변. 실제 B 전환·재개방/retired receipt에서 관련 원본 archive의 cold/warm 손상(완료 job 원장 손상은 기존 request-proof 회귀)과 확인된 권위 상실은 출력 불변 거부. 별도 archive의 미소비 continuous 상세는 lazy 검증하며 full 조회 시 strict 거부. 누적 삭제 저장소 복사본에서 full timeline/재생 후보 비용을 각각 측정 | index/source/application 및 reader 회귀 | I420 두 채널 녹화·기존64MiB write예약+256KiB 보관 여유분의 quota로 순환삭제, 1초 scan/sample 실제 SigLIP2와 structured 각2개 동시검색/15초·양쪽 증거보존·재시작 뒤 PNG 불변, p95≤2초/max≤5초·RSS≤4GiB·격리 root≤448MiB | 보호 수명 최종 diff로 판정 | 결과와 선택 재생 |


V440-PR77-02/06·V440-S01/R01의 120분 판정은 변경된 실제 경로에서 수행한다.
2개 I420 160×90/30fps 녹화·2초 segment·1초 SigLIP2 scan/sample·15초마다 structured2+visual2 검색과
증거 생성을 병행하고 원본 순환 삭제·원장 회전·현재 권위 재획득·원본 삭제 후 보존 PNG/manifest·재시작을 확인한다.
실제 관측은120분 이상, 전체 실행 예산은123분이다. 성공 검색 p95≤2초/max≤5초, RSS≤4GiB,
소유 variable root≤448MiB, observer≤100000 logical ID/32MiB, private log≤4MiB, sample gap≤15초와
기존 source readiness15초를 유지한다. RSS/FD/thread/이력/진행·정리를 실측해 메인이 추세를 판정하며,
사후 기울기0 기준을 추가하지 않는다. 이 경로의120분을 미변경 VA/Event POST 공통 반복으로 대체하지 않는다.
45초 색인/200개 결과5초 기준은 PR77-06 focused 정의 그대로이며 이 혼합 부하의20개 검색과 구분한다.
실행 recipe는 승인된 mixed observer에 `--duration-minutes 120`을 적용하며 당시 driver/계획/명령은 버전 실행 자료에 보존한다.

## v430 자원 수명과 벡터 검색

계약·업무 순서는 [v4.3.0 개발 설계](superpowers/specs/2026-10-04-v430-visual-vector-search-design.md)에 둔다.
아래는 실행 전 정의다. 벡터 모델·route·UI별 세부 oracle은 해당 구현/실행 전에 확정한다.
미정 행은 실행 준비 완료나 PASS가 아니다. 안정화 열은 단기 focused이며 릴리즈 묶음은 미실행이다.

| 기능 ID | route/control/action과 독립 기대값 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| V430-EMBED-PIXEL | C++ RGB→Pillow11.3 bilinear: 1280×720/641×479/224×224/23×17/1×1/1×257/257×1/224×17/17×224/7×511/511×7, checker·gradient·border impulse와 stride padding 11. resized uint8 exact, FP32 NCHW abs≤1e-6 | `prepare_v430_siglip2.py adapter-verify` | 혼합 부하 후속 | 메모리 신호 판정 | 내부 |
| V430-EMBED-LOAD | 고정 가중치/threads1에서 private compile 진단으로 token/image/text read→hash→ORT ctor→buffer해제→최초infer의 currentRSS/peak/UTCms 관측. fd 대안은 O_EXCL0600 생성·즉시unlink·1MiB stream copy/size/SHA검증 후 같은 self-contained bytes를 `/dev/fd`(Linux `/proc/self/fd`)로 로드. close/unlink/shortwrite/digest/error 정리, 원본불변, memory loader로 묵시fallback 금지. parity 기존동일·peak≤4GiB·작업공간≤8GiB | `prepare_v430_siglip2.py adapter-verify`와 소유 진단 실행 | 임베딩 혼합 후속 | 메모리 수명 후속 | 내부 |
| V430-EMBED-ADAPTER | 실제 4 frame·10 text 공급자↔C++ L2 maxabs≤1e-4/cosine≥.99999, finite768/norm오차≤1e-5. 토큰64개 exact. 빈/Unicode공백/invalidUTF8 text·nullRGB·비양수 크기·짧은 stride·span overflow·dimension16385/span256MiB+1/text16385bytes·missing/corrupt model·shape/type mismatch 거부, 경로/내용 비노출. 허용 경계 dimension16384×1/text16384bytes/span정확256MiB(1×2,stride=256MiB−3)는 finite768. span=(height−1)×stride+width×3. 실제 asset buffer의 고정 크기/SHA256 확인 후 같은 bytes로 SP/ORT 로드. 같은 크기 다른 tokenizer/ONNX 및 shortfile 거부, 기존 source 변경 없음. disabled 빌드는 ORT/SP 없이 명확한 거부 | `prepare_v430_siglip2.py adapter-verify`, owned negative fixture | 혼합 부하 후속 | 메모리 신호 판정 | 내부 |
| V450-M01 | Journal 검증/체크포인트용 예약 사본은 Open·append·checkpoint·reopen 이후 상주하지 않음. 최초/중간/마지막 예약 tuple·충돌·cold link·원본 hash와 실패 복구 의미 유지. 전체 이력의 비상주화 완료와 구분 | `verify_recording_generation_checkpoint.sh residency` 및 `all`; 76 고정 조건의 실제 generation 128/512/2048 확정·삭제 비교 | 별도 원인 분리 | 메모리 P0 선행 조건 충족 후만 | 비대상: 내부 |
| V430-R01 | historical identity 상주 중복; 기존 entity/time/digest 문자열과 조회 결과 동일, checkpoint/reopen 뒤 중복 digest 문자열 0바이트, active identity 유지 | `verify_recording_generation_checkpoint.sh residency` 및 기존 append/checkpoint/cold-link 회귀 | 향후 녹화 병행 | 이력 수명 영향으로 필요성 판정 | 비대상: 내부 |
| V430-R02 | 활성 자료 고정·누적 identity 증가; 필수 ID/receipt 보존, 반복 삭제·off·재시작/재구축의 논리/RSS 분리 | 규모·소유 측정 | 향후 순환 | 필요성 판정 | 비대상: 내부 |
| V430-R02-SCALE | 1,000→100,000 고유 미사용 예약·8채널 ID·활성 미디어 0개 고정. SQLite off/on Open, 최초/중간/마지막 ID·sequence·channel tuple 동일, 충돌 거부, no-op checkpoint·원문 hash 유지, historical duplicate 0, peak RSS≤4GiB. R01 이전 f6d5cf83 Journal+읽기 전용 probe 기준과 같은 fixture 비교(기준 duplicate>0/현행0). macOS 전체 malloc zones used/reserved 별도 관측. 디스크 크기·native heap·소유 논리량은 구분하며 전체 혼합 부하 대체 아님 | `verify_recording_generation_checkpoint.sh scale` / `scale-baseline` | 후속 | 후속 | 내부 |
| V430-R03 | 검색 snapshot 299초 유효/300초 만료; 실제 시계 fixture의 20ms idle 만료 뒤 2초 안에 후속 요청 없이 weak owner 해제, caller page 보존, 미래 만료를 기다리지 않는 종료(1초 이내) | `bash scripts/internal/verify_recording_search_lifetime.sh`; crypto on/off | 향후 idle/재활성화 | 필요성 판정 | 기존 만료 안내 |
| V430-R04 | 검색 4요청·녹화 동시 진행; 기존 ID/건수/순서/권한·최종 파일 불변, 대기/준비/지연·peak 예산 | 실제 writer 단기 통합 | 향후 혼합 부하 | 필요성 판정 | 비대상: 내부 |
| V430-R04-B | 제품 `RecordingRuntimeStorage` B, 8채널 실제 writer/10,000관측/4client. warmup 후 p95≤2초/max≤5초, 503 별도 집계. 720packet/24파일/각 채널3파일 건강도와 writer off 뒤 knownCount24, peak RSS≤4GiB. 100,000 이력 축은 R02-SCALE 별도이며 교차 규모 검증 아님 | `recording_search_runtime_load_smoke.cpp` 현행 runtime 링크, 서버·포트 없음 | 후속 | 수명 영향 후속 | 내부 |
| V430-R04-VISUAL | 동일100,000 예약이력 B root·8채널·10k관측에서 실제 SigLIP2/주기1초 색인과4검색·실제writer병행. 먼저240packet/8파일을색인한뒤720packet/24파일추가(최종채널별4개/32파일·32대표frame), 기존파일SHA/독립media건강도·writer진행관측. 성공질의별p95≤2초/max≤5초·client각1회이상성공,503별도집계,최종전체색인15초이내확인. peakRSS≤4GiB,모델포함전체heap은Catalog512MiB논리값과구분. 소유root/포트없음/cleanup | `verify_recording_generation_checkpoint.sh scale-visual`, 제품부하process90초이내 | 별도승인후 | 별도승인후 | 내부 |
| V430-R04-MIXED | R02의 100,000 예약이 남은 동일 제품 B root에 R04-B의 8채널/4검색/10,000관측을 추가. 동일 p95/max/720packet/24파일/knownCount 기준, peak RSS≤4GiB. 전체 native heap used≤512MiB를 보수적 추가 검사(소유 논리량과 동일하지 않음). baseline 파일 hash 유지와 native 종료·소유 cleanup | `verify_recording_generation_checkpoint.sh scale-load`, 각 제품 부하 process≤90초 | 별도 승인 후 | 별도 승인 후 | 내부 |
| V430-R04-RETRY | 새 검색 준비 중 `search-source-changed`만 최대 3회 준비 시도. 매 시도 Capture/현재 revision/재생 증명을 동일하게 적용하고 snapshot은 성공 뒤 1회 게시. capacity·잘못된 입력·불완전 event 증거는 재시도하지 않고 기존 오류 유지. cursor/seek 흐름 유지 | 8채널 B 동시 부하와 기존 application/events/cost/cursor 영향 회귀 | 후속 | 후속 | 내부 |
| V430-R04-ORDER | 순서 예약만 추가할 때 검색 문서/재생 원본은 변하지 않음. 기존 Capture의 resolution 검증 유지, delta empty/no rebuild, Refresh 동일 shared model 재사용. 실제 파일 확정/삭제/손상은 기존 revision 무효화 유지 | generation/source/app 회귀·8채널 B 부하 | 후속 | 후속 | 내부 |
| V430-R05 | 요청별 행동 근거 준비: 1,000문서 중 person 하나만 해당할 때 정확한 candidate-17 한 결과, 원본 1,000행 불변, 요청 모델 1행/논리량 원본의 1% 미만, 불일치 정상 empty; 기존 incomplete 근거·동일 event 결합/페이지 유지 | `recording_search_events_smoke.cpp`와 application/cost 영향 회귀 | 향후 검색 | 영향 판정 | 결과 계약 유지 |
| V430-E01 | image/text/cross-modal contract; 동일 차원 다른 모델·전처리 혼합 거부, 구계약 새 공간으로 재색인 | 값/실제 모델; 세부 준비 중 | 향후 색인 | 영향 판정 | 미정 |
| V430-EMBED-PREP | 고정 revision의 weight/tokenizer SHA-256 일치, local CPU image FP32[1,3,224,224]/text INT64[1,64]→각 768값, 공급자·export/dependency hash 보존 | 격리 준비/shape | 비대상: 준비 | 비대상: 준비 | 비대상: 내부 |
| V430-EMBED-TOKEN | 영어/한국어/빈 문자열/공백/긴 입력의 공급자 대비 C++ token ID 전체 일치, BOS 없음·EOS 포함·오른쪽 PAD·총 64; 빈 사용자 질의는 application에서 거부 | tokenizer parity | 향후 검색 | 영향 판정 | 입력 오류 연결 |
| V430-EMBED-PARITY | 고정 실제 image/text 입력의 공급자↔ONNX FP32 CPU L2 정규화 출력: 모든 유한 값, 최대 절대 오차≤1e-4 및 cosine≥0.99999; 실패 시 완화 금지 | 실제 모델 parity | 향후 모델 수명 | 영향 판정 | 비대상: 내부 |
| V430-EMBED-SMOKE | 실제 로컬 encoder에 출처 확인 이미지와 영어/한국어 질의를 입력, 유한 768차원·L2 norm 오차≤1e-5 및 서로 다른 입력의 비동일 출력; retrieval 품질 PASS와 구분 | 실제 추론 smoke | 향후 혼합 | 영향 판정 | 검색 연결 |
| V430-I01-STORE | 전용 owner directory의 공간ID별 cache: little-endian FP32/전체SHA256/96MiB/20k행 제한. fsync→rename→directory fsync 뒤 게시; 저장 중 오류는 임시 소유 파일만 제거. missing/손상/뒤추가/짧은파일/다른 계약/과대 count·size·최종/중간 directory symlink·FIFO 비차단 거부와 출력 불변. 강제 rename 직전 실패 및 소유child SIGSTOP→SIGKILL/reap·이전 게시본 보존·고정pending1개만유지·동시writer거부·재시작회수·pending symlink/임의bytes미변경·재시작 load 동일·원본 참조 exact. disabled 빌드 명시 거부. cache는 원본이 아니며 실패 시 전체 재색인 | `visual_index_store_smoke.cpp` 격리 native 단기 | 후속 | 중단 재색인 후속 | 내부 |
| V430-I01-DECODE | caller 보호 FD의 독립 appsrc/pread RGB decode. 160×90/25fps red MP4의0/40ms/3.96초 sample start가 같은 색/크기/stream time, 중간 시각·범위 밖·invalid/짧은파일·취소·disabled 거부 및 출력 불변. FD offset/소유/원문hash 불변, 종료 후 pipeline 해제. opt-in `MEDIA_SERVER_VERIFY_FRAME_TRACE=1`은 고정32event/16factory와 최초error·sample요약만 남기며 callback/공개오류/5초·1ns 의미는 불변. `bounded`는 정상 상세를 프로세스당3건(자동2·software-only1)으로 제한하고 실제 실패는 계속 기록한다. 600초 `--frame-diagnostic`와 --120 부모는 같은 bounded 생성/판정 설정을 사용한다. 실제 자식 환경과 종료 요약의 full/off/누락/불일치 반례를 `recording_longrun_progress.test.mjs`에서 실행하며 잘못된 설정·누락/절단·출력 실패를 수집 실패로 구분하고 기존4MiB cap을 유지한다. 다수 성공 후 실패, off/full/bounded 결과 동일, 짧은 쓰기·cap·자식실패·signal을 직접 대조한다. 69 단독은 보존68 MP4 SHA/ordinal30에서 target966666667ns를1회, 같은 ExtractMedia/CreateWithObservations와 독립readback을 각1회 대조. 단독 성공 때만 별도 `--frame-diagnostic` 600초1회(2채널/4검색/A60초,첫실패중단);120분 결과와 구분. size≤512MiB·RGB≤4096×2160/32MiB·budget1~5000ms. 71은 고정 전이 슬롯에 state·flush/segment/EOS·seqnum·buffer/preroll/pull을 기록하며 probe 실패/집계를 명시한다. 실제 appsink 미시작/PAUSED API 반례와 보존70 파일의 제한 진단은 역사 원인 확정과 구분한다. 72 후보는 인스턴스 software-only와 default 자동 정책을 같은 파일/seek/예산으로 비교한다. `--software-only` 직접 검사는 동일 첫/중간/마지막 RGB·실패·FD 계약을 확인하며 제품 연결은 후보 통과 후 macOS evidence에만 한정한다. SourceSeek로 검증한 파일 표시 시각과 original PTS를 구분 | `visual_frame_decoder_smoke.cpp`와 실제 GStreamer fixture | 실제 녹화 통합 후속 | decoder 수명 후속 | 내부 |
| V430-I01-SOURCE | 실제 writer의 원본PTS7초 시작/30fps/90packet을3파일로 확정 후 period1초 정확히3대표frame, 같은epoch의 파일 경계를 넘어period10초는1개. 원본PTS와 SourceSeek 파일표시시각 구분 및 RGB실제decode, fullfile/압축AU hash/current channel 참조 보존. 잘못된 period/누락·부정 evidence/hash/channel 거부, UTC unknown은null, 취소와삭제 뒤현재Resolve 거부. 원본 수정/ID재사용 없음. 선택 model 인자 실행은 실제 writer RGB→SigLIP2 finite768/norm오차≤1e-5, 해당process peak≤4GiB 추가 | `recording_visual_source_smoke.cpp` 제품 runtime 링크 | 실제 모델 혼합 후속 | 보존/정리 영향 | 내부 |
| V430-I01 | event snapshot/대표 frame 색인; 원본 참조·삭제/누락·중단/rebuild, 부분 게시 금지 | 저장·실제 frame; 세부 준비 중 | 향후 순환 | 영향 판정 | 미정 |
| V430-Q01 | 고정 SigLIP2 image/text/cross 전체 계약 exact match. 768차원 finite/L2오차≤1e-4, 중복 ID/부정 hash/잘못된 시간 기준 거부. top-k 1~200, inclusive threshold[-1,1], score 내림차순/ID 오름차순; 무작위 독립 long-double 전수정렬 oracle, 동점/빈결과/UTC반개구간/채널/현재 삭제 탈락 후보 보충. NaN/Inf/zero norm/차원·계약 mismatch·용량 초과·callback 예외에서 기존 출력 불변. 불변 게시본과 신규 build의 독립성 | `visual_search_index_smoke.cpp` 순수 native 단기 | 향후 검색 | 영향 판정 | 내부 |
| V430-Q02 | 고정 공개4분할 영상0/1/3/6초의 632×352 crop16개, 사전 scene label4개/EN8·KO8 positive와 GT없는 negative8개(query SHA18e97621750e0f63296917274a24cc80547a402f93cface61e11d23789824521). 실제 C++ SigLIP2→VisualSearchIndex exact top16, scene별최고score rank의 Hit@1≥.75/MRR≥.875; 언어별 별도 보고. negative는 무관4/없는조합4의 순위·점수만 보존하며 거부율 보장 아님. startup/첫text/warm23개 latency 분리, warm p95≤2초/max≤5초, peak≤4GiB/workspace≤8GiB. 네 시각을 독립16장면으로 세지 않음 | `prepare_v430_siglip2.py retrieval-verify` | 실제 녹화 혼합 후속 | 모델 수명 영향 | 후속 |
| V430-A02-HTTP | 최신 제품 binary·loopback 격리 HTTP/RTSP/UDP STUN·독립 auth/source/recording root, 모델·녹화OFF. admin/scoped operator의 허용채널 검색/seek는503(기능OFF), status200 disabled; viewer/integrator403·익명401·scoped 혼합금지403·invalid400. 모든응답 no-store, 공개 JSON에 path/vector/token/sourceURL 없음. 소유서버 SIGTERM exit0·포트닫힘·root inode확인후정리·부재. 자격증명/원문서버로그 보존금지 | `visual_search_http_checks.mjs`, 총60초/request5초 | 실제모델HTTP후속 | 기존shutdown회귀 | UI대체아님 |
| V430-A01-APP | 고정 활성16개/삭제 이력0·32·128의 실제 RetentionSnapshot 비용·동일 후보/hold/삭제/재Open 보호(`recording_retention_cost_smoke.cpp`), 논리 node read와 소유 RAM/scratch를 실제 제품 경로에서 비교. Catalog 동일 mutex의 실제 완료 보유/대기 구간을 고정 요청7/41/77의 각1초 구간에서 대조(8192×320B 상한). 변경 보유자·해제후 미분류·중첩/누락/손상 반례, 현재 원본·권한·exact top-k·K/F 유지 및600초 원래 gate. 요청-local 고정 단계 요약(전체1024×3072B상한, 손실은FAIL), 실제동시모델/현재원본경계 비용대조·동일top-k/권한·수명 직접 회귀와 기존600초 원래p95/max gate 유지.  `/ops/api/recordings/visual-search`, `/seek`, `/status`: 모든 channel 사전권한, 금지혼합403, invalid400·빈Unicode질의400·unready503·현재삭제410, score/ID/channel/time/현재재생만 공개. 동시요청4 admission·추론1·시간budget5초/추론대기2초, 준비뒤4thread×6질의 모두200·p95≤2초/max≤5초, 재색인중이전완성본조회·최초게시전503, 모델OFF·missing 명확거부. 실제 writer→주기색인→KO/EN질의→동일원본 seek, 현재scope/채널삭제, 수집off인등록채널의과거녹화조회유지, corrupt/delete 및 shutdown 확인. 상태는 허용채널 counts만 공개 | `visual_search_application_smoke.cpp` 실제 모델/제품 archive 단기 | 혼합후속 | 수명후속 | 변경UI후속 |
| V430-A01 | 벡터 검색·선택 재생; admin/scoped operator 허용, viewer/integrator·혼합 금지 채널 거부·공개 정제 | HTTP/재생; route 준비 중 | 향후 역할/재생 | 영향 판정 | 미정 |
| V430-I02-WORKER | worker1/요청 coalesce1/게시본2세대 제한. startup cache→현재 전체 재구축, 동일 참조 embedding 재사용, 새/변경/삭제 반영, encode/source/capacity 실패 시 이전 게시본 보존·오류 정제. reader가 이전 세대 보유 중 세 번째 build 대기, 취소·stop join·재활성화, callback 동시1·자원 해제. 실제 미디어 callback에서 실행하지 않음 | `visual_index_worker_smoke.cpp` 격리 짧은 lifecycle | 제품 통합 후속 | 종료 영향 후속 | 내부 |
| V450-EP1-BOUNDARY | 단일 색인 Worker에서 인증된 Source/Media 준비·Decode→소유 RGB 1개→기존 직렬 추론→완성 Build/Save/게시. 준비 입력 Identity·원본 Hold·RGB 실제 byte/임시 tensor 예약, 취소/예외/예약 거부 반환. Snapshot 원본 RGB 및 이미지 증명 독립 유지. Stop 중 준비/추론 대기/결과 인계, 이전 게시본·Retired 수명, embedding 동등성. Text·Structured·Writer·배경 갱신 A/B·B/A에서 절대 tail·묶음 완료·진행·적체·Owner/RSS/Scratch/FD/Workspace를 함께 평가; 작은 상대 증가만으로 탈락하지 않음 | 기존 source/snapshot/worker/application Native, 기존 짧은 혼합 fixture·결정적 latch; 정확성 선행. 자연 중첩과 주입 대기 분리, 양 순서 Visual wait·묶음 지연 개선 및 배경/Writer 진행·자원 상한 유지. 비교 불완전은 미확정 | State45 미실행·별도 승인 | Memory P0/장시간 미대체 | 내부 경계, API 의미 불변 |
| V430-I02 | 상시녹화 설정 주기 색인; bounded 대기/중복·실패·종료·재활성화, 미디어 callback 분리 | worker 통합; 세부 준비 중 | 향후 녹화/색인 | 영향 판정 | 미정 |
| V430-S02-SOURCE | 실제 V2 writer의 source generation/order/track/ordinal/ns·유일 file AU 결합과 현재보호FD decode RGB SHA를 snapshot생성 입력RGB SHA와 exact비교 후 실제JPEG decode→SigLIP768벡터. 기존 proof없음·nearest·다른pixels·원본삭제·이미지/manifest변조·symlink/비정규파일·허용root이탈 제외/거부, cache identity에 전체manifestSHA 포함. event현재조회/채널scope재검사 후검색/seek, public경로·hash·원본식별자료비노출. ≤20k문서/8MiB eventfacts/16MiB이미지/64KiB manifest/FDcleanup, 같은snapshot입력의warm재사용·변경시재색인 | `recording_visual_snapshot_smoke.cpp` actualwriter/dispatcher/model 단기 | snapshot·검색회귀 | worker수명 후속 | 실제UI 후속 |
| V430-S01-PROOF | 실제 snapshot으로 선택된 RGB frame만 source TimestampMatch/동일 PTS ns·track/generation/order/ordinal과 canonical RGB SHA·저장 image SHA를 내부 manifest에 남김. TimestampMatch를 decoded 고유성으로 승격하지 않음. RGB tight/4byte padded 행 동일, 음수/overflow/차원·길이·track/PTS 불일치·nearest/ambiguous·cryptoOFF는 증거 없음. strict JSON 중복/누락/숫자문자열 경계 거부와 실패시 출력불변. 공개 Event POST 불변 | `event_snapshot_proof_smoke.cpp` native 단기, 후속 실제 writer/snapshot 연계 | snapshot 영향 후속 | bounded 준비 후속 | 기존 이미지 UI 불변 |
| V430-S03-EPOCH | 이벤트 result의 TimestampMatch·PTS 대응 원본 세대/order/track으로 snapshot 후보를 제한. 동일PTS의 후속 재연결 frame이 들어와도 이전 세대 RGB 선택; v2 proof에 eventEpoch 결박. 없는/상이한 association·epoch 거부, 현재 EventRecord epoch변경 시 cached seek410/검색제외; 기존 v1 proof 소급승격금지 | `event_snapshot_proof_smoke.cpp`, `recording_visual_snapshot_smoke.cpp` | 영향 회귀 | 별도 판정 | 공개 payload 불변, UI없는 내부경계 |
| V430-A03-BUDGET | Search의 같은5초deadline/stop을 물리SHA·demux/native proof까지 전달, 보호FD 재사용. 만료시 출력불변·native읽기중cancel·후속정상검증, snapshot I/O/hash오류503으로200empty금지, corrupt현재게시본503→다음전체재색인후후보제외200, 확정삭제만 후보제외, 응답직전 만료재확인. EventRecord 비매칭 행·archive 열거·과대 행 건너뛰기에도 취소 전달, 중복 상태 복구scan 생략, Seek 이벤트조회 전 예산 시작. OS blocking I/O 절대상한은 보장하지 않음 | `recording_visual_snapshot_smoke.cpp` 및 기존 API/reader 회귀 | 영향 회귀 | 별도 판정 | UI없는 내부 경계 |
| V430-W02-UNSUPPORTED | 실제 decoded caps의4096×2160상한 초과·명시 codec-not-found만 미지원으로 분류, 정상 문서와 혼합 시 정상 전체게시/채널별 제외수. timeout/I/O/원본변경/픽셀불일치는 계속 전체실패·이전완성본보존. 단순 decode실패를 미지원으로 완화하지 않음 | `visual_frame_decoder_smoke.cpp`, `visual_index_worker_smoke.cpp` | 영향 회귀 | 별도 판정 | UI coverage 기존필드 반영 |
| V430-U01-CODEC-ID | fixture전용 고정CAVLC/qp0/ref1/bframes0/weightp0/GOP240에서 SPS/PPS유일·progressive420/8bit/POC2/gaps0/maxref1/FMO0/redundant0, 첫IDR+239referenceP·single slice·old frame_num=ordinal-1 mod16·reorder/MMCO/longterm없음을 선행검사. frame_num4→12bit(+8bit)로SPS·slice식별자만변환해 CAVLC/I_PCM bytephase 보존, 엄격EPB/UE/truncation/unknownNAL/parameter변경/B/nonref/다중slice/잘못된참조거부. 원본/codec/변환본 YUV420decodedSHA exact·시간/해상도/240AU·고유VCL240·실제V2/native원본증명/reopen/8대표oracle 전부유지, 변환버전/코드SHA/명령/파생SHA보존. 개발fixture이며원본지원확대주장금지. codec실행전변환단기negative검증, 준비60초·소유cleanup·제품서버미기동 | `v430_fixture_h264_identity.py`와 `visual_search_ui_fixture.mjs --seed-only` | 릴리즈대체아님 | 릴리즈대체아님 | 실제UI별도 |
| V430-U01-DERIVED | 고정 공개4신 원본 보존·SHA 재대조. 기존 local ffmpeg/libx264 qp0·yuv420p·GOP240·bframes0·threads1·bitexact 고정 codec 파생. 초기 revision의 실제4bit/ordinal40→56중복 관측 후 revision2는 intra-refresh1 추가(예상frame_num7bit,240고유 기준 유지); 실제 명령/버전/파생SHA 보존·다음 실행 동일SHA. decoded raw YUV420 SHA 원본↔파생 exact,1280×720/30fps/240AU/8초, canonical VCL hash240개 고유. 실제B writer original evidence/ns/hash·reopen·SourceSeek·대표8개 기존 oracle 유지. seed-only 준비60초/model·서버·포트미기동/소유root정리; UIhold는 별도 준비 성공후300초 | `visual_search_ui_fixture.mjs --seed-only` | 릴리즈대체아님 | 릴리즈대체아님 | 실제UI별도 |
| V430-U01-SEED | 고정공개4신sample SHA bba0c676f6cfc5fcad72ecaaf1c8db104d3a96b89329f96ca3108621ec3abb0b·H2641280×720/30fps/8초/240AU를 source PTS/DTS/duration/generation/ordinal 보존해 실제B writer로단일V2파일확정. 입력AU↔file evidence ordinal/ns/hash·reopen불변·현재SourceSeek정확·1초대표8개(독립PTS선택oracle) 확인. 소유0700root·localHTTP/RTSP/UDP STUN·외부호출없음·modelON·등록source1수집off/recordingfalse·authauto빈users로/setup. 모델/dep/build/fixture+임시FD예약≤8GiB. 준비60초·UIhold300초/연장없음,종료/포트폐쇄/소유root부재확인 | `visual_search_ui_seed.cpp`와 `visual_search_ui_fixture.mjs` | 릴리즈대체아님 | 릴리즈대체아님 | main 실제브라우저조작별도 |
| V430-U01 | Ops events의 `opsVisualForm/Channels/Text/Limit/Threshold/Start/End/Submit/Refresh/Rows/Player`: 검색→유사 결과→현재seek/재생, optional 시간쌍·threshold·empty/invalid/unavailable·403/410, 비활성/색인중/미지원 coverage. 상태 새로고침 시작·정상·실패에서 이전 결과 개수 제거, 늦은 검색/seek/이전player event 차단, metadata만으로 성공 금지·readyState/seeked/오차검사·최초탐색완료후사용자수동seek는성공안내불변, unsafe playback URL 거부. textContent로 입력 표시. desktop/mobile/light/dark에서 control/전체player 보존 | `visual_search_ui_state.test.mjs`+기존 search 상태 회귀·변경영역 직접조작 | 향후 UI 병행 | 영향 판정 | 단기 직접 UI·별도 릴리즈 풀테스트 |

V430-U01 재실행은 사용자 승인된 `--browser-ready` 10분 1회로 수행한다. 기존 API fixture bootstrap은 준비이며 UI setup PASS가 아니다. 수집 off 채널의 한국어·영어 검색, 결과 선택과 영상 진행, threshold 빈 결과, 불완전 시간 입력 오류를 실제 브라우저로 확인하고 미실행 항목은 별도로 남긴다.

V430-Q02 재현 준비는 `prepare_v430_siglip2.py retrieval-prepare`로 모델을 로딩하지 않는다.
tracked fixture SHA `c33830caba38ff806788e8913c6dadc84fdc5164ff103928b96bc9f82560b9d2`,
query SHA `18e97621750e0f63296917274a24cc80547a402f93cface61e11d23789824521`을 유지하고,
고정 source SHA 확인 후 PTS0/15360/46080/92160의 source PNG4개·crop PNG16개·RGB16개의
기존 SHA exact를 기대한다. 불일치하면 기존 fixture를 덮어쓰지 않고 실패한다.
이 준비 검증은 실제 inference 품질 검증을 대신하지 않는다.


## v420 구조화 검색

계약은 [v4.2.0 개발 설계](superpowers/specs/2026-10-03-v420-structured-search-design.md)에 둔다.
아래는 실행 전 정의다. 결과는 [개발 기록 보존 위치](history/README.md#v420-개발과-최종-검증)에서 확인한다.
`안정화`는 각 행의 단기 검사이며 전체 안정화/릴리즈 PASS를 뜻하지 않는다.
개발 보완 당시에는 30분·120분·릴리즈 UI 풀테스트를 제외했다. 현재 릴리즈 검증은
별도 승인된 실행 범위를 따르며, 아래 UI는 변경 기능의 단기 직접 확인과 릴리즈 매핑을 구분한다. 새 event/scenario 판정·line direction·tracker/
Re-ID 정책은 변경하지 않으며 검색은 저장된 사실을 소비한다.

| 기능 ID | route/control/action과 독립 기대값 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| V420-M01 | source→read model; 같은 ID 재구축 결과 동일, 입력 불변, namespace/epoch 다른 track 분리 | native 모델 | 향후 검색 병행 | 영향 판정 | 비대상: 내부 |
| V420-M02 | projection 게시; 빈 입력은 ready-empty, 불완전/손상/중복 ID는 실패 및 이전 게시 불변 | native 실패 원자성 | 향후 복구 | 영향 판정 | 미준비 표시 연결 |
| V420-M03 | admission; 100,000/100,001행·64MiB 경계, 초과는 부분 결과 대신 명시 오류 | 한도/규모 | 향후 자원 | 영향 판정 | 용량 오류 |
| V420-L01 | source revision 증분; 관측 추가·동일 revision 재조회·이력 유실 재구축 | catalog 통합 | 향후 갱신 | 영향 판정 | 재검색 반영 |
| V420-L02 | 삭제/손상/재시작; tombstone 적용, 원장 재개방 후 삭제 hit 재생 불가, 원본 불변 | catalog 복구 | 향후 순환 | 영향 판정 | 상태 갱신 |
| V420-F01 | search channelIds; 2채널 OR, 무권한 혼합 전체 거부, 0/33개 거부 | 필터/API | 향후 검색 | 영향 판정 | 채널 선택 |
| V420-F02 | startTimeMs/endTimeMs; 100≤t<200의 경계, 31일/초과, 역전/overflow 거부 | 시간 필터 | 향후 검색 | 영향 판정 | 로컬→UTC |
| V420-F03 | object; person만 일치, vehicle 불일치, 분석 없는 원본은 객체 질의에 불일치 | 객체 필터 | 향후 검색 | 영향 판정 | 객체 입력 |
| V420-F04 | track; 같은 ID의 다른 namespace/epoch를 독립 hit로 보존 | track 필터 | 향후 검색 | 영향 판정 | track 입력 |
| V420-F05 | event; 연결된 eventId만 일치, 같은 시각의 무관 이벤트 불일치 | event 필터 | 향후 검색 | 영향 판정 | event 입력 |
| V420-F06 | zone; 동일 관측의 zone 참조만 일치, 다른 관측 zone으로 보충 불가 | zone 필터 | 향후 검색 | 영향 판정 | zone 입력 |
| V420-F07 | rule; 저장 당시 rule ID만 일치, 현재 rule 변경으로 과거 결과 변경 불가 | rule 필터 | 향후 검색 | 영향 판정 | rule 입력 |
| V420-F08-I | behaviour=event:Intrusion; 해당 연결 이벤트만 일치 | 행동 필터 | 향후 검색 | 영향 판정 | 행동 선택 |
| V420-F08-L | behaviour=event:LineCrossing; Intrusion과 독립 기대값, 방향 판정 변경 없음 | 행동 필터 | 향후 검색 | 영향 판정 | 행동 선택 |
| V420-F08-D | behaviour=scenario:intrusion-dwell; 저장된 scenario_name 근거, scenario ID 추정 금지 | 행동 필터 | 향후 검색 | 영향 판정 | 행동 선택 |
| V420-F08-O | behaviour=scenario:loitering; dwell과 별개 결과, 미저장 행동 추론 금지 | 행동 필터 | 향후 검색 | 영향 판정 | 행동 선택 |
| V420-F09 | AND/OR; 같은 필드 OR/다른 필드 AND, 다른 관측 및 다른 연결 이벤트 조합의 거짓 일치 거부 | 복합 반례 | 향후 검색 | 영향 판정 | 복합 검색 |
| V420-F10 | invalid/unknown; 모르는 field·빈 값·limit0/201·행동 namespace 오류 거부; 불명 UTC는 별도 결과 | 파싱/unknown | 향후 검색 | 영향 판정 | 오류/미확인 |
| V420-C01 | cursor; 동일 UTC 5개를 2/2/1로 정확히 순회, 중복/누락 없음 | pagination | 향후 연속 페이지 | 영향 판정 | 다음 페이지 |
| V420-C02 | cursor; 조건·사용자·scope 변경/변조 거부, 5분 만료·서버 재시작·축출 구분 | cursor 반례 | 향후 만료 | 영향 판정 | 재검색 안내 |
| V420-C03 | 페이지 중 추가/삭제; 새 hit는 새 검색에만, 기존 membership 고정·삭제 hit 재생 거부 | 동시성/수명 | 향후 순환 | 영향 판정 | 상태/페이지 |
| V420-E01 | event 우선; 동일 원본 전체 coverage에서 event 선택, 다른 원본의 같은 UTC 유지 | 선택 oracle | 향후 선택 | 영향 판정 | 원본/이벤트 |
| V420-E02 | partial/fallback/미완성; 입증 범위만 event 우선, 남은 원본 유지·complete 승격 금지 | 부분 구간 | 향후 파생 | 영향 판정 | 부분/불가 표시 |
| V420-P01 | hit→원본 파일; nonzero PTS·timebase·edit 기준 실제 목표 frame 오차≤1 frame duration | 실제 파일/독립 decode | 향후 재생 | 영향 판정 | 검색 시점 재생 |
| V420-P02 | hit→파생 파일; 원본과 다른 시작점·partial 범위·서로 다른 GOP 목표 위치 | 실제 파생 파일 | 향후 재생 | 영향 판정 | 이벤트 seek |
| V420-P03 | 불명/복수/삭제·재생 중 보존; 임의 offset 금지, 권한 재검사·fd/hold 수명 유지 | 실패/보호 | 향후 삭제 병행 | 영향 판정 | 불가 사유 |
| V420-A01 | GET /ops/api/recordings/search; admin/scoped operator 정상, anonymous/viewer/integrator/다른 채널 거부 | 실제 HTTP auth | 향후 역할 | 영향 판정 | 접근 경계 |
| V420-A02 | 공개 JSON·오류·건수·cursor; raw path/URL/JSON/비밀 및 금지 채널 정보 없음 | HTTP 응답 경계 | 향후 역할 | 영향 판정 | 안전 표시 |
| V420-U01 | /ops/events 검색; 필터→결과→페이지→목표 재생, empty/invalid/expired, 늦은 응답/선택 변경 안전 | UI 코드/API | 향후 UI 병행 | 영향 판정 | 변경 기능 직접 조작 |
| V420-U02 | /ops/events 표시; 390/1440px·light/dark에서 필터/표/플레이어 잘림 없음, nav/client 경계 유지 | 영향 정적 검사 | 비대상: 외관 | 비대상: 외관 | 변경 영역 직접 시각 확인 |
| V420-K01 | v4.1 golden bytes/reader와 새 검색; digest 불변, 기대 ID/시간 의미 유지 | 기존+새 호환 | 향후 회귀 | 영향 판정 | 비대상: reader |
| V420-K02 | 현재 V2/generation source; SQLite 유무·재개방 후 검색 동등, pin/hold/삭제 계약 유지 | 현재 경로 통합 | 향후 회귀 | 영향 판정 | 조회/재생 연결 |
| V420-K03 | 검색 병행 녹화; 새 source worker 없음·검색 작업을 미디어 callback에서 수행하지 않음·종료 정리 | 한정 runtime 통합 | 향후 녹화 병행 | 영향 판정 | 비대상: 내부 수명 |


### V420 단기 검사 소스 연결

아래는 기존 native fixture와 Node 검사의 기능 연결이다. native fixture는 현재 제품 runtime
archive와 해당 빌드의 C++ 정의·include·link 입력으로 컴파일한다. 실행 결과는 개발 기록에 둔다.
이 표는 실행 증거나 릴리즈 UI/장시간 검사를 대신하지 않는다.

| 기능 | 기존 검사 소스 |
| --- | --- |
| M01~03 | `scripts/internal/recording_search_model_smoke.cpp` |
| F01~10 | `scripts/internal/recording_search_filter_smoke.cpp`, `scripts/internal/recording_search_events_smoke.cpp` |
| L01~02 | `scripts/internal/recording_search_generation_smoke.cpp`, `scripts/internal/recording_search_source_smoke.cpp` |
| C01~03 | `scripts/internal/recording_search_cursor_smoke.cpp` |
| E01~02 | `scripts/internal/recording_search_precedence_smoke.cpp`, `scripts/internal/recording_search_playback_smoke.cpp` |
| P01~03 | `scripts/internal/recording_search_seek_smoke.cpp`, `scripts/internal/recording_search_derived_seek_smoke.cpp` |
| A01~02 | `scripts/internal/recording_search_application_smoke.cpp`, `scripts/internal/recording_search_http_checks.mjs` |
| U01 | `node --test scripts/internal/recording_search_ui_state.test.mjs` |
| K01~03 | `scripts/internal/recording_search_compatibility_smoke.cpp`, `scripts/internal/recording_search_concurrent_smoke.cpp`, `scripts/internal/recording_search_cost_smoke.cpp` |

릴리즈 실제 UI의 V420 대상 연결은 [UI 풀테스트 기준](manual-ui-fulltest.md#v420-검색-ui-추가-대상)에 둔다.


## B14 공개 증거 정제 사전 등록

기존 OPS-163/SAFE-196 공개 준비의 자료/검증 경계 보완이며 새 제품 기능 ID가 아니다.
[중앙 B14 정의](history/README.md#중앙-기록과-backlog-종료-본문)를 따른다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B14-01 | 과거 증거 보존 결정 | JPEG20 직접 열람·원본18 hash/metadata | 비대상: 공개 자료 | 비대상: 공개 자료 | 과거 화면 검토이며 새 UI 실행 아님 |
| B14-02-U/A/M | 정제·제한 허용·소비자 | 치환/비밀/JSON/충돌 자체검사·exact20 hash 허용 반례·A03·원본/정제본 전수 대조 | 제품 불변으로 기존 유지 | 제품 불변으로 기존 유지 | 픽셀/action 불변으로 기존 유지 |
| B14-03/04 | 공개 검사·마감 | public history500·배포/출처·Actions 대응·문서/정리 | 비대상: 공개 준비 | 비대상: 공개 준비 | 비대상: CLI |

## B11 저장·관측 구조 보완 사전 등록

현재 정의는 아래 표와 `verify_recording_generation_scale.sh`, `verify_recording_current_observer.sh`의 독립 기대값이며,
불변 조건은 [B11 계약](superpowers/specs/2026-09-19-recording-catalog-cost-contract.md#b11-삭제-완료-상세의-현재-상태-분리-2026-09-26)이다.
새 제품/UI 기능 ID가 아니라 내부 구현·회귀 검증 단위다.

| 기능 ID | 기능/검증 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B11-C01 | 삭제 영수증 strict codec/계약 반례 | 집중·문서 검사 | 변경 영향 판정 후 | 후속 별도 실행 | 비대상: 내부 저장 |
| B11-P01 | 삭제 current 축약·ID/재시도·용량·재생 거부 | generation 집중 | 변경 영향 판정 후 | 후속 녹화120분 | 영향받는 기존 녹화 UI 별도 판정 |
| B11-P02 | full/receipt 복구·SQLite fallback·손상 거부 | projection/append/runtime | 변경 영향 판정 후 | 후속 녹화120분 | 비대상: 내부 복구 |
| B11-P03 | pin/hold/job·과거 참조·상세 재획득 | consumers/영향 회귀/build | 변경 영향 판정 후 | 후속 녹화120분 | 기존 녹화 UI 영향 판정 |
| B11-P03-T | 삭제 이력 timeline ID·mapping·상태 보존 | generation consumers·실자료 조회 | 변경 영향 판정 후 | 후속 녹화120분 | 기존 녹화 UI 영향 판정 |
| B11-O01 | 관측 증분·무효화·prefix/교체 반례 | 관측기 자체검증 | 비대상: 전용 관측기 | 후속 녹화120분 준비 | 비대상: CLI |
| B11-O02 | 실패 metadata/현실 상세 누적 비용 | 한정 실측·원본 불변/정리 | 비대상: 단기 준비 | 장시간 PASS 대체 불가 | 비대상: CLI |
| B11-O03 | 2,049개 삭제 이력의 현행 timeline·복구·관측 비용 | 실제 generation 전이 후 SQLite/JSONL 재개방 15초·timeline 4초·native 관측 3초·root/RSS 기준과 삭제/충돌 의미 대조 | 변경 영향 판정 후 | 녹화 120분 선행 단기, 대체 불가 | 비대상: 내부 저장/조회 |

## S11 녹화 UI 실행 연결 보완

내부 검증 단위이며 기존 V410-S06-I27~I34 8개·31 action을 유지한다. 사전 정의·결과는 중앙 테스트 기록 B10을 따른다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B10-U01 | 임시 계정 메모리 driver | PASS: 비출력·handoff 미생성·mode 경계、B10 준비기 6/6 | 비대상: 테스트 준비 | 비대상: 테스트 준비 | 실제 로그인은 U04/U05 |
| B10-U02 | driver 실패·취소·정리 | PASS: 취소·관측 실패·정리、UA/SF 21/21·proxy 11/11 | 비대상: 테스트 준비 | 비대상: 테스트 준비 | 실제 브라우저 정리 별도 |
| B10-U03 | 조작·시각·네트워크 증거 | 예정: 입력·redaction·경로/hash·실패 보존 | 비대상: UI 수집 | 비대상: UI 수집 | 준비 PASS는 실제 UI 아님 |
| B10-U04 | I30 실제 영상 제어 | 비대상: 실제 UI | 기존 PASS 영향 판정 | 실제 재생 영향 판정 | 예정: 재생/정지/탐색·프레임/Range·crash |
| B10-U05 | I27~I34 실제 UI 전수 | 비대상: 실제 UI | 기존 PASS 영향 판정 | 녹화120분 선수 | 예정: 31 action·역할·4 viewport×2 theme |
| B10-L01 | 현행 녹화 장시간 | 기존 집중 결과 대조 | 기존 PASS 유지 판정 | 승인: UI 통과 후120분·자원·보존/복구/삭제 | 대체 불가 |

## S11 B-07 누적·실제 통합

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B07-S01 | 큰 상세1/16/32 누적 | 예정: 실제 파일·공개 B 전이·비용 | 고정 뒤 판정 | 녹화 자원 영향, 미실행 | 비대상: CLI |
| B07-S02 | 삭제1020/2049 누적 | 예정: 삭제·충돌·복구·저장량 | 고정 뒤 판정 | 녹화 자원 영향, 미실행 | 비대상: CLI |
| B07-S03 | 비용·관측 | 예정: 준비/제품/관측 분리·기존상한 | 고정 뒤 판정 | 녹화 관측, 미실행 | 비대상: CLI |
| B07-H01 | 실제 HTTP·보존 | B11 최종 단기 74/74 PASS: 실제30.1초·HTTP최대1.431초·복구/세 기동·정리. 샌드박스 fixture 시간초과→동일 권한 조정 실행 PASS 이력 보존 | 영향받는 장시간 별도 판정 | 녹화 전용 후속 | 실제 UI 별도 |
| B07-I01 | 현행5단계 통합 | B11 최종 PASS: 35+40+10+46+27개, 두 기동 각각2출력·HTTP/파일 hash·기존 출력 보존·정리, timeline최대3.965초 | 영향받는 장시간 별도 판정 | 녹화 전용 후속 | 실제 UI 별도 |
| B08-R01 | 정확한 이전 snapshot 회수 | 집중 PASS: target 권위·기존 파일 보존·재개방. 누적비용은 미판정 | 보존·복구 변경 영향 판정 | 녹화 누적 직접 영향 | 비대상: CLI |
| B08-R02 | 회수 중단·손상·reader 반례 | 집중 PASS: PREPARED/PUBLISH_INTENT·바뀐 파일·열린 FD·lock-free 관측 Busy/단일세대 | 보존·복구 변경 영향 판정 | 녹화 누적 직접 영향 | 비대상: CLI |
| B08-C01 | 누적 비용·진단 | 단기 PASS: 1/16/32와 1,020/2,049 규모·현재 snapshot 1개·관측 손실 분리. 실제 JS/HTTP는 B08-H01에서 확인 | 보존·복구 변경 영향 판정 | 녹화 120분 별도 | 비대상: CLI |
| B08-H01 | 실제 HTTP·보존 재검증 | 단기 73/73 PASS: 실제 30초·HTTP 최대1.323초·정리. 장시간 자원 추세와 영향 변경 뒤 재검증은 별도 | 보존 변경 영향 판정 | 녹화 120분 별도 | 실제 UI 별도 |
| B08-I01 | 현행5단계 실제 통합 | 최종 PASS: 35+40+10+46+27개, 두 기동 각각 새 2출력·HTTP/파일 hash·기존 출력 보존·정리. 첫 실패 auth400, 뒤 HTTP4초, 임시 journal ENOENT 이력은 B08 기록에 보존 | 보존 변경 영향 판정 | 녹화 120분 별도 | 실제 UI 별도 |
| B08-I02 | 검증기 SQLite 임시 journal 경쟁 | 집중 9/9·관측기 회귀 67/67 PASS: 정확한 임시 journal ENOENT만 live 비원자 관측에서 인정. 실제 통합 최종 결과는 B08-I01 별도 | 30분 관측 경계 영향 판정 | 녹화 120분 관측 영향 판정 | 비대상: 내부 검증기 |
| B08-Q01 | 단일 요청의 반복 기록 검증 | 집중 PASS: 첫 엄격 검증 뒤 동일 요청 전체 archive 읽기 1회·typed 값 보존 | 비대상: 내부 단기 | 녹화 재생 영향 판정 | 비대상: 내부 저장 |
| B08-Q02 | 재사용 수명·상한 | 집중 PASS: 새 요청·복사·재개방·append·회전에서 엄격 검증, 0 예산 fallback | 비대상: 내부 단기 | 녹화 재생 영향 판정 | 비대상: 내부 저장 |
| B08-Q03 | 변조·소유 반례 | 집중 PASS: 같은 크기/mtime 복원·다른 행·inode·link·PID·foreign 거부, FD 수명 | 비대상: 내부 단기 | 녹화 재생 영향 판정 | 비대상: 내부 저장 |
| B08-Q04 | Catalog 소비자·구성 교차 | 집중 PASS: media eligibility·hold와 지원·비지원 구성; 삭제 영향 회귀는 별도 | 비대상: 내부 단기 | 녹화 재생 영향 판정 | 비대상: 내부 저장 |
| B09-F01 | 최종 소스 결속·단기 | 예정: build/auth/media/environment/docs/inventory·증거 영향 | 30분 범위 재판정 | 120분 범위 재판정 | 실제 UI 범위 재판정 |

## S11 B-06 현행 검증 연결

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B06-V01 | 종료 Catalog 진단 | PASS: B/legacy·손상·원본 불변·안전한 분류 | 비대상: 도구 자체 | 녹화 복구 검사에 연결, 미실행 | 비대상: CLI |
| B06-V02 | 현행 UI seed | PASS: B 생성/재개방·기존 독립 기대값 | 비대상: 도구 자체 | 비대상: UI 준비 | 준비 자체검사; 실제 UI 미실행 |
| B06-V03 | live 원장 관측 | PASS: C++ codec·순서/손상/회전·실제 writer/삭제 | 고정 뒤 영향 판정 | 녹화 관측기에 연결, 미실행 | 비대상: CLI |
| B06-V04 | 용량·실행 연결 | PASS: 현행 파일 계상·hold cache·구형 소비자 분리 | 고정 뒤 영향 판정 | 녹화 자원 관측 연결, 미실행 | seed 연결만, 실제 UI 미실행 |

## S11 B-05 기본 구성 연결

소비자 보호 뒤 실행할 기본 구성 단위의 사전등록이다. 내부 집중 PASS로 실제 앱/장시간을 대체하지 않는다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B05-R01 | B default/fresh | PASS: marker·current·예약·재open | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 구성 |
| B05-R02 | V1 source 보존 | PASS: 기존 bytes/ID·fresh 조회 | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 구성 |
| B05-R03 | 시작 복구 | PASS: PREPARED/target·불확실 거부 | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 구성 |
| B05-R04 | 지원 구성 | PASS: core 지원 조합·SQLite 경계; 미지원 전체 서버 미실행 | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 구성 |
| B05-R05 | 경로·owner | PASS: 허용alias·symlink/fork 거부 | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 구성 |
| B05-R06 | 공개 상태 | PASS: mode/degraded·채널 필터; auth 구현 무변경 | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 실제 상태 UI: 후속 최종 |
| B05-R07 | 수용 범위 | PASS: 형식/행·자연count/ordinal | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 구성 |

## S11 B-05 소비자 보호 연결

실행 전 정의는 중앙 테스트 기록의 B05-P01~P05다. 기본 runtime 전환 전의 내부 소비자 단위다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B05-P01 | finalize+hold | PASS: 단일 변경·SQL 실패·fresh 복구 | 미실행: 고정 후 판정 | 미실행: 녹화 최종 | 비대상: 내부 저장 |
| B05-P02 | read-only 임시 보호 | PASS: acquire/release·rollback·범위 | 미실행: 고정 후 판정 | 미실행: 녹화 최종 | 비대상: 내부 저장 |
| B05-P03 | 보호 소유 결박 | PASS: owner/파일/cache/PID·중단 상태 거부 | 미실행: 고정 후 판정 | 미실행: 녹화 최종 | 비대상: 내부 저장 |
| B05-P04 | 예약 소비자 | PASS: writer/파생 예약·retry·V1 | 미실행: 고정 후 판정 | 미실행: 녹화 최종 | 비대상: 내부 저장 |
| B05-P05 | 재생·이벤트·보존 교차 | PASS: pin/hold·삭제·참조·cold | 미실행: 고정 후 판정 | 미실행: 녹화 최종 | 실제 UI: 후속 최종 |

## S11 B-04 게시·중단 복구

실행 전 등록 후 게시·중단 복구165개와 관련 회귀1,409개·전체 빌드가 통과했다.
후보 PASS와 실제 게시/복구 PASS를 구분하며 runtime 기본 활성화·누적/실제 앱 결과가 아니다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B04-T01 | 정상 전환·권위 | PASS: 원본/B 동등·old/recovery owner 차단·fresh 쓰기·기존 ID/경로 | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 저장 |
| B04-T02 | crash 내구 경계 | PASS: receipt/link/marker/manifest 중단·정리 재중단 | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 저장 |
| B04-T03 | PREPARED 복구 | PASS: fresh source/domain·inode/hash·부재·predecessor 결박 | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 저장 |
| B04-T04 | 승격 소유 | PASS: 정확 nlink2만 처리·foreign/불명확 보존 | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 저장 |
| B04-T05 | 불확실 상태 | PASS: intent·손상·조회오류·모순 거부·유효 target 복구 | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 저장 |
| B04-T06 | 회전 연결 | PASS: checkpoint 중단·live 소유 정리·기존 SQL/비용/guard | 미실행: 고정 뒤 판정 | 미실행: 녹화 최종 | 비대상: 내부 저장 |

## S11 B-04 게시 영수증 값 계약

실행 전 등록 후 내부 값 codec74개·빌드 통과, 교체 descriptor/ID 호환 보완 후101개·manifest 영향 회귀 통과.
보완 이후 전체 서버 빌드도 게시 통합 소스에서 통과했다. 값 codec 자체는 실제 게시·복구·삭제의 검증 권위가 아니다.
개별 결과는 [B-04 영수증 기록](https://github.com/dhseo90/MediaServer/blob/0f85cec7ea066ff626f7b2983f924468467c9717/docs/release-artifacts/v4.1.0/b04-generation-receipt-20260925/results.md)을 따른다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B04-R01 | 정상 영수증 | PASS: cutover/checkpoint·두 phase canonical 값 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-R02 | strict 입력 | PASS: unknown/손상/중복/비정규·출력 불변 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-R03 | source/target 결박 | PASS: store·세대·marker/source·root/stage 대조 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-R04 | 소유 파일 범위 | PASS: 중복/escape/device/세대·필수 descriptor·빈 active | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-R05 | 누적·정수 | PASS: 64개 초과·큰 원문·uint64/overflow; 물리 비용 검사는 아님 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-R06 | 지원·권위 분리 | PASS: crypto 조합·no I/O·caller admission·정리 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-R07 | 원자 교체 파일 결박 | PASS: replacement marker·predecessor file 필수/금지·canonical bytes·고유 inode. R01~06 확장 형식 재검증 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-R08 | store ID 호환 | PASS: 기존 점/콜론 ID 수용·경로 표현 거부·고정 구성 파일명 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |

## S11 B-04 실제 전환 후보

실행 전 등록 후 [68개·빌드 통과](https://github.com/dhseo90/MediaServer/blob/0f85cec7ea066ff626f7b2983f924468467c9717/docs/release-artifacts/v4.1.0/b04-cutover-candidate-20260925/results.md).
caller 소유 새 stage의 비공개 후보만 생성하며 marker/manifest 게시·복구는 후속이다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B04-C01 | 소유·원본 보존 | PASS: 미개방·managed·stage 소유·실패 출력 불변 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-C02 | domain·snapshot | PASS: V1/V2·16종 값·예약·accepted·pending hold 독립 대조 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-C03 | 표현·물리 재시도 | PASS: plain/blank/compressed/receipt·canonical 사본·순서 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-C04 | 출력 조각·누적 | PASS: 크기/행/단일행/빈 원장/65조각 체인·분할 동등성 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-C05 | 오류 격리 | PASS: 뒤 행 domain·ID·순서·손상, 후보 미공개·원본 불변 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-C06 | 파일·지원 | PASS: O_EXCL·I/O·unsafe stage·미지원·동일bytes inode 교체·생성 소유 보고 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-C07 | cold·활성 상세 | PASS: latest/provenance·active 보호·inactive 해제·공개 authority 없음 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |

## S11 B-04 원문 방문 세션

실행 전 등록이다. 준비 세션의 소유·freeze만 검증하며 전환 게시·복구와 실제 서버 활성화는 후속이다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B04-S01 | 원문·cold view | PASS: 정상·빈 원장·blank·비정규 outer·wrapper·retry·whole SHA/offset 불변14개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-S02 | 쓰기 freeze·읽기 유지 | PASS: 모든 원장 변경·중첩 거부, cold 취득/deadlock 경계5개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-S03 | 실패 후 정리 | PASS: false/throw·summary 불변·freeze 해제·재방문5개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-S04 | 권위 변조 거부 | PASS: 원문/marker/root/attachment/FD·lease 변경·poison10개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-S05 | 소유·선수조건 | PASS: B/pending/foreign/no attachment/fork 거부5개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-S06 | 지원·영향 회귀 | PASS: backend/crypto 경계7개·Journal78/Catalog249/append219/공개읽기106/회전123; build 기록은 중앙 참조 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-S07 | snapshot 내부 값 분리 | PASS: 공개 export 권위 거부·exact bytes·명시 store 대조8개(2지원 조합) | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |

## S11 B-04 기존 원문 전환 준비

독자: 녹화 저장 구현·검증 담당자. 수명: 형식 전환부터 S11 고정까지. 실행 전 등록이다.
이 단위는 읽기·준비의 envelope 경계이며 Catalog 전환/게시 완료가 아니다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B04-P01 | 기존 표현 수용 | PASS: canonical/비정규 outer/빈 LF/원본 offset 3개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-P02 | 압축·receipt·순서 | PASS: wrapper·originalSha256·동일 ID 물리 재시도·ordinal 1개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-P03 | 실패·출력 경계 | PASS: 손상·미지원·미완결·방문자 거부·정확한 행 상한·summary 불변 10개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-P04 | FD·원본 결박 | PASS: 다른 FD·교체·동일 길이 변경·offset/전체 SHA 8개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-P05 | 한 행씩 처리 | PASS: 1/4096행의 callback 크기·순서·독립 전체 SHA 2개; RAM 실측 아님 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B04-P06 | 지원·회귀·정리 | PASS: 빈 입력/crypto-off 2개·새 전체 빌드·cleanup; 불변 기존 회귀 유지 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |

## S11 B-03 세대 회전

독자: 녹화 저장 구현·검증 담당자. 수명: B 회전 연결부터 S11 고정까지. 실행 전 등록이다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B03-C01 | 회전·재Open | PASS: 수동/자동·두 세대·독립 current/SQL 16개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B03-C02 | 안정 참조 | PASS: ID/최초 ordinal/identity·cold 검증·다른 owner 거부 8개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B03-C03 | 게시 실패 격리 | PASS: 준비·rename 전/후·SQL 실패·엄격 복구 44개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B03-C04 | 과거 비용 비증가 | PASS: 고정 현재/증분·과거 상세 증가·파일 불변 4개; 누적/HTTP 판정 아님 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B03-C05 | 작업·예약·상한 | PASS: 진행 작업·복수 출력·invalid 무회전·admission/overflow 38개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B03-C06 | 지원·영향 회귀 | PASS: 기존 B/v1·미지원 차단 13개, 영향 1,340 assertion·빌드·정리 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |

## S11 B-03 증분 저장

독자: 녹화 저장 구현·검증 담당자. 수명: B 쓰기 구현부터 S11 고정까지. 아래는 실행 전 등록이다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B03-W01 | append·예약·재Open | PASS: 독립 current/원본 byte 대조70개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B03-W02 | 충돌·쓰기 전 거부 | PASS: ID/tuple·domain·순서·상한·owner와 무변경40개 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B03-W03 | durable 실패 격리 | PASS: poison·엄격 새 owner 복구·미완결 거부53개, 초기 오류 보존 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B03-W04 | 증분 SQL·참조 수명 | PASS: 변경 key·기존 링크/권위·과거 파일 불변38개; 누적 계측은 후속 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |
| B03-W05 | 지원·영향 회귀 | PASS: 기본 read-only·v1·B finalize+hold 사전거부16개, 영향 회귀966개·빌드 | 미실행: 고정 후 영향 판정 | 미실행: 녹화 전용 최종 | 비대상: 내부 저장 |

## S11 B-03 내구 기록 전 검증

독자: 녹화 저장 구현자. 수명: B 증분 쓰기·회전 구현부터 S11 코드 고정까지.
비변경 검증 경계·영향 회귀는 통과했으며 실제 B 쓰기는 계속 차단한다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B03-V01 | 정상·중복 domain 수용 | PASS: 독립 기대 결과·실제 적용 대조130개 | 미실행: B 코드 고정 뒤 영향 판정 | 미실행: 녹화 전용 최종 검증 | 비대상: 내부 저장 |
| B03-V02 | 오류 무기록·무변경 | PASS: ID·예약·참조·domain·상태 오류 뒤 current/IDs/revision/hold·원장/SQL 불변296개 | 미실행: B 코드 고정 뒤 영향 판정 | 미실행: 녹화 전용 최종 검증 | 비대상: 내부 저장 |
| B03-V03 | 예약 인덱스 검증 분리 | PASS: namespace·tuple/time·순서·복수 출력 거부 뒤 불변72개 | 미실행: B 코드 고정 뒤 영향 판정 | 미실행: 녹화 전용 최종 검증 | 비대상: 내부 저장 |
| B03-V04 | 영향 회귀·쓰기 차단 | PASS: 지원 조합·쓰기 차단12개, scratch/공개읽기/Journal/Catalog/파생 작업515개·전체 빌드 | 미실행: B 코드 고정 뒤 영향 판정 | 미실행: 녹화 전용 최종 검증 | 비대상: 내부 저장 |

## S11 B-02 불변 세대 파일 안전 읽기

독자: 녹화 저장·검증 구현자. 수명: B안 snapshot·identity·과거 원문 복구 구현부터
S11 코드 고정까지. 제품 Open에 아직 연결되지 않은 reader 단위이며 완전 복구 PASS가 아니다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B02-I01 | 불변 파일 읽기 | 허용된 snapshot/identity/evidence 고정 이름·descriptor와 원문 bytes 일치 | 미실행: 단기 reader | 미실행: 최종 소스 판정 전 | 비대상: 내부 읽기 |
| B02-I02 | 소유·경로 차단 | root/file symlink·hardlink·임의 이름·세대 숫자 비정규/0·파일 교체 거부. 현재 manifest 세대 일치는 별도 검사 | 미실행: 단기 reader | 미실행: 최종 소스 판정 전 | 비대상: 내부 읽기 |
| B02-I03 | 손상·상한 차단 | 크기/hash 변조·누락·caller byte admission·1GiB 형식 상한, 실패 출력 불변 | 미실행: 단기 reader | 미실행: 최종 소스 판정 전 | 비대상: 내부 읽기 |
| B02-I04 | 암호 미지원 | crypto-off 파일 검증 fail-closed, 기존 v1 경로는 변경하지 않음 | 미실행: 단기 reader | 미실행: 최종 소스 판정 전 | 비대상: 내부 읽기 |
| B02-I05 | cold 구간 읽기 | 전체 파일 SHA를 스트리밍 대조하고 지정 offset/length만 반환; 선두/중간/끝/0길이와 큰 파일에서 출력 크기 확인 | 미실행: 단기 reader | 미실행: 최종 소스 판정 전 | 비대상: 내부 읽기 |
| B02-I06 | cold 구간 거부 | offset+length overflow·범위 이탈·caller 결과 admission·원본 교체·crypto-off 거부, 실패 출력 불변 | 미실행: 단기 reader | 미실행: 최종 소스 판정 전 | 비대상: 내부 읽기 |
| B02-T01 | source 얇은 값 | source-binding 현재 요약·latestMutationId의 고정 schema/canonical 왕복, 값 상한·잘못된 ID/필드 거부 | 미실행: 단기 값 codec | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-T02 | job 얇은 값 | derived-job 현재 요약·출력/원본 ID 목록·상태·latestMutationId의 canonical 왕복, 중복/상한/모순 거부 | 미실행: 단기 값 codec | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-T03 | 요약과 원문 경계 | 얇은 값의 parser 성공은 원문 검증·제품 import 성공이 아님; 실패 output 불변·crypto-off 동일 판정 | 미실행: 단기 값 codec | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-P01 | 제품 현재 상세 ID 보존 | Catalog의 bound source·derived job 현재 얇은 상태가 실제 적용된 latest mutation ID를 보유하고 동일 내용 재시도/복구 후에도 현재 원문을 가리킴 | 미실행: 제품 집중 회귀 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-P02 | 현재 상태 snapshot 내보내기 | 실제 Catalog의 현재 값·얇은 상세·최초 수용 ID가 검증된 identity 결과·배타 cut과 일치하는 canonical snapshot으로 생성됨 | 미실행: 제품 집중 회귀 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-A01 | active 전체 엄격 읽기 | manifest가 결박한 prefix와 이후 완결 tail을 순서대로 읽고 배타 cut부터 물리 ordinal·원문 locator를 부여하며 원문·digest·canonical을 검증 | 미실행: 독립 집중 검증 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-A02 | active 손상·경쟁 거부 | prefix hash/size, 미완결·비정규 행, symlink/hardlink·inode/size 교체·상한/overflow를 실패 시 output 불변으로 거부 | 미실행: 독립 집중 검증 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-A03 | active 메모리·복구 경계 | caller admission 초과를 읽기 전에 거부하고 읽은 active 행만 반환; 과거 archive·snapshot domain 복원을 PASS로 대체하지 않음 | 미실행: 독립 집중 검증 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-A04 | crypto-off fail closed | B active digest 검증이 불가능한 빌드에서 원본 보존·output 불변으로 거부하고 기존 v1 경로는 변경하지 않음 | 미실행: 독립 집중 검증 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-A05 | active 검증 실행 연결 | `./server.sh verify-v410-recording-generation-active`가 A01~A04, 시작/종료 source hash·cleanup을 확인하고 제품 빌드에 reader를 포함 | 미실행: 독립 집중 검증·빌드 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-C01 | cold 원문 취득 | 검증된 identity 최초행 locator의 evidence 또는 이전 세대 봉인 active 고정 파일 전체 SHA를 사용 시 대조하고 지정 한 행만 취득; 일반·예약·receipt·압축 행의 물리/논리 canonical·행 SHA·identity·metadata 일치 | 미실행: 독립 집중 검증 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-C02 | cold 손상·결박 거부 | 파일·행 hash/길이/범위, 다른 payload·ID/type/entity/time·예약 tuple, 안전하지 않은 파일 이름·링크·교체를 실패 output 불변으로 거부 | 미실행: 독립 집중 검증 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-C03 | 사용 시 비용·상한 | Open 정상 경로의 과거 원문 검증과 분리하고 물리 구간 caller admission·압축 논리 16MiB 상한·원본 파일 전체 SHA 읽기 비용을 명시; 모든 과거 행 상주를 요구하지 않음 | 미실행: 독립 집중 검증 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-C04 | cold crypto-off | digest 미지원 빌드에서는 신규 원문 취득을 거부하고 output·원본을 보존 | 미실행: 독립 집중 검증 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-C05 | cold 검증 실행 연결 | `./server.sh verify-v410-recording-generation-cold-mutation`이 C01~C04·source hash·cleanup을 확인하고 제품 빌드에 reader를 포함 | 미실행: 독립 집중 검증·빌드 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J01 | Journal 참조 좌표 분리 | 현행 dense slot과 B 전역 `uint64` ordinal을 별도 필드·검사로 유지하고 전역 ordinal을 vector index로 사용하지 않음 | 미실행: Journal 집중 검증 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J02 | 기존 참조 수명·checkpoint | v1 참조의 append·예약·중복·checkpoint 동일/변경·재열기 및 stale/foreign 거부·원본 byte 불변 | 미실행: Journal 영향 회귀 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J03 | 자원·crypto-off 경계 | 큰 행 resident fallback·fork·예외·crypto-off 경로를 기존 의미로 유지 | 미실행: Journal 영향 회귀 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J04 | v2 Journal 읽기 경계 | 독점 lease 아래 정확한 v2 marker·store·manifest·snapshot·identity·active 전수 검증 후 별도 read-only 권위 상태로 열기 | PASS: 읽기 집중 검증; Catalog B Open 미연결 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J05 | 미완성 backend 차단 | B Catalog 연결 전 Append/예약/Replay·Catalog 부착을 fail-closed하고 v1 fallback·원본 수정을 금지 | PASS: 미완성 경계 차단; B 쓰기 미구현 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J06 | B 읽기 손상·수명 경계 | marker/manifest/구성 파일·active 손상·교체·fork·crypto-off를 거부하고 정상 v1 경로를 유지 | PASS: 손상·호환 집중 검증; B 제품 복구 미연결 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J07 | B 읽기 실행 연결 | `./server.sh verify-v410-recording-journal-generation-readonly`의 J04~J06·source hash·cleanup 및 제품 빌드 연결 | PASS: 공개 경로 40/40·빌드; 최종 gate 아님 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J08 | B 활성 증분 ID·예약 결합 | 검증된 과거 최초 수용 ID/예약과 현재 active 모든 완결행을 논리 ordinal 순서로 결합해 동일 재시도만 허용하고 ID 충돌·예약 역행/재사용·상한을 거부 | PASS: 집중 검증 7개; Catalog 적용 미구현 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J09 | B 활성 증분 차단·호환 | 모순 active는 Journal B Open에서 원본 불변·lease/FD 정리로 거부하고 정상 v1 Open/Append/Replay·checkpoint를 유지; Catalog B Open/쓰기는 여전히 차단 | PASS: 집중 검증 15개·v1 회귀; B 쓰기 미구현 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J10 | B 복원 원문 참조 | 검증된 세대의 과거 최초 identity와 active의 현재 행을 dense 위치/논리 ordinal로 구분해 opaque 복원 참조를 발급하고, 사용 시 archive/active 원문·hash·identity를 다시 확인 | PASS: 읽기 전용 집중 검증 6개; Catalog 소비 미연결 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-J11 | B 복원 참조 수명·차단 | 다른 ID·세대·store·인스턴스/프로세스·끝난 세션과 파일 교체/손상을 거부, 결과 불변·lease/FD 정리 확인. Catalog B Open·Append·Replay는 계속 차단 | PASS: 집중 검증 10개; Catalog B Open·쓰기 차단 유지 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-Y01 | 세대 Catalog 비공개 후보 복원 | 검증된 snapshot 16종과 active domain 변경을 순서대로 합쳐 독립 기대 상태와 대조하되 live Catalog·SQLite는 공개하지 않음 | PASS: 비공개 집중 검사 4건; active 후 전역 cross-map 재감사는 후속 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-Y02 | 중복·충돌·부분 실패 경계 | Journal이 검증한 동일 ID 재시도만 중복으로 처리하고 다른 identity·예약 선사용·active 중간 실패는 거부; 실패 시 후보·원본·live 상태 불변 및 새 인스턴스 strict 재Open | PASS: 비공개 집중 검사 8건; 공개 B Open은 차단 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-Y03 | 얇은 상세·복원 링크 | source/job 현재 요약을 latestMutationId 원문 링크에 결박하고 진행 작업·필요 source만 상세 검증; 비활성 과거 상세를 정상 복원에서 전수 읽지 않음 | PASS: 비공개 집중 검사 3건; SQL·실제 조회는 후속 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-Y04 | 보류 보호·권위 격리 | active 전이 후 pending hold를 재도출하고 후보 실패·성공 모두 공개 B Open/쓰기·cleanup 진입과 SQLite/미디어 변경을 차단 | PASS: 비공개 집중 검사 2건; 실제 공개 경로는 차단 유지 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-Z01 | 현재 수용 조건 직접 대조 | 관리/비관리 저장소를 구분해 예약 후 V1 확정·삭제 재시도·V2 삭제·진행 작업 출력·원문 표현의 기존 수용 결과를 실제 Catalog 경로에서 확인 | PASS: 실제 수용·strict 재Open 13개; 공개 요청과 직접 원장 차이 구분 | 미실행: B 코드 고정 후 영향 판정 | 비대상: 내부 저장 |
| B02-Z02 | 같은 이력의 snapshot 분할 동등성 | 같은 유효 기록을 서로 다른 배타 cut에서 snapshot+active로 복원해 독립 예상 현재 상태·삭제·참조·보호와 대조; 분할 위치가 수용 결과를 바꾸지 않음 | PASS: 예상 RED 보완 후 cut 비교 11개; 공개 B Open은 후속 | 미실행: B 코드 고정 후 영향 판정 | 비대상: 내부 저장 |
| B02-Z03 | 표현·손상·실패 격리 | 원문 해시/ID·엄격 domain 의미 검증과 snapshot canonical 표현을 구분; 손상·충돌·뒤 행 실패 시 live·원본·SQLite 비공개 유지 | PASS: 격리 18개와 기존 Y/X/J 손상·원문 회귀; 공개 B Open은 후속 | 미실행: B 코드 고정 후 영향 판정 | 비대상: 내부 저장 |
| B02-Q01 | B 공개 읽기 Open | snapshot+active 임시 후보 전체 성공 뒤 현재 map을 공개; 기존 v1 Open과 분리하고 source/job cold 상태 유지 | PASS: 4조합 Q01 28개; 공개 읽기만 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-Q02 | B 현재 상태 SQLite | 검증된 현재 typed 값·source/job 별도 얇은 요약·최소 identity를 직접 투영하고 store/generation/schema 결박; 과거 전체 Replay 금지 | PASS: Q02 9개; 현재 typed SQL·얇은 요약 분리 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-Q03 | B Open 실패 원자성 | 뒤 active/domain 손상·SQL transaction 실패·권위 변경 때 live 미공개·원본 불변; 오류를 fallback 성공으로 바꾸지 않음 | PASS: Q03 15개; SQL 실패·권위 교체 격리 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-Q04 | B 읽기 전용 안전 경계 | append·예약·checkpoint·writer 시작은 쓰기 단계 구현 전 거부; cleanup marker·미디어를 읽기 Open에서 변경하지 않음 | PASS: Q04 29개; 내구 쓰기 차단·원본 보존 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-Q05 | B SQLite fallback·재Open | SQLite 미사용/지원 부재/Open 불가 fallback과 Open 뒤 투영 실패를 구분; 새 owner 재Open 동일 현재 상태 | PASS: Q05 13개; fallback·새 owner 재Open | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-Q06 | B 읽기 영향 회귀 | crypto/backend/SQLite 지원 조합·v1 회귀·cold 손상·hold 관련 읽기·전체 빌드; 등록된 개별 oracle 대조 | PASS: Q06 12개·기존 회귀386개·전체 빌드 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-X01 | snapshot domain 임시 복원 | 16종 row의 기존 domain parser·canonical bytes·key/내부 ID를 임시 투영에 복원하고 실패 시 공개 Catalog 불변 | PASS: 집중 검증; B Open 미연결 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-X02 | 현재 상태 관계 검사 | V1/V2/예약 namespace, segment 상태·삭제·경로·이벤트·참조·hold 복구 입력의 cross-map 모순 거부 | PASS: 집중 검증; B Open 미연결 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-X03 | thin 상세와 최초 수용 결박 | source/job latest ID의 검증된 identity locator·type/entity, accepted-state 전수·배타 cut을 확인하고 필요한 상세만 사용 시 raw 검증 | PASS: 집중 검증; B Open 미연결 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-X04 | 임시 복원 실패 경계 | 손상·누락·다른 세대/저장소·자원 상한·crypto-off 시 임시 결과만 폐기하고 원본/공개 상태를 변경하지 않음 | PASS: 집중 검증; B Open 미연결 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-X05 | 임시 복원 실행 연결 | `./server.sh verify-v410-recording-generation-projection`에서 X01~X04·source hash·cleanup을 확인하고 제품 빌드에 복원 경계를 포함 | PASS: 공개 dispatch·빌드 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |

## S11 B-02 형식 전환 충돌 차단

독자: 녹화 저장·검증 구현자. 수명: B안 managed 전환부터 제품 재기동 판정까지.
현행 v1 writer가 B manifest 공존·v2 marker를 구형 저장소로 오인하지 않도록 하는
단기 안전 검사이며 B 형식 Open/Append/전환 완료 증거는 아니다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B02-G01 | 초기 열기 충돌 | 정상 v1 저장소의 bytes를 보존하고, manifest 이름 공존·v2/손상 marker에서는 Open 거부 | 미실행: 단기 저장 경계 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 경계 |
| B02-G02 | 열기 후 변조 차단 | 이미 열린 v1 writer에 manifest 또는 marker 교체가 생기면 lease·append·replay 거부, 기존 bytes 불변 | 미실행: 단기 저장 경계 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 경계 |

## S11 B-02 현재 catalog snapshot 값 형식

독자: 녹화 저장·검증 구현자. 수명: B안 snapshot 구조 구현부터 제품 복원 판정까지.
아래는 구현·실행 전 단기 반례 정의다. 값 코덱 결과는 catalog export/import·Open·SQLite·
30분/120분/UI 결과가 아니다. [중앙 기록](history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B02-S01 | 값 왕복 | 빈/모든 현재 map kind, object/string/true 값, 독립 canonical header/row literal | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-S02 | 엄격 JSONL | kind/key 순서·중복·extra/duplicate key·overflow·값 타입·LF·입력 크기 거부, 실패 output 불변 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-S03 | manifest/head 결박 | store/세대/배타적 cut, 현 세대 `identity-*` 이름·길이·SHA, 0세대/미래 head 거부 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-S04 | 최초 수용 순서 | accepted-state ID/type/ordinal을 완전 검증된 chain 최초행과 대조, 대상 ID 전수·후행 재시도 포함 배타 cut 검증 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-S05 | crypto 미지원 | 값 코덱·구조 결박은 정상, 암호 체인 검증을 대신하지 않음 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-SR01 | snapshot 검사 실행 연결 | `./server.sh verify-v410-recording-catalog-snapshot`, S01~S05·exit·임시 정리 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |

## S11 B-02 과거 identity 색인 조각 단위

독자: 녹화 저장·검증 구현자. 수명: B안 과거 증거 참조 폐쇄부터 S11 영향 판정까지.
아래는 구현·실행 전 반례 정의다. 독립 코덱 검증은 제품의 snapshot 결박·재기동 복구 또는
장시간 검증을 대체하지 않는다. 결과는 [중앙 기록](history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B02-H01 | 값 왕복 | 빈/예약/일반 물리 행의 canonical·signed 시각·archive 위치와 재시도 multiplicity 보존 | 미실행: 단기 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 색인 |
| B02-H02 | locator 경계 | `identity-<세대>.jsonl`과 active/evidence 고정 이름, 세대·slot·offset/length·범위 및 중첩 거부 | 미실행: 단기 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 색인 |
| B02-H03 | identity·예약 | 동일 ID/identity 재시도와 각 ordinal 보존·최초 ordinal 도출, 다른 identity/tuple·역순 ordinal·store/request/entity 충돌 거부 | 미실행: 단기 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 색인 |
| B02-H04 | 엄격 JSON | schema·추가/중복 키·배열/escape/overflow·비정규 입력 거부와 실패 출력 불변 | 미실행: 단기 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 색인 |
| B02-H05 | 세대 체인 | 2세대 fixture와 3세대 이상 순차 검증, descriptor 길이/SHA·store/세대·ID/ordinal 결박, 메모리 상한 실패 구분 | 미실행: 단기 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 색인 |
| B02-H06 | crypto 미지원 | 값 코덱 범위와 digest 체인 fail-closed 구분 | 미실행: 단기 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 색인 |
| B02-HR01 | 색인 코덱 실행 연결 | `./server.sh verify-v410-recording-identity-shards`의 H01~H06·임시 자료 정리·exit | 미실행: 단기 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 색인 |

## S11 B-02 세대 manifest 저장 단위

독자: 녹화 저장·검증 구현자. 수명: B안 형식 구현부터 S11 영향 판정까지.
아래는 구현 전 단기 반례 등록이며 실행 결과는 [중앙 기록](history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.
manifest 단독 검사는 제품의 snapshot·증분·복구 또는 최종 장시간 합격을 뜻하지 않는다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B02-B01 | 제품 빌드 연결 | `./server.sh build`가 새 manifest source 포함해 exit0 | 미실행: 제품 단기 | 미실행: 최종 소스 판정 전 | 비대상: 내부 빌드 |
| B02-R01 | 검증기 dispatch | `./server.sh verify-v410-recording-generation`이 전체 6개 시나리오를 실행·정리 | 미실행: 단기 형식 | 미실행: 최종 소스 판정 전 | 비대상: 내부 검증 |
| B02-R02 | 파일 준비 검증기 dispatch | `./server.sh verify-v410-recording-generation-files`가 F01~F06 시나리오를 실행·정리 | 미실행: 단기 파일 준비 | 미실행: 최종 소스 판정 전 | 비대상: 내부 검증 |
| B02-M01 | 세대 manifest 왕복 | 정확한 store·generation·cut·파일 길이·digest·정렬 canonical 일치 | 미실행: 단기 형식 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-M02 | 잘못된 값·경로 거부 | 중복/미지원 필드·0/overflow·상위/임의/symlink 경로 거부 | 미실행: 단기 형식 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-M03 | 참조 파일 손상 거부 | 누락·다른 세대·크기/원문 digest 불일치 거부 | 미실행: 단기 형식 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-M04 | 원자 게시 | stage fsync·rename·directory fsync 뒤 한 세대만 선택, rename 후 sync 실패는 불확실로 차단 | 미실행: 단기 형식 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-M05 | 실패 후 원본 보존 | 게시 전 중단·충돌·I/O 실패에 기존 manifest 바이트 불변 | 미실행: 단기 형식 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-M06 | crypto 미지원 경계 | 필수 digest를 만들 수 없는 빌드에서는 신규 형식 거부, 기존 형식 불변 | 미실행: 단기 형식 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-M07 | Open용 구성 검사 분리 | manifest·snapshot·active 확정 prefix만 결박하고 과거 evidence 원문은 사용 시로 유예; 기존 전체 검사 유지, 손상·crypto-off·실패 출력 불변 | 미실행: 단기 형식 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-M08 | 봉인 active 구간 안전 읽기 | 현재 manifest보다 과거 세대인 active 고정 파일만 정확한 길이/SHA·구간으로 읽고, 현재/미래 세대·임의 이름·교체·상한·crypto-off를 출력 불변으로 거부 | 미실행: 단기 형식 | 미실행: 최종 소스 판정 전 | 비대상: 내부 형식 |
| B02-F01 | 세대 파일 정상 준비 | 검증된 원본 FD와 snapshot을 고정 이름·정확한 길이/SHA·빈 active로 준비하고 원본 offset/bytes 및 소유 보고 불변 | 미실행: 단기 파일 준비 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-F02 | 준비 입력 상한 | 세대 0, source 길이 1GiB 초과, 증거 65개, 잘못된 이름·digest·출력 충돌을 파일 생성 전에 거부; snapshot 1GiB 상한은 코드 대조만 함 | 미실행: 단기 파일 준비 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-F03 | 원본 파일 결박 | 닫힌/다른 FD, 길이·해시 불일치, root/source symlink·hardlink를 거부하고 원본 보존 | 미실행: 단기 파일 준비 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-F04 | 중단·충돌 보존 | O_EXCL 충돌, 부분 파일 소유 보고·잔여 보존, 기존 manifest 불변, 준비 결과 재사용 거부 및 소유 fixture 정리 | 미실행: 단기 파일 준비 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-F05 | 게시·재열기 | 준비만으로 manifest 미생성, 별도 명시 게시·읽기 성공, 다음 세대는 새 증거만 포함, 이전 archive 불변, directory fsync 불확실 전파 | 미실행: 단기 파일 준비 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |
| B02-F06 | crypto 미지원 준비 | OpenSSL 없는 빌드에서 준비·별도 게시를 무생성으로 거부 | 미실행: 단기 파일 준비 | 미실행: 최종 소스 판정 전 | 비대상: 내부 저장 |

## S11 B-03 예약 이력 snapshot 코덱 단위

독자: 녹화 저장·검증 구현자. 수명: B안 현재 상태·복구 연결까지. 아래는 구현 전 단기 반례
정의이며 [중앙 기록](history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.
독립 값 코덱은 실제 Journal 복원 또는 B-03 정상 저장 연결 PASS가 아니다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| B03-R01 | 예약 코덱 검증기 연결 | `./server.sh verify-v410-recording-order-snapshot`에서 O01~O06·소유 임시 정리 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 상태 |
| B03-O01 | 빈/정상 왕복 | 빈 bound store·최대 0·ID 집합과 예약 전체 tuple·발생시각/segment 재구성 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 상태 |
| B03-O02 | 정렬·시각 경계 | 입력 순서와 무관한 canonical, sequence gap/int64 최대, 음수/최소 시각, 허용 ID·channel | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 상태 |
| B03-O03 | 예약 충돌 | request/segment/sequence 중복, store·maximum·빈 store 모순 거부 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 상태 |
| B03-O04 | ID 집합 충돌 | ordinary/request·legacy/reserved segment 교차, 집합 중복·잘못된 ID 거부; 허용 namespace 교차 유지 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 상태 |
| B03-O05 | JSON 엄격성 | schema/extra/중복 키/타입/overflow·중첩 array와 인용·escape·비정규 입력 거부, 실패 output 불변 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 상태 |
| B03-O06 | crypto 미사용 | OpenSSL 미사용 빌드에서도 같은 정상 왕복·오류 거부 | 미실행: 단기 값 코덱 | 미실행: 최종 소스 판정 전 | 비대상: 내부 상태 |

## S11 O29 체크포인트 실제 분기 반례

독자: v4.1.0 녹화 저장 구현·검증 담당자. 수명: O29 구조 선택과 영향 회귀까지.
현재 제품 코드의 상주/비상주, 자동/일반, 무변경/축소 후보를 소유 임시 저장소에서 구분한다.
이 단기 반례는 실제 앱·장시간·UI의 합격 증거가 아니다. 실행 정의·실패·결과는
[중앙 기록](history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| O29-C01 | 상주 checkpoint 읽기 | 동일 소유 원장의 resident 핸들·추가 cold 획득 0·바이트 불변 | 미실행: 단기 반례 | 미실행: 대체 불가 | 비대상: 내부 원장 |
| O29-C02 | 비상주 checkpoint 읽기 | resident 해제 후 위치 원문/해시/엄격 파싱·바이트 불변 | 미실행: 단기 반례 | 미실행: 대체 불가 | 비대상: 내부 원장 |
| O29-C03 | 적격 자동 no-op·변조 거부 | 전 물리 행 raw SHA 대조, 무변경은 무쓰기, 같은 길이 변조는 거부·원본 보존 | 미실행: 단기 반례 | 미실행: 대체 불가 | 비대상: 내부 원장 |
| O29-C04 | 일반 무축소 후보 | 후보 직렬화 뒤 크기가 줄지 않으면 inode/바이트/임시파일 불변 | 미실행: 단기 반례 | 미실행: 대체 불가 | 비대상: 내부 원장 |
| O29-C05 | 실제 축소 후보 | receipt 압축 때 정확한 후보 바이트 원자 교체·옛 소유 snapshot 불변·임시파일 부재 | 미실행: 단기 반례 | 미실행: 대체 불가 | 비대상: 내부 원장 |

## S11 O28 근본 원인 분석 진단

독자: v4.1.0 검증 개발 담당자. 수명: 원인 확정까지. 아래 항목은 제품/장시간 합격이 아닌 진단 정확도이며 정의·결과는 [중앙 기록](history/README.md#중앙-기록과-backlog-종료-본문)에 보존한다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| O28-D01 | 자식 정상/실패 안전 분류 | 관측기 진단 자체검사 | 비대상: 진단 도구 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-D02 | 시간초과·출력상한·신호·실행오류 | 고정 코드/unknown 반례·상한 유지 | 비대상: 진단 도구 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-D03 | 단계 추적의 부분/손실/오류 | 기존 archive phase 재사용·비민감 증거 | 비대상: 진단 도구 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-D04 | 실제 native 소규모 경로 | 소유 임시 계측·Open/SQLite/조회/매체/소멸·기존 JSON | 미실행: 별도 영역 | 미실행: 별도 영역 | 비대상: 내부 검증 |
| O28-D05 | 최초 진단·기존 검사 보호 | 후속 오류와 분리·archive/observer 영향 회귀 | 비대상: 진단 도구 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-R01 | 소유 복제·입력 불변 | nofollow·해시·동일 자료 재실행·원본/소스 변경 거부 | 비대상: 진단 준비 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-R02 | 최초 진단/manifest 내구 보존 | 덮어쓰기 거부·안전 필드·source/build hash·후속 오류 분리 | 비대상: 진단 준비 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-R03 | 실패 자료 수명 | 자료 보존·프로세스 종료·소유권·원본 불변 확인 전 삭제 차단 | 비대상: 진단 준비 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-R04 | 실제 소규모 복제/재실행 | 같은 합성 저장소 복제본으로 native 결과·원본 hash 대조 후 정리 | 비대상: 진단 준비 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-C01 | 규모·cache 경계 | 16/1020/2048/2049·4N행·60샘플·64MiB 경계와 실제 입력형 구분 | 비대상: 단기 원인 비교 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-C02 | 복구 비용 분리 | 준비·drain·Open/replay/preflight/SQLite/해제 비용 | 비대상: 단기 원인 비교 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-C03 | 체크포인트 비용 | cold/repeat prefix·후보·직렬화·잠금·수동/자동 경로 분리 | 비대상: 단기 원인 비교 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-C04 | 비교 실패 증거 | 기존 상한·최초 진단/receipt·실패 자료 보존 | 비대상: 단기 원인 비교 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-M01 | 메모리 소유 분리 | journal/live/shadow/prefix의 부분논리량·resident/cold/weak 및 RSS | 비대상: 단기 원인 비교 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |
| O28-M02 | reader/snapshot 수명 | 획득·재획득·해제·조회·새 프로세스 복구 대조 | 비대상: 단기 원인 비교 | 비대상: 대체 PASS 금지 | 비대상: 내부 검증 |

## S11 O27 임시 진단 분기 정리

독자: v4.1.0 검증 담당자. 수명: S11 원인 분석까지. O26 전용 실행 분기는 폐기했으며
S11-O26-01/02의 정의·실패·관측값은 [중앙 기록](history/README.md#중앙-기록과-backlog-종료-본문)에 보존한다.
자원 진단 요구 자체를 완료/제외로 바꾸지 않는다. 기존 제품·저장 계약과 장시간 합격 기준은 유지한다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| S11-O27-01 | 폐기 모드의 준비 전 거부 | 관측기 `--self-test`: 제거 CLI는 exit 2·서버/임시자료 생성 없음 | 비대상: 검증기 CLI 정리 | 비대상: 녹화 120분 대체 아님 | 비대상: 내부 검증기 |
| S11-O27-02 | 기존 관측·판정 경계 | 같은 자기검사의 writer·원장·삭제/복구 및 진단의 장시간 PASS 승격 금지 | 미실행: 이번 정리의 범위 밖 | 미실행: 별도 실행·판정 필요 | 비대상: 내부 검증기 |
| S11-O27-03 | 정적·등록 정합 | 구문·inventory·coverage·문서·diff 검사 | 비대상: 정적 검증 | 비대상: 정적 검증 | 비대상: 제품 UI 변경 없음 |

## S11 O25 전체 페이지 상한 분리·렌더 대기 순서

독자: v4.1.0 녹화 저장·통합 검증 담당자. 수명: S11 통합 마감까지.
제품 출력·공개 API·파일 형식과 기존 HTTP 4초·작업 관측 30초 기준은 바꾸지 않는다.
`allTimelinePages`는 최상위 항목 4,096개, `file-group` 구성원을 포함한 leaf 8,192개,
직렬화된 전체 페이지 64MiB를 서로 다른 상한으로 검사한다. 구성원 4,111개를 가진 최상위
그룹 한 개는 최상위 상한 초과가 아니며, 구성원 8,193개는 leaf 상한으로 거부한다.
중복 ID·페이지 total 변경·offset 상한·byte 상한의 기존 fail-closed 검사도 유지한다.

`S11-CI04`의 첫 dispatch 참조 선택은 관측 대상을 고정하는 계약일 뿐 렌더 선두를 뜻하지 않는다.
새 렌더 순서는 별도 기능 ID `S11-O25-04`로 추적한다. 원본 준비가 역순이어도 이미 준비된
작업끼리는 최초 내구 접수 순서를 지키되, 실행 중 렌더를 선점하거나 미준비 작업을 기다리지 않는다.
동시각 입력은 안정 순서와 기존 queue node 소유를 유지한다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| S11-O25-01 | 최상위와 그룹 구성원 상한 분리 | 4,111개 구성원은 누락 없이 소비하고 최상위 4,096·leaf 8,192·전체 64MiB를 독립 대조 | 미실행 | 미실행 | 비대상: 검증기 내부 페이지 소비 |
| S11-O25-02 | 분리 상한과 기존 fail-closed 반례 | leaf 8,193, 최상위·offset·byte 초과, 중복 ID, 페이지 total 변경을 각각 고정 코드로 거부 | 미실행 | 미실행 | 비대상: 검증기 내부 페이지 소비 |
| S11-O25-03 | 실제 앱과 현행 전체 통합 | 같은 실제 앱 조건에서 두 출력·HTTP/해시·재기동·정리를 확인하며 4초/30초 기준을 완화하지 않음 | 미실행 | 미실행 | 실제 UI 풀테스트 대체 불가 |
| S11-O25-04 | 준비 완료 이벤트의 렌더 대기 순서 | 내구 접수 순서·동시각 안정성·queue node 소유와 실행 중 선점/미준비 대기 금지를 이벤트 통합으로 대조 | 미실행 | 미실행 | 비대상: 내부 렌더 큐 계약 |

실행 전 정의와 최초 페이지 실패, 예상 RED, 작업 대기 실패, 권한 실패, 최종 집중·실제 앱 결과는
[중앙 O25 기록](history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.
inventory 연결 보완은 과거 실패를 지우거나 기존 결과를 새 실행으로 바꾸지 않는다.

## S11 상태 조회 전용 체크포인트 snapshot 사전등록

독자: v4.1.0 녹화 저장·검증 담당자. 수명: S11 누적 상태 병목 보완 검증까지.
공개 상태 JSON·권한·저장/원장/복구/보존/삭제/타임라인 계약은 바꾸지 않고,
카탈로그 전역 잠금을 실제 체크포인트가 보유한 동안에만 상태 조회용 불변 snapshot을 허용한다.
안정화 집중 검사만 실행하며 실제 1,020개 누적, 전체 5단계, 30분·120분·UI 검증은 미실행이다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| S11-STATUS-SNAPSHOT-01 | 체크포인트 잠금 중 동일 snapshot의 mode/recovery/채널별 용량 | 마지막 성공 mutation 직후 상태를 게시하고 세 값을 한 호출에서 대조 | 미실행 | 미실행 | 비대상: 내부 상태 공급 |
| S11-STATUS-SNAPSHOT-02 | 체크포인트 외 잠금 경합의 fallback 금지 | 일반 잠금은 정상 경로를 기다리고 체크포인트 active일 때만 snapshot 사용 | 미실행 | 미실행 | 비대상: 내부 상태 공급 |
| S11-STATUS-SNAPSHOT-03 | 실패·authority 상실·poison 및 모든 탈출의 active 정리 | 예외/실패 후 stale snapshot을 거부하고 정상 잠금 또는 fail-closed | 미실행 | 미실행 | 비대상: 내부 상태 공급 |
| S11-STATUS-SNAPSHOT-04 | 동적 상태와 공개 응답 계약 유지 | 채널 설정·active·storageBlocked·인증 필터는 현재값, JSON 필드/값 의미 불변 | 미실행 | 미실행 | 실제 UI 풀테스트 대체 불가 |
| S11-STATUS-SNAPSHOT-05 | Apply·삭제·재개방·원장 변조 반례와 경로 격리 | 동시 변경은 mutex 이후 새 상태, 동일 길이/inode 교체는 기존 strict 거부, snapshot을 저장·보존·삭제·타임라인에 재사용하지 않음 | 미실행 | 미실행 | 비대상: 내부 저장/상태 경계 |

## LP26-O14 누적 지연 원인 분리와 실제 경로 확인

독자: v4.1.0 녹화 저장·검증 담당자. 수명: S11 누적 비용 판정까지. AGENTS.md의 테스트 정책을 따른다.
수동 전체 체크포인트 반례와 실제 HTTP 실패를 별도 실행 경로로 취급한다. 기존 4초 HTTP 응답,
15초 관측·복구 기준을 유지한다. 안정화 집중 검사만 실행하며 30분·120분·UI 전수는 이번 범위에서 미실행이다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP26-O14-A | 동일 호출의 체크포인트 잠금·타임라인 전체/대기 비용, 수동과 자동 no-op/전체 분기 구분 | 소유 synthetic 복제본과 실제 앱 추적의 경로·시간 대응 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O14-B | 삭제 원본 타임라인의 누락·중복·재생 불가 판정 | 정확한 ID/개수·상태 oracle | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O14-C | 계측 probe와 제품 빌드의 코드 출처 결박 | instrumented 소스와 연결 archive의 freshness/hash 확인 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O14-D | 공개 정상 lifecycle의 삭제가 자동 전체 체크포인트를 유발하는지 분류 | 새 ID를 예약·확정·삭제 요청·파일 부재·삭제 완료한 뒤 같은 호출의 no-op/전체 분기·잠금/전체 시간을 구분; 수동 checkpoint 또는 이미 삭제된 ID 재삭제로 대체 금지 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O14-E | 자동 처리 후 동일 root 재개방·손상 거부 | 기존·신규 삭제 ID와 관측 ID/개수를 정확히 대조하고 복구 손상·투영·정리 오류 0 확인 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O15 | 실제 앱 누적 규모의 상태 HTTP·잠금 경계 | 격리된 두 채널·1초 분할로 원본 1,020개까지 생성·보존/삭제하면서 매 표본 `GET /ops/api/recordings/status` 4초 및 15초 관측 간격을 유지하고, 실패 시 제품 지연 trace·종료·정리를 보존. 이 집중 진단은 120분 PASS가 아님 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O15-B | 이전 실패와 같은 2초 분할 누적 상태 대조 | 동일 두 채널·입력·128MiB/channel·4초 HTTP·15초 관측 제한에서 원본 1,020개를 확인한다. 1초 가속 결과와 journal 크기·checkpoint/잠금·상태 응답을 구분하고, 미도달/실패 시 대체 PASS 금지 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O16 | 체크포인트 묶음 결박 최적화와 손상 거부 | 행별 raw/hash/strict Parse 유지, 시작·끝 전체 결박과 행별 fd 상태 확인, 동일 길이 변조·inode 교체·세대 불일치·crypto-off·재개방 반례, 2,049개 누적 비용을 종전 계측과 비교 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O17 | 수정 후 실제 앱 2초 분할 상태 지연 | LP26-O15-B와 같은 두 채널·입력·1,020개·4초 HTTP/15초 표본 기준으로 체크포인트 최장 잠금과 API 지연을 다시 계측. 120분·자원 추세 PASS 대체 금지 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O18 | 통합 대기 실패 뒤 작업 코드 안전 보존 | 관측 중 실패와 대기 종료 후 실패를 구분하고, 사후 실패라면 복제본의 고정 허용 코드만 최초 상태 증거와 분리해 보존; 미등록 코드·저장 실패 시 정리 거부 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O19 | 실제 앱 통합의 30초 제한 엄격 판정 | 비동기 조회가 30초 뒤 성공하더라도 해당 통합 구간은 timeout으로 거부하고 최초 결과·지연 관측을 남긴다. 기존 다른 대기 호출의 의미는 바꾸지 않는다 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O20-A | 실제 앱 페이지 경계 실패 원인 구분 | 기존 4,096 item/leaf·64MiB 제한을 유지하며 top/offset/leaf 고정 코드와 비민감 수치를 구분한다. O16 오류와 O18 timeout을 섞지 않는다 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O20-B | dispatch 대상과 render 순서 분리 | S11-CI04 반례에서 첫 dispatch 선택을 고정하고 후보 수·원래 순서를 기록한다. render 선두로 가정하거나 늦다고 대상 교체하지 않는다 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O20-C | 독립 terminal·전체 페이지 동시 필요 | 완전 출력 2개·독립 terminal·전체 페이지 적격 중 하나라도 빠지면 실제 앱 통합 PASS를 거부한다 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O23-A | 타임라인 완료 작업 후보의 요청 간 재검증 | 이전 요청의 최대 8건/8MiB 후보를 현재 원장 envelope·출처·상태와 다시 대조하고, 동일 출력 JSON/파일·재획득 감소를 확인한다 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O23-B | 후보 손상·권한 상실·예산 fallback | 동일 길이 원장 변조, detach, 상태/원본 변경, 예산 0·할당 실패에서 낡은 영상을 제공하거나 권위를 복원하지 않으며 hold·메모리 상한을 유지한다 | 미실행 | 미실행 | 비대상: UI 없어야 정상 |
| LP26-O23-C | 동일 채널 9개 이상 완료 작업의 후보 상한 | cache resident/charge는 최대 8 jobs/8MiB, 초과 작업은 strict fallback이며 공개 timeline·파일·hold 결과가 같다 | 미실행 | 미실행 | 비대상: 내부 읽기 최적화 |
| LP26-O23-D | 채널 A→B→A 전환의 관련 후보 수명 | 이전 채널 8개가 다음 채널 후보 게시를 막지 않고, 각 요청이 현재 채널 후보만 bounded 보관하며 재사용마다 strict 대조한다 | 미실행 | 미실행 | 비대상: 내부 읽기 최적화 |
| LP26-O23-E | 삭제·재Open의 resident/charge 정리 | 삭제와 같은 catalog 재Open 뒤 strong job/envelope·owner·charge가 남지 않고 stale 재생 없이 strict 재획득 또는 거부한다 | 미실행 | 미실행 | 비대상: 내부 저장/읽기 경계 |

실행 결과는 중앙 기록에 별도 연결한다. 원인 미확정이나 이전 실패를 사후 PASS로 바꾸지 않는다.

## LP26-O12 누적 안전성·현행 통합 (4번) 실행 전 범위

후속 LP26-O13 원인 진단은 전체 통합 재실행 전에
`node scripts/internal/verify_recording_current_app.mjs --diagnose-restart-boundary`로
같은 격리 입력의 두 번째 기동에서 원본 영속 순서·구간 PTS와 분석 tap PTS를
유한 개수만 기록한다. 이는 안정화 집중 진단이며 실제 이벤트 새 출력·재기동
통합 PASS를 대신하지 않는다. 30분/120분/UI는 이 진단에서 미실행한다.
LP26-O13 통합 보완은 격리된 30초 입력 파일을 ffprobe로 읽어 0/8.333/16.667/25초
키프레임과 timebase를 정확히 검증한 뒤 첫 경계만 두 기동의 조기 이벤트 트리거로 쓴다.
실제 새 원본·두 출력은 사후 archive 증거로 각각 확인하며, 이전 기동 영상을 새 출력으로 수용하지 않는다.
실패 후 복제본 상태 진단은 해당 기동 종료 시점의 새 복제본을 쓰고 기존 복제본을 재사용하지 않는다.
안정화 개별 검사: 기존 경계/epoch 자체검사, 격리 두 기동의 실제 EventRecord·완전 파일2개·HTTP/해시·복구,
실패 시 복제본 시점/정리 확인. 30분·120분·UI는 이번 집중 보완에서는 실행하지 않는다.
같은 실제 분석 프레임에서 복수 event/job이 생기므로, 선택한 출력 2개만 완료된 시점에
즉시 서버를 내리지 않는다. 해당 dispatch 참조 전부의 서버 완료 추적상 terminal 상태와 저장소의 단일 링크
상태를 제품의 원본 대기 상한 60초 안에 확인하고 정상 종료한 뒤 아카이브를 검사한다. 미정착은 FAIL이며
원본 보호·복구·HTTP 합격 기준을 낮추지 않는다.

현재 코드에서 이전 O10/LP24 증거의 유효 범위를 먼저 대조한다. 추가 집중 회귀는
`verify_recording_retention_v2.sh`(pin·hold·참조·삭제),
`verify_v410_recording_corruption.sh`와 `verify_v410_recording_recovery.sh`
(손상·ID·복구·SQLite fallback), 현행 `--current-integration` 다섯 단계
(HTTP/API/Auth/lifecycle/default/실제 앱 출력2개·파일해시·재기동)이다.
작은 실제 앱과 누적 synthetic은 이미 O10/O11에서 실행했으나, 이것만으로
1,020개 원본의 **동시 실제 HTTP 부하** 또는 120분 자원 추세를 PASS로 승격하지 않는다.
안정화: 위 검증과 HTTP 4초·관측15초·독립복구15초 기존 기준 대조;
30분/120분: 이번 집중 회귀에서 미실행(최종 검증 별도); UI: O11 집중 표시 대조 외
전수 풀테스트 미실행. 실패 때 뒤 명령을 건너뛰고 동일 원인만 수정한다.

## LP26-O11 상태 용량 집계 대조 (3번)

실행 전 범위: 현재 보존 후보의 채널·등급·크기로 상태 API를 집계한다. 기존 v1/v2
보존 후보 접근자를 사용하고 공개 JSON 이름·UI 문자열·quota 정책은 바꾸지 않는다.
안정화: 실제 앱 격리 실행에서 확정된 녹화 파일 크기·삭제 원장 상태를 독립 예상값으로
합산하여 재기동 뒤 `/ops/api/recordings/status`와 대조한다. 삭제된 영상은 합계에서
빠져 역사적 총량보다 감소해야 한다. 30분/120분: 이번 집중검사에서는 미실행;
UI: 현재 `/ops/events`의 상태 문자열이 같은 API 값을 표시하는지 후속 실제 화면에서 대조한다.
API-focused 통과를 실제 UI 풀테스트 PASS로 사용하지 않는다.

실제 결과: 비승격 fixture30초 timeout(환경 실패)→승격 실행의9101 API 용량 assertion FAIL→
RetentionCandidate Channel/Class/Size 접근자 보완 뒤73/73·exit0. 실제파일/원장과 API 용량 일치,
삭제13개씩은 현재 사용량에서 제외됐다. IAB `/ops/events` AX와 동일 격리서버 API200의 채널별
상시/이벤트 값도 직접 대조했다. screenshot/trace 미보존으로 집중표시 확인에 한정하며 UI full424 PASS는 아니다.
[개별 실패/성공·cleanup](history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.

## LP26-O10 격리 누적 선행 진단 사전등록

LP26-O10-G01 관측 cadence 보완: 표본 `phaseAt` 기준5초 start-to-start 목표에서
처리시간을 차감한다. 안정화: 순수시간 helper RED→GREEN·15초 연속성/실패 summary 회귀;
30분/120분: 이번 미실행(기존 장시간 기준 불변); UI: 비대상(UI 없어야 정상).
G01 결과: 예상RED4→GREEN4, 관련 회귀107개 통과. 당시2049 복구 미해결 상태는 아래 stage2 최종 결과와 구분한다.

제품 기능 추가가 아닌 synthetic 관측이다. 기존 serializer로 ID/order/segment/binding/tombstone을 다시 결박한다.
정의·실제 결과는 [중앙 기록](history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP26-O10-A | 작은16·실패근접1020·record초과2049 원본의4N행 독립 oracle | 새 fixture unit/실제 strict Open | 미실행 | 미실행 | 비대상 |
| LP26-O10-B | 관측 전체 drain·native3초·교체 prefix 재검증 | 각 규모 단회 측정 | 미실행 | 미실행 | 비대상 |
| LP26-O10-C | checkpoint wait/hold·cache admission/reuse/full fallback·cold binding | 소유 코드복제본 숫자계측 | 미실행 | 미실행 | 비대상 |
| LP26-O10-D | 64MiB·8192 exact/plus1 | 메모리 내 입장경계 검사, 저장 성공과 분리 | 미실행 | 미실행 | 비대상 |
| LP26-O10-E | RSS·디스크·손상·정리 | 소유root448MiB·프로세스1GiB·출력4MiB 및 시간제한 | 미실행 | 미실행 | 비대상 |

선행진단 당시: small16와1020은 명시된 strict/count/cache/rotation oracle 통과,
2049는 initial8196행 관측 후 독립 recovery15초 FAIL이며 해당 실행의 뒤 단계는 미실행이다. 최초 실패는 보존한다.
[결과·실패 이력·정리](history/README.md#중앙-기록과-backlog-종료-본문)를 참조한다.

후속 stage2 최종 범위는 **bounded focused 통과**다. 동일원장 재사전검증 생략·SQLite batch·원장 view에
결박된 live binding 재사용 후2049 복구12.127초, 두 checkpoint7.837/8.427초, 실제 앱30초 준비 실행이 통과했다.
기존 LP24 recovery14/14·LP15 checkpoint46/46 회귀와 실패/cleanup은 [stage2 기록](history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.
누적1020 동시 HTTP부하·120분·전체통합은4번 잔여이며 위 수치로 PASS를 대신하지 않는다.

문서 마감 검증 사전정의: `./server.sh verify-docs-links`, `./server.sh verify-docs-ui-assets`,
`git diff --check`만 실행한다. 안정화: 문서 연결/자산/공백;30분/120분/UI: 미실행(문서검사로 대체 불가).

## LP26-O09 누적 규모 진단·조기 실패 사전등록

검증 전용이며 제품 기능 총계에 합산하지 않는다. UI는 비대상(UI 없어야 정상).

| ID | 확인 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP26-O09-A | 첫/중간 sample 15초 경계 즉시 실패 | 결정적 helper 단위검사 | 미승인·미실행 | 미승인·미실행 | 비대상 |
| LP26-O09-B | HTTP header/body 4초 원인과 안전 route class | HTTP helper 단위검사 | 미승인·미실행 | 미승인·미실행 | 비대상 |
| LP26-O09-C | 마지막 slow mutex/checkpoint/status 숫자 증거, 출력 상한 | C++ trace smoke 단위검사 | 미승인·미실행 | 미승인·미실행 | 비대상 |
| LP26-O09-D | 실패에도 resource 요약·단계 elapsed·정리 | verifier 연결 직접검토·관련 관측 회귀 | 미승인·미실행 | 미승인·미실행 | 비대상 |

Stage 1 개발/단기 확인 결과는 [중앙 실행 기록](history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.
실앱·장시간·UI 미실행과 기존120분 실패는 유지한다.

## S11-I30 이벤트 우선 재생 형식 보완 사전등록

기존 제품 기능 `V410-S06-I30`의 실제 브라우저 실패를 보완하는 검사이며 새 제품 ID를
가산하지 않는다. 원래 정의의 출처는 `68566d63:docs/release-test-records.md`의 S11-I30 실행 전 정의다.

| ID | 현재 회귀 기대값 |
| --- | --- |
| S11-I30-R01 | managed 신규 DerivedJob의 원본별 MP4·AU/디코딩·checksum·크기·FD 소유권. 비활성 V1 TS 다중 원본·복구 회귀와 구분 |
| S11-I30-R02 | intent/Ready/Complete·원자 확정·취소·부분 출력·재시작·삭제/pin/hold가 container에 일치하고 손상·경로 교차 거부 |
| S11-I30-R03 | event 우선 선택·video/mp4/Range·역할 scope 및 실제 브라우저 play/pause/seek·영상 크기/시간 진행. continuous 성공으로 대체 금지 |
| S11-I30-R04 | 원본/출력 프레임·PTS/DTS·구간 충족·B-frame/복수 원본·크기·잠금 비용. 근거 없는 complete 승격 금지 |

안정화: 현재 제품의 managed 출력별 MP4/프레임·시간·FD/원자 확정·복구·HTTP/권한과
비활성 V1 경로의 기존 TS 다중 원본·복구 계약 회귀.
30분: 기존 승인된 최종 30분 증거의 유지/부분 무효를 변경 diff로 판정.
120분: 이벤트 출력·media lifecycle 직접 변경으로 공통 및 녹화 전용 대상이며,
I30 실제 재생 통과·코드 고정 후 기존 승인 범위에서 실행. UI: `/ops/events` 이벤트
기본 선택의 실제 play/pause/seek·영상 크기/시간 진행을 원본 MP4와 별도 검증.
외부 서비스·실기기는 사용자 명시 제외이고 R01~R04 등록은 PASS가 아니다.

## LP28 검토 위치 처리 사전등록

[R4L01~23/M/A·P01/02 개별 정의](release-artifacts/v4.1.0/s11-preparation-mapping/lp28-locator-closure.md#실행-전-정의).
안정화: `node --test scripts/internal/verify_review4_locator_resolution.test.mjs` 및 migration/approval 자체검사.
30분·120분: 검증기 자체 비대상. UI: 비대상(UI 없어야 정상). 기존986개 제품 기능 총계에 합산하지 않는다.
외부 서비스·실기기는 이번 버전 사용자 명시 제외이며 PASS로 사용하지 않는다.

PREP-R05/WHEP-L01~04는 같은 LP28 문서의 독립 검토 보완 정의에 등록한다.
안정화=소스 결속 및 로컬 WHEP signaling/lifecycle,30분·120분=기존 MEDIA-003 영역에서 별도,
UI=검증기 자체 비대상(실제 browser/media 품질을 대체하지 않음). 신규 제품 기능 총계에는 합산하지 않는다.

## LP27 릴리즈 선행 작업 사전등록

[실행 전 정의](release-artifacts/v4.1.0/s11-preparation-mapping/lp27-release-preparation.md). 등록은 PASS가 아니다.

후속 진단 준비: CPD01~24(안전수집·기본검사불변·제공기단독·실제 응답 형식/잘림/관측 부재), HWD01~04(실행선택·진단/정리),
HW-A01~04(실제한정비교/영향마감)를 위 문서에 각각 사전등록했다.
CPD/HWD는 안정화 도구 자체검사이며30분/120분/UI 비대상이다.
HW-A는 안정화 실제미디어 검사이며30분/120분은 S11 media/lifecycle 매핑, 실제UI는별도다.
PREP-C01~08은 같은 실행 전 정의의 복합 요구 검사다. 안정화=preparation-contracts runner,
30분/120분=기존 S11 source/recording 영역에서 실제 실행, UI=백엔드 검사 자체 비대상(제품 UI는 별도)이다.
ENV12는 `bash scripts/internal/verify_gst_environment_actual.sh`가 실제 플랫폼94개+cleanup을 연결한다.
정의는 LP27 ENV12 절에 전수 등록했다. 안정화=실제 cold/warm·44inspect/44make·READY/decode,
30분/120분=실행 환경 선수조건(장시간 자체를 대체하지 않음), UI=환경 도구 비대상이다.

| ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP27-H01 | 진단 입력/제품 source 결박 | 동일 AU·SHA·factory/builder | 비대상: 단기 진단 | 비대상: 단기 진단 | 비대상: UI 없음 |
| LP27-H02 | HW decoder 실제 경계 | sink/src PTS/EOS/누락 계수 | 비대상: 단기 진단 | 실제 영향에 따라 S11 판정 | 비대상: UI 없음 |
| LP27-H03 | downstream 영향 | URI encoder/RTSP overlay 앞 PTS | 비대상: 단기 진단 | 실제 영향에 따라 S11 판정 | 실제 UI 대체 아님 |
| LP27-H04 | 관측 반례 oracle | 중간 누락/중복·EOS·관측 부재 | 비대상: 도구 | 비대상: 도구 | 비대상: UI 없음 |
| LP27-H05 | 진단 종료/격리 | 소유 root·thread·port/probe | 비대상: 도구 | 비대상: 도구 | 비대상: UI 없음 |
| LP27-H06 | 미재현/실패 판정 | 관측과 제품PASS 구분 | 비대상: 도구 | 비대상: 도구 | 비대상: UI 없음 |
| LP27-D01 | 내부 로그 안전 분류 | drain/frame/clamp 숫자·미등록/악성 반례 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: UI 없음 |
| LP27-D02 | 진단 관측 수명/상한 | overflow·미확인·NULL/handler 정리 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: UI 없음 |
| LP27-D03 | 일반 입력 burst | normal20 동일 AU·EOS/PTS/내부 순서 | 비대상: 단기 진단 | S11 영향 판정 별도 | 비대상: UI 없음 |
| LP27-D04 | 일반 입력 paced | normal20 DTS 간격·EOS/PTS/내부 순서 | 비대상: 단기 진단 | S11 영향 판정 별도 | 비대상: UI 없음 |
| LP27-D05 | B-frame burst | bframe30 PTS 누락/중복과 clamp 대응 | 비대상: 단기 진단 | S11 영향 판정 별도 | 비대상: UI 없음 |
| LP27-D06 | B-frame paced | bframe30 DTS 간격·EOS 전후 구분 | 비대상: 단기 진단 | S11 영향 판정 별도 | 비대상: UI 없음 |
| LP27-M01 | 한정 디코더 후보 제외 | HW-MP01~15·MH01~12, exact platform/plugin/version/codec | S11 media cut | S11 source lifecycle | 비대상: 내부 선택 |
| LP27-M02 | 일반 입력 보존 | HW-MI01/02 PTS·선택·EOS 별도 | S11 media cut | S11 source lifecycle | 실제 UI는 별도 |
| LP27-M03 | B-frame 시간 보존 | HW-MI03/04 PTS·선택·EOS 별도 | S11 media cut | S11 source lifecycle | 실제 UI는 별도 |
| LP27-M04 | 빌드 경계 | 전체 build·GST OFF 컴파일 | 비대상: 빌드 | 비대상: 빌드 | 비대상: UI 없음 |
| LP27-R01 | 유한 EOS 반복 반례 | HW-RP01~16 N/B 전체 대응·선택64 | S11 media cut | S11 source lifecycle | 실제 UI 별도 |
| LP27-R02 | 타 코덱 지원 | HW-CC01~03 입력3종/출력 H264·H265 | S11 media cut | S11 source lifecycle | 실제 UI 별도 |
| LP27-R03 | URI 자동 선택 | HW-UC01~03 실제 uridecodebin | S11 source lifecycle | S11 source lifecycle | 실제 UI 별도 |
| LP27-R04 | 선택 정책 자원 영향 | HW-RS01~05 동일 입력 단기 비교 | S11 자원 | S11 자원·유지 | 비대상: 내부 비용 |
| LP27-R05 | 영향 검사 판정 반례 | HW-RF01~12·DC01~08·IO03, RTP 계수·fallback 관측 | 비대상: 검사 자체 | 비대상: 검사 자체 | 비대상: UI 없음 |
| LP27-R06 | 기존 미디어 관련 회귀 | HW-MEDIA01~03 codec67·ICE8·격리/정리 | S11 media cut | S11 source lifecycle | 이번 브라우저 제외, 릴리즈 별도 |

## 초기 녹화 요구의 고정 식별 등록

LP27부터 아래 41개 qualified requirement ID를 고정한다. 기존 기능의 세부 요구 식별이며
986개 legacy 기능 총계에 새 제품 기능으로 합산하지 않는다. 원문·정확 assertion/명령은
[현행 실행 연결 2절](release-artifacts/v4.1.0/s11-preparation-mapping/lp26-current-execution-map.md)이 유일한 매핑 본문이다.
등록은 과거 실행 증거 소급 복원이나 전체 PASS가 아니다. 최초 실패/legacy 한계는 보존한다.

| 요구 ID | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- |
| S01/opaque | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S01/time | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S01/additive | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S01/lifecycle | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S01/golden | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S01/tombstone | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S02/disabled | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S02/policy | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S02/H264 | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S02/VP8 | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S02/GOP | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S02/split | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S02/rollback | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S02/queue | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S02/partial | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S03/idempotency | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S03/tail | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S03/corruption | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S03/sqlite | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S03/FK | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S03/orphan | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S03/rebuild | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/oldest | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/class | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/protection | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/unlink | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/journal | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/free | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/blocked | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/resume | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/tombstone | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/expected | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/inflight | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/retry | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/path | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/invalid | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/dirfd | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/isolation | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/partial-reserve | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/event-admission | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |
| S04/projection | 현행 실행 연결 2절의 exact runner·oracle | S11 공통 녹화/수명 관측 | 공통 및 녹화 전용 유지·보존/복구 | 내부 계약 비대상; 표출은 S06/3D exact UI 별도 |

## LP26 현행 검증 준비 사전등록

개별 정의: [LP26 준비 기록](release-artifacts/v4.1.0/s11-preparation-mapping/lp26-verifier-preparation.md).
등록은 PASS가 아니며 도구 준비와 실제 영역 실행을 분리한다.

| ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP26-O01 | 현행 원장 compact 관측 | native parser/반례 | 비대상: 도구 자체검사 | 현행 관측 준비, 실행 별도 | 비대상: UI 없음 |
| LP26-O02 | bounded 읽기/교체 | 경로·부분행·prefix/손상 | 비대상: 도구 자체검사 | 현행 관측 준비, 실행 별도 | 비대상: UI 없음 |
| LP26-O03 | 영속 순서 진행 | ID/epoch/UTC 역행·unknown/삭제 | 비대상: 도구 자체검사 | 현행 관측 준비, 실행 별도 | 비대상: UI 없음 |
| LP26-O04 | 시간/자원 관측 | duration/stall/PID/표본 반례 | 비대상: 도구 자체검사 | 현행 관측 준비, 실행 별도 | 비대상: UI 없음 |
| LP26-O05 | 장시간 실행 연결 | 동일 status 응답 bytes/hash·필드 존재/형/조건을 assertion 전에 보존; 누락/중복/false/blocked·잘못된JSON·동시수집실패 반례. 진단45분은 원인 확인 전용, 단기/120분 구분·정리 | 비대상: 도구 자체검사 | 실제 실행 별도 | 비대상: UI 없음 | R95 검사 격리: `verify_recording_writer_isolation.py`가 실제 바이너리를 호출하며 `recording_native_isolation.py`와 `recording_writer_test_isolation.h`가 초기화 전 canonical 소유 경로·필수 변수·symlink/외부/직접 실행을 검사하고 가짜 HOME/CWD sentinel 불변 및 독립 root 정상 실행을 확인. R95-B01 `recording_derived_jobs_smoke.cpp`: 실제 job 보호를 typed Protected로 확인하고 terminal/마지막 reader 해제 뒤 Accepted·명시 Finish 확인. R94 직접 반례: 계획 뒤 실제 hold 획득 시 해당 파일·hold는 보존하고 다른 삭제의 실제 회수 뒤 quota/free/예약을 판정; 공간 부족·원본/authority/I/O 오류·일반 Apply 보호 거부는 유지.
| LP26-O06 | 녹화 장시간 저장량 원인 구분 | R96: 실제 workspaceBounds의 최초 피연산자·측정 시각·strict 경계/overflow·익명 합산·copy·PID/누락·동시 증거 쓰기 실패를 preallocated 부모 슬롯과 최종 요약에 보존. 일반/익명/예약 비원자 표본은 구분하며 기존 상한 유지.  격리 root의 제품·입력·도구 비용 분리, 상한 직전/실패 측정, SQLite 페이지 관측, symlink·hardlink 거부와 비민감 출력 자체검사 | 비대상: 도구 자체검사 | 동일 120분의 측정 근거로 사용, 실행 별도 | 비대상: UI 없음 |
| LP26-R01 | 삭제된 bound 원본의 SQLite 중복 투영 회수 | 삭제 완료와 같은 SQL 전이에서 SQLite binding 행을 제거하고, JSONL·내부 상세 증거와 ID·재시도·복구 의미를 유지. SQLite/JSONL 재기동 및 checkpoint 반례 | 관련 저장 회귀·build | 기존 30분 영향 판정 필요 | 녹화 120분 재실행 대상 | 비대상: 내부 저장 |
| LP26-R02 | 큰 녹화 원장 행의 가역 물리 압축 | append-only 세대 writer가 지원 bound/delete 논리 행을 먼저 검증하고 이득이 있을 때 기존 zlib wrapper로 저장. 논리 ID·순서·원본 증거·수용 상한과 plain 원장 호환, 정규 active/cold 복구·손상 거부 유지 | append·active/cold·checkpoint·consumer·손상·crypto-off 회귀·build | 저장 경로 변경분의 30분 영향 재판정 | 녹화 120분 전체 재실행 대상 | 비대상: 내부 저장 |
| LP26-R03 | 삭제 영수증의 중복 투영 회수·가역 압축 | 원장 논리 tombstone을 유지하고 checkpoint 물리 행만 압축. SQLite에는 ID·사유·시각의 최소 영수증만 저장하며 재구축·중복/손상 거부 유지 | 삭제 전후 SQLite/원장 바이트·논리 동일성·재기동·손상·checkpoint 및 기존 보존 회귀 | 기존 30분 영향 판정 필요 | 녹화 120분 재실행 대상 | 비대상: 내부 저장 |
| LP26-O07 | 입력 fixture 생성 실패 진단 | 생성기 exit·signal·timeout·출력 상한·오류 종류를 비민감하게 구분하는 자체검사. mixed `--prepare`는 호출 전 intent 저장·재조회 실패 시 미실행, 반환 PID(시작 identity 아님)·시간·출력 파일 lstat·정제 stdout/stderr의 UTF-8 재인코딩 bytes/SHA를 private artifact에 보존한다. 정상/timeout/SIGTERM/비정상 exit/spawn 오류/빈 출력/PID 미확보/출력 초과·불완전/UTF-8 정제/파일 부재·종류·lstat 오류/전후 저장 실패·재조회·SHA 불일치를 mock으로 검증한다. 최초 fixture 실패와 evidence 실패를 분리하며 후속 제품 실행 차단·기존 cleanup을 유지한다. 0600·배타 생성·fsync·파일/workspace cap, 기존 argv/pipeline/30000ms/65536B, 공개 rawBodyPublished=false, Identity 및 prepare 외 gate 불변을 확인한다. 실제 GStreamer·제품 실행은 별도 승인 대상이다. | 비대상: 검증 준비 | 실제 실행 전 입력 선수조건, mock PASS는 timeout 원인 해결 또는 장시간 PASS가 아님 | 비대상: UI 없음 |
| LP26-O08 | 누적 원장 native 관측 실패 구분 | 동일 입력 규모에서 종료·시간초과·출력 상한·손상 행을 분리하고 물리 압축 행의 논리 복원을 자체검사. 원문·경로 비노출 | 비대상: 검증기 자체검사 | 실제 120분 재개 전 진단 경계 | 비대상: UI 없음 |
| LP26-U01 | UI seed 소유/옵션 | 준비 자체검사 | 비대상: seed | 비대상: seed | 실제 실행 별도 |
| LP26-U02 | UI 시각 근거 | 문자열/null/불연속 | 비대상: seed | 비대상: seed | 실제 실행 별도 |
| LP26-U03 | 파생 다중출력 | complete/partial/hash | 비대상: seed | 비대상: seed | 실제 실행 별도 |
| LP26-U04 | 페이지/우선순위 | 100초과/겹침 | 비대상: seed | 비대상: seed | 실제 실행 별도 |
| LP26-U05 | 오류 상태 | 손상/삭제/미생성 | 비대상: seed | 비대상: seed | 실제 실행 별도 |
| LP26-U06 | seed 복구 | 재개방/원장 불변 | 비대상: seed | 비대상: seed | 실제 실행 별도 |
| LP26-U07 | 인증 준비 | UA01~08 | 비대상: seed | 비대상: seed | 실제 실행 별도 |
| LP26-U08 | seek 준비 | SF01~06/실제 MP4 | 비대상: seed | 비대상: seed | 실제 실행 별도 |
| LP26-M01 | 기능 실행 연결 | 매핑·명령·oracle 대조 | S11 확정 후 | S11 확정 후 | S11 확정 후 |

## LP25 시간 표시 단위·완료 관측 순차 마감

LP25-C10: 현행 통합 HTTP producer 총계(auth40/lifecycle10) 수용·구형/부정확 총계 거부.
안정화는 Node focused/통합이며, 30분·120분·UI는 비대상(단기 검증 도구, UI 없음).

중앙 테스트 기록의 LP25가 실행 정의다. 등록만으로 PASS가 아니다. 저장 시간·완전성 판정을 바꾸지 않는다.

| ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP25-T01 | 기본 mapping 응답 호환 | 기존 ID/total/JSON/페이지 유지 | S11 최종cut | S11 최종cut | 비대상: API 선택 계약 |
| LP25-T02 | opt-in 파일별 미배치 표시 | 그룹 ID/페이지/UTC null | S11 최종cut | S11 최종cut | 비대상: 이번 UI 변경 없음 |
| LP25-T03 | 구성원 시간 근거 보존 | ID/PTS/품질/불연속·실제 누락 보존 | S11 최종cut | S11 최종cut | 비대상: API 선택 계약 |
| LP25-T04 | 파일·작업·상태 경계 | known/unknown·다른 파일/placeholder 분리 | S11 최종cut | S11 최종cut | 비대상: API 선택 계약 |
| LP25-T05 | 이벤트·재생 불변 | complete/partial·동일 실제 파일·unknown 미숨김 | S11 최종cut | S11 최종cut | S11 실제 UI는 별도 미실행 |
| LP25-T06 | query·권한 | 잘못된 단위400/권한403 우선 | S11 최종cut | S11 최종cut | 비대상: HTTP |
| LP25-T07 | 손상·삭제·복구 | 재생 거부/삭제 상태·재개방 동일 | S11 최종cut | S11 최종cut | 비대상: 내부/HTTP |
| LP25-T08 | 자원·페이지 상한 | 기존4096 known/64MiB·4352 unknown 구성원/파일 페이지 | S11 최종cut | S11 최종cut | 비대상: 내부/HTTP |
| LP25-O01 | 페이지별 완료 관측 | total 변경과 별도로 동일 job 완료 보존 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: 내부 도구 |
| LP25-O02 | 혼합 상태·계보 | ready/complete 혼합·다른 참조/작업/실패 거부 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: 내부 도구 |
| LP25-O03 | 시간제한·HTTP 오류 | 완료30초/HTTP4초 유지·후속 오류 보존 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: 내부 도구 |
| LP25-O04 | 전체 페이지 독립 판정 | total 변화 실패/누락/중복·완전2출력 조건 유지 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: 내부 도구 |


## LP24 복구 호출 내 중복 처리 사전등록

중앙 LP24-R의 exact 제목/반례가 실행 정의다. 등록은 PASS가 아니다.

| ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP24-R01 | 최초 strict 검증 | parse/손상 거부 | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R02 | 적용 재사용 | parse 감소·전이 유지 | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R03 | SQLite 재투영 재사용 | exact 내용·canonical | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R04 | 저장 동등성 | SQLite/JSONL/파일 bytes | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R05 | 새 Open | fresh strict 검증 | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R06 | envelope 결박 | 모든 필드별 변조 거부 | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R07 | ordinal/중복 | 충돌·물리 순서 | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R08 | 과거 상태 보존 | Ready/Complete 치환 거부 | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R09 | 상태·보호 | 예약/source/삭제/hold | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R10 | 원장 변경 | 무효화·strict 손상 거부 | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R11 | pending | strict 복구 유지 | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R12 | 상한/할당 | bounded admission·strict fallback | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R13 | 호출 수명 | 성공/실패/예외 해제 | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R14 | noncanonical | 기존 SQL bytes | S11 최종cut | S11 최종cut | 비대상: 내부 저장 |
| LP24-R15 | 실제 크기 | 6source/4job 출력 증거 | 비대상: 단기 fixture | 비대상: 단기 fixture | 비대상: 내부 검사 |
| LP24-R16 | 15초 cold 진단 | 실제 비용·RSS·정리 | 비대상: 단기 비용 | 비대상: 단기 비용 | 비대상: 내부 검사 |
| LP24-RH01 | RED/GREEN·현실규모 판정 도구 | exact 제목/합계/counter·거짓 PASS/RED·비교 timeout 구분 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: 내부 검사 |
| LP24-RH02 | 준비 전용 실행계획 | legacy/native 준비와 복구 phase 분리 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: 내부 검사 |
| LP24-RH03 | 안전진단 필드·비밀 거부 | 상태/고정 오류·unknown/null·누락/중복/임의원문 거부 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: 내부 검사 |
| LP24-RH04 | native 준비 경로·증거 결박 | 실제 worker와 profile/원본2/파일증거2/출력계획2 대조 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: 내부 검사 |
| LP24-RH05 | 실패/진단 누락 판정 | 실제 실패와 진단 관측 분리·timeout/누락 거부 | 비대상: 단기 도구 | 비대상: 단기 도구 | 비대상: 내부 검사 |
| LP24-R15-L | legacy 준비 진단 | 동일 입력 첫 작업·안전한 실패코드 확보 | 비대상: 단기 fixture | 비대상: 단기 fixture | 비대상: 내부 검사 |
| LP24-R15-N | native 준비 | 6원본/4작업/8출력·24전이·파일 hash | 비대상: 단기 fixture | 비대상: 단기 fixture | 비대상: 내부 검사 |

## LP23 사후 진단·원인 분석 사전등록

| ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP23-D01 | 복구 단계 계측 | 순서/단조 시각/누락/cap/timeout 자체검사 | 비대상: 단기 진단 도구 | 비대상: 단기 진단 도구 | 비대상: 내부 도구 |
| LP23-D02 | 비민감·격리 | 고정 enum/소유 복제본/경로·링크 거부 | 비대상: 단기 진단 도구 | 비대상: 단기 진단 도구 | 비대상: 내부 도구 |
| LP23-D03 | 15초 병목 구분 | 같은 자료의 journal/preflight/SQLite/query 계측 | 비대상: 원인 구분 | 비대상: 원인 구분 | 비대상: 내부 도구 |
| LP23-D04 | 엄격 상태 진단 | JSONL 비교·원래 실패 보존·모드 구분 | 비대상: 원인 구분 | 비대상: 원인 구분 | 비대상: 내부 도구 |
| LP23-D05 | 불변·정리 | 원본/source/build hash·자식 종료·temp 정리 | 비대상: 단기 진단 도구 | 비대상: 단기 진단 도구 | 비대상: 내부 도구 |

중앙 LP23 정의가 실행 범위다. 실제 앱·재기동·UI·릴리즈 PASS를 부여하는 도구가 아니다.

| ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP23-U01 | 동일 cadence | 기존 writer 직접 검사 | 비대상: 진단 | 비대상: 진단 | 비대상: 내부 도구 |
| LP23-U02 | 시계 안정/관측 지터 | unknown 쌍 원인 분리 | 비대상: 진단 | 비대상: 진단 | 비대상: 내부 도구 |
| LP23-U03 | UTC jump | 앞/뒤 이동과 media divergence 구분 | 비대상: 진단 | 비대상: 진단 | 비대상: 내부 도구 |
| LP23-U04 | PTS 중복/역행 | unknown 안전장치 | 비대상: 진단 | 비대상: 진단 | 비대상: 내부 도구 |
| LP23-U05 | clock 부재/손상 | 추정 생성 금지 | 비대상: 진단 | 비대상: 진단 | 비대상: 내부 도구 |
| LP23-U06 | 오차 경계 | 2ms 및1ns 초과 | 비대상: 진단 | 비대상: 진단 | 비대상: 내부 도구 |
| LP23-U07 | 세그먼트 재시작 | mapping/anchor 분리 | 비대상: 진단 | 비대상: 진단 | 비대상: 내부 도구 |
| LP23-U08 | mapping/끝 상한 | unknown tail 유지 | 비대상: 진단 | 비대상: 진단 | 비대상: 내부 도구 |
| LP23-U09 | 실입력 관측 | 250프레임 delta·writer 판정·정리 | 비대상: 진단 | 비대상: 진단 | 비대상: 내부 도구 |

## LP22 완료 관측 진단 사전등록

LP22-R 요청 내 검증 내용 재사용(제품 수정 전 정의): 공개DTO/저장/파일검사/hold 계약 불변.

| ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP22-R01 | 실제2출력 fixture | 기존 PrepareMedia 직접 생성/선수 확인 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부소유 |
| LP22-R02 | 결과 동등 | strict/context 전수DTO·파일 hash | S11최종cut판정 | S11최종cut판정 | 비대상: 내부소유 |
| LP22-R03 | 중복검증 제거 | 동일job2출력 Parse횟수5→1 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부소유 |
| LP22-R04 | 다음요청 재획득 | 이전 후보도 현재 원장 envelope·출처·상태 검사 뒤에만 재사용; 동일 후보 본문 재파싱은 생략 가능 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부소유 |
| LP22-R05 | 정리·보호 | 성공/실패/예외 hold0, 요청-local 해제 및 별도 완료 후보 8건·8MiB 상한 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부소유 |
| LP22-RH01 | focused 판정 결박 | RED/GREEN제목·summary·Parse실제횟수 | 비대상: 단기도구 | 비대상: 단기도구 | 비대상: 단기도구 |
| LP22-RH02 | focused 거짓PASS거부 | summary누락·다른실패·중단/신호/정리불명 | 비대상: 단기도구 | 비대상: 단기도구 | 비대상: 단기도구 |
| LP22-R06 | 재사용기원·원문 | saved변경/current교체/동일resident무효기원 각각 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부소유 |
| LP22-R07 | 현재상태·소유 | state/thin/source/path/중복owner/deleted 각각 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부소유 |
| LP22-R08 | 최적화예산·할당 | byte/job상한/할당예외 각각strict복귀 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부소유 |
| LP22-R09 | 손상·정리 | 실파일/매체예외/원장동일size/권위분리 각각 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부소유 |

| 기능 ID | 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP22-T01 | 진단opt-in/비민감 | off/invalid/고정필드/hash/카나리 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부진단 |
| LP22-T02 | 상태·시간 | 4참조분리·실제내구전이·late완료 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부진단 |
| LP22-T03 | 유한증거 | count/byte/부분행/시각cap·loss·부분보존 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부진단 |
| LP22-T04 | projection 비용 | request별media/overlap/page·반환불변 | S11최종cut판정 | S11최종cut판정 | 비대상: 내부진단 |
| LP22-O01 | 페이지관측 | callback동등·offset/상태/주기 | S11최종cut판정 | S11최종cut판정 | 비대상: 검증기 |
| LP22-O02 | 총계변경 | 재시작사유·기존거부 | S11최종cut판정 | S11최종cut판정 | 비대상: 검증기 |
| LP22-O03 | 상태혼합 | 동일total의ready/complete·거짓완료거부 | S11최종cut판정 | S11최종cut판정 | 비대상: 검증기 |
| LP22-O04 | 시각·timeout | fake clock·시계축분리·late완료 | S11최종cut판정 | S11최종cut판정 | 비대상: 검증기 |
| LP22-O05 | 일반실패선택 | 대상참조·pending/누락분리 | S11최종cut판정 | S11최종cut판정 | 비대상: 검증기 |
| LP22-O06 | 사후진단·정리 | 실패보존·complete상세·정리오류노출 | S11최종cut판정 | S11최종cut판정 | 비대상: 검증기 |

세부 실행전정의/결과는 중앙 LP22에 기록한다. 기존공개schema·HTTP/페이지·녹화정책을 바꾸는 기능이 아니다.

## LP21 누적·동시 비용 확인 사전등록

| 기능 ID | 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP21-Q01 | 대기보호 조회 비용 | 전체16/32·관련2개 정상fixture, quiet/동시쓰기·전체 반환canonical·thread별 잠금/비용 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 검증 |
| LP21-Q02 | 동시 쓰기·복귀 관측 | 유한 public Apply·조회수/변경수/복귀수·최장 잠금·인위대기 분리·관측 누락 거부 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 검증 |
| LP21-Q03 | 조회 보호·수명 | 보호2개 삭제거부·해제·raw 불변·반환독립·상세비상주, 기존8cap 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 검증 |
| LP21-Q04 | 계측 정확성 | thread별 metric 활성/수집·합계/최장 구분·출력/요약 누락 거부, 기존순차출력 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 검사 도구 |

기존 LP20-C04의sources/2-job, P0-HTTP02와S11-CI07~11을 재사용한다. 중앙 LP21 실행 전 정의·결과가 source-of-truth다.
이 등록은 실행PASS가 아니며 전체16/32 일반조회와 관련2개 보호조회 결과를 서로 대체하지 않는다.

## LP20 저장·조회 비용과 종료 판정 사전등록

| 기능 ID | 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP20-C01 | 적격 자동 checkpoint | 과거 Parse/Serialize 생략·raw 검증·bytes/투영 동등 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP20-C02 | 원문·권한 거부 | 같은 크기 변조/잘림/교체/오래된 owner·참조 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP20-C03 | 엄격 fallback | noncanonical/빈줄/중복/receipt/pending/미적용/crypto-off/큰 행 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP20-C04 | 공동 비용·수명 | 작은/2-job/16·32·삭제/재open, 비상주·RSS·잠금·raw 읽기 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP20-Q01 | 전체 관련 조회 | 모든 binding·canonical 반환 및 중복 검증 비용 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP20-Q02 | 조회 보호 | 변조/삭제/lease·출력 초기화·독립 값·무관 후보 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP20-X01 | actual-app 종료 | 실제 정상 producer2개·2포트씩·강제없음 수용 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 검증기 |
| LP20-X02 | 잘못된 종료 거부 | legacy-only·누락·비정상/강제/포트/archive 실패 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 검증기 |

실행 전 정의·세부 명령·실제 결과는 중앙 `release-test-records.md` LP20을 따른다. 등록은 PASS가 아니다.

## LP18 typed 상세 자동 수명 사전등록

| 기능 ID | 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP18-R01 | 비활성 상세 자동 해제 | binding·terminal live/shadow·journal의 실제 weak 만료, 내구 내용 보존 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-R02 | 활성·독자 소유 보호 | active job/예약·원본 보호, 전이 전 반환 owned 값 수명 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-R03 | 조회·저장 불변 | 전체 canonical/원장 bytes·public 값 독립·읽기 후 bytes 동일 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-R04 | cold typed 재획득·독자 | strict canonical·일시 소유·기존 reader의 손상 우회 금지·전체 snapshot 독립 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-R05 | 선택·보호 색인 | 무관 binding/job 상세 읽기 없음·active 예약/보호 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-R06 | 재open·삭제 이력 | SQLite/fallback strict 복구 후 inactive 해제·active 보호·삭제 binding 증거 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-R07 | cold 실패 전달 | detach/변조/획득 예외 out 초기화·불확실·public CP false; 일반 projection 예외는 기존 unwind/재시도 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-R08 | 해제·CP 비용 | 세대별 suffix 방문·교체 cursor reset·cold CP 읽기 관측과 의미 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-R09 | resident fallback | raw/기존 대형 append/crypto-off resident 유지·기존 상한 불변 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-R10 | 비상주 계측 자체검사 | 논리 samples 유지·cold/active resident 수·외부 reader 소유 제외 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 계측 |
| LP18-R11 | 조회 상한·저장 불확실 분리 | 실제 Collector 상한 실패 후 authority/정상 append 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |

초기8+추가22+계측3+상한1=기본34개와 crypto-off1개, cache suite의 일반/불확실 projection 예외2개의 exact 정의는 중앙 LP18 기록을 따른다. 등록은 PASS가 아니다.

## LP18 accepted·prefix 비상주 소비 사전등록

| 기능 ID | 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP18-L26 | sealed view와 입력 결박 | 같은 Read/Append·물리 중복 순서·6필드 반례·raw fallback·receipt retry | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L27 | accepted/prefix 소유 수명 | live/shadow/prefix strong 해제·transient cold 획득·전체값/바이트 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L28 | 참조 소비 권한 | shadow 현재 attachment·foreign/detach/동일 주소 재attach 거부 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L29 | 수용·복구 의미 | canonical 충돌·ordinal/full canonical SQLite gate·SQLite/fallback 재open | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L30 | 재사용·실패 경계 | cache mismatch 전체 replay·실제 손상 failclosed·예외 출력 clear·cold prefix N회 read | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L31 | 논리량과 실제 strong 소유 계측 | weak 논리량/strong0·fallback1·동일 fallback2참조/1실체 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 검증 계측 |

중앙 LP18 기록의 exact30개와 기존 관련 회귀를 적용한다. typed binding/job·자동 해제는 후속 단위다.

## LP18 논리 기록 참조 기반 사전등록

| 기능 ID | 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP18-L21 | 논리 참조·비상주 획득 | 물리 중복 행 구분·전체값/독립 Replay·owned 수명·대형/crypto-off fallback | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 CLI |
| LP18-L22 | append/예약 불변성 | 기존 참조 유지·재시도 행수/바이트/예약번호 불변 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 CLI |
| LP18-L23 | checkpoint 참조 게시 | no-write/recover-only 유지·전체필드 동일행만 유지·receipt 새참조·이전독자 생존 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 CLI |
| LP18-L24 | 참조 권한·변조 거부 | null/foreign/oldlineage/fork 거부·raw변조/절단/inode교체 failclosed | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 CLI |
| LP18-L25 | 할당 실패 원자성 | append/예약 durable뒤 poison·재open/재시도·checkpoint 교체전 실패 원본보존·Acquire out초기화 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 CLI |

원출력별26개 정의/결과는 중앙 LP18 기록을 따른다. 자동 RAM 수명 완료가 아니다.

## LP18 저장 기준 디코더 검증 보완

| 기능 ID | 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP18-WR-OR01 | 전체 PTS 기준 | 실제 WR05 공통 판정 helper의 정상·동일 개수/첫PTS이지만 중간 중복/누락 반례 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |
| LP18-WR-OR02 | 입력 기반 예상값 | 입력 observation PTS의 presentation 정렬·정상 duplicate PTS 보존. catalog 결과를 기대값으로 사용하지 않음 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |
| LP18-WR-OR03 | 엄격한 기준 디코딩 | 명시 avdec_h264(output-corrupt=false)/vp8dec 실제 factory 확인·시작/bus/손상/시간값/EOS/상한 실패 거부 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |
| LP18-WR-OR04 | 실제 실패 경로 | writer 정상 파일 복제본 truncate 거부·원본 hash 불변, 미가용 decoder의 실제 pipeline 생성 실패·자동 fallback 없음 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |

자동선택 HW WD01~08의 FAIL/미확인은 유지한다. 현재 등록은 실행 전 정의이며 PASS가 아니다.

## LP18 writer 경계 진단 사전등록

| 기능 ID | 항목 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP18-WD01 | 동일 입력·파일 근거 | WR01/WR05 packet 시간/크기/hash, catalog·파일 전후 hash 일치 관측 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |
| LP18-WD02 | 실제 디코딩 경계 | 자동 선택 demux/parser/decoder의 buffer·SEGMENT·EOS, 제한128행·누락 명시 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |
| LP18-WD03 | 디코딩 종료 분류 | PLAYING 반환·appsink 수치·bus 안전 오류·고정 종료 이유, 기존 oracle/시간제한 불변 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |
| LP18-WD04 | 진단 출처·정리 | source/환경/실행 시각·44개 결과·소유 root 삭제 확인 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |
| LP18-WD05 | 동일 파일 반복 대조 | 한번 생성4파일 최대16round·최초실패중단·각 count/EOS/WR05 PTS/SHA | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |
| LP18-WD06 | decoder 실패 경계 | 같은실패파일 software1회대조·기존FAIL 유지·미가용미실행 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |
| LP18-WD07 | 미재현 종료 | 미재현exit3·원인해소PASS금지·기록/정리·다음단계보류 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |
| LP18-WD08 | WR05 독립 경계 | WD05가WR01에서중단된 뒤 WR05파일만같은16회상한·최초실패시SW1회대조. WR01원인으로소급확정금지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 격리 CLI |

관측 정의이며 실행/PASS가 아니다. 중앙 기록의 2026-09-20 LP18 잔여1~3을 따른다.

## LP18 불변 소유 첫 구현 사전등록

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP18-O01 | envelope 공유/외부 값 분리 | 호출-local 원본/후보 공유·prefix sealed lineage/전체값과 Replay 변경의 내부 불변 확인 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O02 | receipt 치환 | 기존 envelope 불변, 변경 기록만 신규 소유, 영속 바이트·projection 동등성 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O03 | 후보/원장 경쟁 | 후보 이후 append/예약/owner 변경 시 오래된 후보 게시 거부 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O04 | 캐시 내용/순서 변조 | 전체 필드·payload/ID 충돌·순서·축소·null handle 반례, 기존 전체 검증 경계 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O05 | 공유 보관 입장 | 64MiB/8192 논리 상한 유지, 외부 반환값 계약·fallback | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O06 | 복구와 영향 | 중단/pending/SQLite·JSONL·2-job·손상/전이 거부 및 build | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O07 | accepted 원장 출처 공유 | 정상 append·live·shadow의 sealed lineage와 canonical, public Replay 독립 값·cold 비상주 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O08 | accepted 복구와 투영 | 동일 managed snapshot의 preflight/live 소유, SQLite·JSONL 재open 및 최초 수용 ordinal gate | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O09 | accepted 결박·실패 | 모든 envelope 필드 불일치 거부, 실패 apply 미등록, canonical 중복/충돌 거부·prepared 의미 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O10 | typed binding 공유 | checkpoint 새 적용 ID의 warm reader 공유, no-op reader 유지·삭제 이력 canonical·전체 map 재비교 금지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O11 | binding 반환·바이트 | public Find/Snapshot 값 독립성·canonical/원장 bytes 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O12 | binding 거부·수명 | 같은 ID 변경/identity 불일치 거부, 삭제 뒤 내부 증거 유지, null·부적합 재사용 엄격 fallback | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-O13 | binding 복구 | SQLite/JSONL 재open·독립 full replay 의미 동등성, shadow owner 수명 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-J01 | 현재 job 불변 소유 | live/checkpoint의 명시 warm reader 공유·cold strict 재획득, 과거 상태를 현재값으로 대체 금지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-J02 | Prepared 게시·수명 | prior/검증후 record/applied 소유를 구분, 같은 호출 한 번 게시와 SQL projection 수명 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-J03 | job 반환·전이 안전 | public snapshot 값 독립, foreign owner/stale prior/reuse·불법 전이 거부, 보호/재생/timeline 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-J04 | job 복구·바이트 | SQLite/JSONL full replay·Ready/Complete·실파일·예약/hold·전이 canonical 동등성 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-V01 | 호출-local 내용 증명 | strict Prepared→append/apply→자동 checkpoint의 같은 immutable 내용 Parse 재사용. 전수 이력 증명 저장 금지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-V02 | 내용 증명 부적격 fallback | 다른 owner/journal·stale current·다른 envelope/전체 필드·null은 기존 strict 입력 검증으로 복귀 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-V03 | shadow 상태 독립 검증 | 잘못된 prior/예약/source 삭제·보호 조건은 유효 내용 증명과 무관하게 거부 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-V04 | 증명 수명·복구 | owner 밖/cache 보관 없음, manual/recovery/새 입력 strict와 공개 값·저장 bytes 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-E01 | envelope 전체 비교 | count/순서/null/전체필드/제어문자/int64/공백·동일 부적격 입력의 비교 의미 유지. 비교는 strict semantic 검증 아님 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-E02 | 비교 중복 문자열 제거 | 두 SameSequence overload가 전체값을 비교하고 envelope 직렬화0 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-E03 | checkpoint 후보 게시 | stale/변조 후보 거부·receipt 원본/실제 저장 bytes·projection·pending/복구 의미 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-E04 | checkpoint byte 생성 재사용 | 현재 expected/candidate 전체값 대조 뒤 JournalBytes1회. strict/FS/소유/상한 불변 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-I01 | 작업 단위 내부 검증 | 실제 작업의 각 상태 canonical/출력·hash와 공개 호출 최초 strict 검증 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-I02 | Intent 분석 결과 재사용 | 공개 Serialize/Parse·BuildReady 호출 안의 Validate/Restore/Json 각1회, 단일입력 context는 외부/영속 재사용 금지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-I03 | 새 입력·부적격 증거 | 동일주소 변경 후 새 호출 strict·manifest/receipt/AU/coverage 거부·실패 output 초기화/기존cap·오류 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-T01 | 전이 입력 엄격성 | 실제2출력5회 update의 public Parse 각1회·완전 출력/hash/보호 해제 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-T02 | 동등 불가능 기록 비교 | state/files 개수로 canonical 불일치가 확정되면 Record 중복 생성 생략. 엄격 파싱한 incoming canonical만 재사용 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-T03 | 동일 가능 후보와 전이 거부 | cold retry strict 재획득·same-shape full 비교, immutable Intent/Ready 역전이/불완전 receipt/잘못된 payload 거부·전체값/내구 bytes 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |

등록은 실행/PASS가 아니다. 전체 승인 범위와 실제 수행/미수행은 중앙 기록 LP18을 따른다.

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP18-C01 | 검증된 Intent의 호출-local 대조 | 실제5전이·독립 전이에서 strict Parse 유지, Apply Validate/Restore 각1회 및 전체 Json 대조 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-C02 | 대조 신뢰 경계 | noncanonical·공개 사본 변경·null prior 거부, malformed/immutable/상태·proof/Prepared fallback 기존 회귀 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L01 | 내구 위치 재획득 | 기존 JSONL 행별 offset/길이·raw hash·strict 내용 및 owned 반환 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L02 | 위치/세대·retry | 빈줄/블록/공백/중복 행·Append/Reserve retry·checkpoint 교체/no-write/recover-only | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L03 | 재획득 안전 경계 | 다른 owner/journal/fork/stale/null·동일 길이 변조/truncate/inode·실패 outclear/poison | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L04 | 물리 행 복원 | 빈줄/공백/64KiB블록 교차·반복 ID 물리 순서/토큰 분리 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L05 | 위치 교체와 소유 수명 | no-write/recover-only/receipt swap·stale·old owned 수명·원래 retry 값 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L06 | 위치 접근 권한 | null/owner/journal/fork 거부·outclear·정상 부모 상태 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L07 | 위치 파일 손상 | 같은 길이 변조/줄임/inode 교체 poison·빈 출력·기존 owned 값 불변 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L08 | 큰 기록의 기존 지원 | 16MiB 초과 Append/retry의 resident fallback·동일 값·행 무증가. cold 재획득 대상 아님 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L09 | 위치 자원 예외 | Append/Reserve 내구write 뒤 poison/재open, CP write전 기존 세대 유지, Acquire outclear/poison | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L10 | 암호화 미사용 지원 | 별도 crypto-off 빌드의 managed Append/Acquire/retry·기존 checkpoint 거부. resident 반환만 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |

## LP18 journal cold 재획득 기반

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP18-L11 | journal 비상주 재획득 | 명시 private release·weak 소멸·owner/원장 불변 확인 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L12 | journal 비상주 재획득 | 위치에서 strict 재획득·기존 owned reader/공개 Replay 독립값·재open 확인 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L13 | journal 비상주 재획득 | 원래 retry·충돌 거부·예약 sequence·물리 행수 확인 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L14 | journal 비상주 재획득 | cold 후보·no-write/recover-only/실제 swap·이전 reader 및 checkpoint 묶음에서 행별 원문 재검증·시작/끝 결박 확인 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L15 | journal 비상주 재획득 | cold 손상/예외의 poison·outclear·정상 빈 결과와 구분하고 checkpoint 묶음의 동일 길이 변조·inode 교체·세대 불일치 거부 확인 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L16 | journal 비상주 재획득 | 큰 기록의 기존 resident fallback과 원장 불변 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |

## LP18 호출-local checkpoint 원본

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP18-L17 | snapshot 소유·불변 | private 봉인·외부 vector 독립·호출 종료 weak 소멸·물리 중복/비정규 입력 유지 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L18 | snapshot 읽기 재사용 | cold 최초1회·Prepare/Commit 추가0·null strict fallback·실제 catalog 전체 흐름 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L19 | snapshot 무효화·후보 검증 | append/예약/동일주소 재attach/foreign/receipt 교체·후보9종 반례·no-write/recover bytes | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |
| LP18-L20 | snapshot 오류 격리 | 명시 Acquire의 실제 행 tamper 검사·획득 예외 outclear/poison | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부 저장 |

## LP17 누적 비용·보관 계약의 계획된 검사

LP19는 같은 LP17-D01~07을 현재 typed 수명 구현에서 재실행한다. 관측 출력만 손실 없이 축약하는
LP19-H01(31열 왕복/기존 형식), H02(손상 거부), H03(실제 작은 비교)을 먼저 검증한다.
안정화: 이번 실행 대상. 30분/120분: S11 최종cut 별도 판정·이번 미실행. UI: 비대상(내부 계측).
실행 전 정의·단계별 사실은 `release-test-records.md`의 LP19를 따른다.

아래는 설계 등록이며 구현/실행/PASS가 아니다. 진단 축·oracle는 구현계획 LP17, 저장 반례는 누적 비용 계약을 따른다.
구체 runner 작성 시 실제 명령/실행 경로를 연결해야 하며 기존 테스트 증거로 자동 충족하지 않는다.

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP17-D01 | 기존 보관 기준군 | 설계·미실행 | 이번 미실행 | 이번 미실행 | 비대상: 진단 |
| LP17-D02 | 테스트 기대값 보관 분리 | 독립 바이트 oracle 설계·미실행 | 이번 미실행 | 이번 미실행 | 비대상: 진단 |
| LP17-D03 | 캐시 대조군 | 소유 복제본 설계·미실행 | 이번 미실행 | 이번 미실행 | 비대상: 진단 |
| LP17-D04 | 소유량/RSS 구별 | 관측 정합 설계·미실행 | 이번 미실행 | 이번 미실행 | 비대상: 진단 |
| LP17-D05 | 삭제/checkpoint 잔존 | 보관 수명 설계·미실행 | 이번 미실행 | 이번 미실행 | 비대상: 진단 |
| LP17-D06 | 새 프로세스 재개방 | SQLite/JSONL 동등성 설계·미실행 | 이번 미실행 | 이번 미실행 | 비대상: 진단 |
| LP17-D07 | 실패 증거·정리 | 소유/상한/불변 설계·미실행 | 이번 미실행 | 이번 미실행 | 비대상: 진단 |
| LP17-D08 | 실제 크기 2-job 전이 대조 | 기존 독립 fixture 재사용·설계·미실행 | 이번 미실행 | 이번 미실행 | 비대상: 내부 진단, HTTP/UI 대체 불가 |
| LP17-C01 | owner/내용/세대 오용 | 부적합 캐시 전체 검증 복귀·실제 충돌 거부 설계·미실행 | 구현 후 S11 영향 판정 | 구현 후 S11 영향 판정 | 비대상: 내부 저장 |
| LP17-C02 | no-op과 pending | 반례 설계·미실행 | 구현 후 S11 영향 판정 | 구현 후 S11 영향 판정 | 비대상: 내부 저장 |
| LP17-C03 | 후보/게시 경쟁·중단 | 반례 설계·미실행 | 구현 후 S11 영향 판정 | 구현 후 S11 영향 판정 | 비대상: 내부 저장 |
| LP17-C04 | RAM 내림/재획득과 영구 회수 | 사용 중 값·상세 의무·역사 영수증 구별 설계·미실행 | 구현 후 S11 영향 판정 | 구현 후 S11 영향 판정 | 비대상: 내부 저장 |
| LP17-C05 | 손상/누락/fallback | 반례 설계·미실행 | 구현 후 S11 영향 판정 | 구현 후 S11 영향 판정 | 비대상: 내부 저장 |
| LP17-C06 | 누적·반복 보존 삭제 | 반례 설계·미실행 | 구현 후 S11 영향 판정 | 구현 후 S11 영향 판정 | 비대상: 내부 저장 |
| LP17-C07 | 캐시 상한/eviction | 반례 설계·미실행 | 구현 후 S11 영향 판정 | 구현 후 S11 영향 판정 | 비대상: 내부 저장 |
| LP17-C08 | 원본/작업 전이 부하 | 별도 workload 설계·미실행 | 구현 후 S11 영향 판정 | 구현 후 S11 영향 판정 | 비대상: 내부 진단, 실제 UI 대체 불가 |

LP17-DOC01~04 문서 검사는 중앙 release-test-records.md의 개별 정의/결과를 따른다.

LP17 실행 준비 추가 등록: `LP17-H01~11`은 비교 runner의 판정 분리·누락/변조 거부·프로세스 상한·정리·입력 불변 자체검증이다.
안정화 대상이며 30분/120분은 이번 미실행, UI는 비대상(내부 진단)이다. 개별 정의와 실행 상태는 중앙 기록을 따른다.

## LP16 메모리 측정 경계 사전등록

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP16-M01 | 자기 프로세스 메모리 계측 | macOS 단위·단계·누락/오류 거부 | 이번 미실행 | 이번 미실행 | 비대상: 검증 도구 |
| LP16-M02 | 컴파일과 fixture 분리 | 개별 실행 exit/peak 및 단계별 current/peak | 이번 미실행 | 이번 미실행 | 비대상: 검증 도구 |
| LP16-M03 | 기존 oracle 유지 | 173개 기능·계측·상한·정리 | 이번 미실행 | 이번 미실행 | 비대상: 검증 도구 |
| LP16-M04 | 발생 구간과 최소 보완 판정 | 수명·관측 대조 후 필요한 영향 회귀 | 이번 미실행 | 이번 미실행 | 비대상: 내부 경계 |

실행 정의와 결과는 release-test-records.md의 LP16을 따른다. 등록은 실행 PASS가 아니다.

## LP15 체크포인트 증분 검증 사전등록

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP15-C01 | 정확prefix/증분·무효화 | 전체/증분 동등성·필드/순서/축소 반례 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부저장 |
| LP15-C02 | 큰작업전이/자동checkpoint | 실제source증거·상태전이·적용횟수·비용 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부저장 |
| LP15-C03 | 변경후보·복구 | 손상/중단/commit오류·SQLite/fallback | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부저장 |
| LP15-C04 | 보관상한 | 64MiB/8192 경계·overflow·peakRSS | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부저장 |
| LP15-C05 | 누적비용 | 동일16/32원본·복구bytes·job전이별도 | S11 최종cut 판정 | S11 최종cut 판정 | 비대상: 내부저장 |
| LP15-A01 | 실제앱HTTP | 선수PASS후 latency-only 4초 기준 | 이번미실행 | 이번미실행 | 이번미실행 |

실행 source-of-truth: release-test-records.md의 LP15. 현재는 등록이며 PASS가 아니다.

LP14-C01~04: 동일잠금·동일전이의canonical검증재사용, context오용거부·내구/복구/기존서비스회귀. 중앙LP14 3단계정의. 안정화: 신규focused·jobs/service/validation·build. 30분/120분: 이번미실행·S11 별도. UI: 내부재사용 비대상, API/실제앱은4단계.

LP14-D01~04: 종료 정상 판정과 프로세스/포트 회수·진단 안전성을 분리한다. exact 정의는 중앙 LP14. 안정화: 종료 helper/실제 격리 자식·기존 진단 회귀. 30분/120분: 이번 미실행. UI: 검증기 내부 비대상. 비정상 종료는 FAIL 유지.

LP13-T01~05: 검증 opt-in 시간/잠금소유/HTTP순번 동시 관측, 기본off·경합·중첩·상한·실제연결. 중앙 LP13 2단계 정의 참조. 안정화: 전용C++/JS 및 관련회귀·build. 30분/120분: 이번 미실행. UI: 내부계측 비대상. 계측PASS를 실제운영 지연PASS로 대체하지 않는다.

LP13-P01~05: HTTP 실패와 독립된 참조 선등록·범용 사후 상태·정리 보존 경계·비노출/회귀. exact 정의는 중앙 LP13 사전등록. 안정화: 격리 Node/C++ probe 단위. 30분/120분: 이번 미실행. UI: 검증기 내부 비대상. 준비 PASS가 제품 생성/지연 PASS가 아님.

LP12-F01~05: 실제 AVC writer·명시 입력 framing·거부 경계·회귀·실제 앱 생성 확인. 중앙 LP12-F 사전등록 참조. 안정화: AVC/capture/file-evidence/JS/build 후 실제 단기1회. 30분/120분: 이번 미실행·S11 영향판정 별도. UI: 내부 수집 비대상, 실제 UI PASS 대체 불가.

LP12-C01~07: file evidence 최초 실패 단계·고정 코드·원자 보존, 실제 수락/거부 동작 불변. 중앙 LP12-C 표 참조. 안정화: capture smoke/JS/file-evidence 회귀/빌드 후 실제앱 단기1회. 30분/120분: 이번 미실행·S11 영향판정 별도. UI: 내부 계측 비대상.

LP12-D01~07: 원본 catalog/intent projection 구별·전체 후보·writer 안전 코드·진단 연결. 중앙 LP12 정의 참조. 안정화: 진단 단위 및 동일 실제 앱 단기1회. 30분/120분: 이번 미실행. UI: 내부 진단 비대상. 실제 생성 해결은 별도 결과로 판정한다.

LP11-T01~06: 유효 대기 예산 전환·절대상한·시퀀스·안전 오류 보존·파서/runner 연결. 중앙 LP11 진단 준비 표 참조. 안정화: Node 단위 검사. 30분/120분: 이번 미실행. UI: 내부 검증기이므로 비대상.

LP11-01~04: 누적16/32 비용·실제 HTTP·완전2출력/재기동·정리. 기존 LP02/S11-CI07~11의 현행 코드 실행이며 exact 정의/명령은 중앙 LP11 표. 안정화: 이번 순차 실행 대상. 30분/120분: 최종 S11 별도 판정·이번 미실행. UI: 이번 API/서버 검사로 실제 브라우저 PASS 대체 불가.

LP10-W01~12: 제한 원본 대기·공정 평가·runtime lease·snapshot 보존. exact 정의는 중앙 LP10 표. 안정화: focused 및 관련 integration/native/default/jobs. 30분/120분: S11 코드 고정 후 영향 판정·별도 승인(이번 미실행). UI: 내부 backend 비대상; 실제 UI PASS를 주장하지 않는다.

LP09-N01~08/S01~03/Q01~03: 정확native구간 산술·관측 identity 선택/내구 소비·queued 최초증거갱신. S03 하위 exact 사례는 중앙 S03a(job codec), S03b(실제 생성), S03c(내구 복구)다. 중앙LP09 개별 정의에 연결. 안정화 대상, 30분/120분은 최종 변경 영향 판정 별도이며 이번 실행 제외, UI 비대상(내부 계산/worker). 산술 PASS는 파일 인증/제품 공통 소비 PASS가 아니다. S01~03은 중앙 정의가 먼저 존재했으나 이 색인의 명시 ID가 누락되어 보완했다. 보완 전 S01~02 RED 실행은 기능 증거로 사용하지 않고 등록 후 다시 확인한다.

LP09-D01/T01~02/W01~08/J01~02: 공통 소비 계약 문서·worker 재평가 시도 안전 계측·실제 참조 결박. 개별 정의는 중앙 기록 LP09. 안정화 대상, 30분/120분은 이번 개발실행 범위 밖(최종영향판정별도), UI 비대상(내부관측). 기록계측만으로 제품원인해결/완전출력 PASS를 만들지 않는다.

LP08-A01~03/B01~03/C01: completed partial의 typed 선택·파일 구간 증거, 안전 보존·정리 차단·실제 연결 및 단기 앱 진단. 개별 정의는 중앙 기록의 LP08 절이다. 안정화 대상; 30분/120분은 이번 범위 밖, UI 비대상(내부 진단/HTTP). 기존 failed 미재현과 별개로 선택 부족·파일 부족을 분류하며 제품 변경은 원인 확정 후 추가 등록한다.

LP07-01~04: 보완 실제앱 단기진단→조건부원인확정/수정→보류 작업 재개. 중앙 기록 2026-09-17 LP07 정의를 따른다. 안정화 대상, 30분/120분/UI는 이번 실행 범위 밖. 실제앱1회 결과 없이 후속 PASS 금지.

LP06-A01~08/B01~10: 진단 선보존/재현 오류·시간초과/진단 오류/보존 실패/정리 경계/파일 안전성/상세 수집 분리/환경·deadline/실제 typed 출력 연결. 중앙 기록의 2026-09-17 실행 전 정의를 따른다. 안정화 자체검사 대상, 30분·120분 이번 범위 밖, UI 비대상(내부 검증기). 실제앱 실행·제품 실패원인 확정은 별도다.

LP05-01~07: 실패코드 typed fixture/unknown redaction/복제본 격리/겹치는 원본 전수 관측/실제 실패입력 확보/독립재현/원인수정. 개별 정의는 중앙 release-test-records의 보완 진단 절을 따른다. 안정화 대상; 30분/120분/UI 이번 범위 밖(제품 수정의 최종 영역 판정은 실제 diff 후 별도).

LP04-A/B: 실패 구간 PTS 지정 gate 자체검사와 실제 1회 재현. 안정화 대상, 30분/120분 비대상(단기 진단), UI 비대상(내부 검증기). 중앙기록의 실패 구간 지정 재현 사전등록 참조.

진단 추가 LP03-A/B/C: 검증기 failed 즉시 중단, 종료 소유 복제본의 C++ Catalog 기반 whitelist 실패 코드 수집, 동일 실제 앱 1회. 안정화 대상; 30분/120분 비대상(이번 진단 범위 밖); UI 비대상(검증 도구). 정의·결과는 `docs/release-test-records.md`의 2026-09-16 실패 사유 제한 진단을 따른다.

### 2026-09-16 잔여 지연 판정

| 기능 ID | 기능/검사 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| LP01 | 기존 실제HTTP 지연 재측정 | P0-HTTP02 latency-only, 실제전이/4초상한/cleanup | 비대상: 단기 진단 | 비대상: 단기 진단 | 비대상: HTTP만 측정 |
| LP02 | 누적 catalog16/32 | 기존4096 AU 비용fixture, 크기/잠금/checkpoint/정확복구 | 비대상: 단기 진단 | 비대상: 단기 진단 | 비대상: 내부계측 |

### 2026-09-16 3-B 비용 보완

| 기능 ID | 기능/검사 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| FC01 | 실제 저장 구간 비용 | 잠금·직렬화·journal·SQLite·checkpoint 분리 계측 | 비대상: 개발 계측 | 비대상: 개발 계측 | 비대상: 내부 계측 |
| FC02 | 중복 처리 보완 | 예상 RED/GREEN, 원본·후보 손상 거부 유지 | S11 저장 반복 | S11 저장·복구 추이 | 비대상: 내부 계약 |
| FC03 | 동일 조건 비교 | 기존/새 증거·작은/누적·동일/상이 후보 비교 | 비대상: 개발 비교 | 비대상: 개발 비교 | 비대상: 내부 계약 |
| FC04 | 영향 회귀 | source-binding/write-boundaries/checkpoint/journal/finalize | S11 복구 | S11 복구 | 비대상: 내부 계약 |
| FC05 | build·지원·상한 | 전체 build·FE01~08·VP8·최악 숫자 envelope | S11 녹화 | S11 녹화·자원 | 비대상: 내부 계약 |

### 2026-09-16 4번 제한 대기 사전등록

3-B 합격 후 실행한다. 아래 등록은 구현·실행 완료가 아니며 기존 파생 소비 판정은 유지한다.

| 기능 ID | 기능/검사 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| WP01 | 요청별 재평가 공정성 | 첫 요청 미확보 중 준비된 두 번째 요청 처리, 단일 실제 미디어 작업 유지 | S11 이벤트 반복 | S11 요청·자원 추이 | 비대상: 내부 worker |
| WP02 | 일시 unavailable | 명시된 provider unavailable은 제한 내 재평가, 잘못된 identity와 구분 | S11 증거 전달 | S11 증거 전달 | 비대상: 내부 worker |
| WP03 | identity·namespace 거부 | 다른 source/channel/generation/namespace 증거를 혼합하지 않음 | 비대상: 결정적 검사 | 비대상: 결정적 검사 | 비대상: 내부 worker |
| WP04 | 절대 마감·시도·큐 상한 | 접수 steady deadline 불변, busy/재접수로 연장하지 않음. 기존60초/32개/121회 경계 | S11 대기·종료 | S11 대기·자원 | 비대상: 내부 worker |
| WP05 | pending 원본 보호 | 기존·대기 중 새 확정 관련 원본의 삭제 예약 거부, 무관 원본은 기존 보존 정책 | S11 보존 경쟁 | S11 보존·용량 | 비대상: 내부 catalog |
| WP06 | Intent 보호 인계 | 내구 Intent 확보 전 임시 보호를 풀지 않음, 인계/실패의 보호·예약 누수 없음 | S11 이벤트·보존 | S11 자원·복구 | 비대상: 내부 catalog |
| WP07 | 취소·종료 | 대기/실행 요청의 stop·drain·동시 종료에서 작업·보호 정리 | S11 lifecycle | S11 cleanup | 비대상: 내부 worker |
| WP08 | 만료·재시작 | 만료 lease의 제한적 수명, 재시작 때 임시 증거를 발명하지 않음. 내구 Intent는 기존 복구 | S11 재기동 | S11 복구 | 비대상: 내부 catalog |
| WP09 | 긴 GOP·미확보 결과 | 실제 원본 확정 뒤 재평가, 상한 내 미확보는 partial/unknown 유지. 시간만으로 complete 금지 | S11 실제 이벤트 | S11 녹화 지속 | 비대상: 내부 worker |
| WP10 | 용량·중복 접수 | 기존 quota/reserve·pin/hold 유지, 포화·중복 요청으로 무제한 예약/보호 생성 금지 | S11 보존·접수 | S11 자원 추이 | 비대상: 내부 worker |

### 2026-09-16 3-B 파일 증거 저장 사전등록

| 기능 ID | 기능/검사 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| FE01 | 선택적 증거 계약 | 실제 C++ roundtrip/absent 기존 바이트/엄격 필드 | S11 녹화 반복 조건 | S11 저장 추이 조건 | 비대상: 내부 계약 |
| FE02 | 실제 writer capture | accepted 원본/mux/file 내용·native 대응 | S11 녹화 반복 조건 | S11 녹화 지속 조건 | 비대상: 내부 계약 |
| FE03 | native parser 오류 | malformed box/table/edit·overflow·범위·중복 거부 | 비대상: 결정적 검사 | 비대상: 결정적 검사 | 비대상: 내부 계약 |
| FE04 | finalize 원자 결박 | EOS 뒤 파일 hash/Ready/원본 증거가 같은 mutation | S11 복구 조건 | S11 복구 조건 | 비대상: 내부 계약 |
| FE05 | 내구 복구 | SQLite·JSONL fallback·checkpoint·Ready 복구 일치 | S11 복구 조건 | S11 복구 조건 | 비대상: 내부 계약 |
| FE06 | 증거 손상 거부 | identity/hash/ordinal/tick/timescale/field 변조 거부 | 비대상: 결정적 검사 | 비대상: 결정적 검사 | 비대상: 내부 계약 |
| FE07 | 크기·잠금 비용 | 4096 경계, 직렬화 크기, 실제 catalog 전이·checkpoint 시간 기록 | S11 자원 조건 | S11 자원 조건 | 비대상: 내부 계약 |
| FE08 | 기존 지원·비소비 경계 유지 | unsupported/ambiguous/기존 binding의 녹화 유지. 신규 기존-profile job의13필드 projection은 기존 ID/bytes/8원본 상한 유지, 저장 증거는 보존. evidence 포함 job은 full strict | S11 현행 입력 조건 | S11 현행 입력 조건 | 비대상: 내부 계약 |
| FE09 | 정확한 파일 증거 runtime 조합 | capture smoke의1.28.1/ Linux arm641.28.7 후보 선택·혼합/nano/다른 factory 거부, FE01~08 동일 시간/hash 검증·독립 readback/seek | 후보 단기 검증·지원 채택 전 필수 | 일반 gate와 별개 | 비대상: 내부 계약 |

실행은 3-A 합격 후다. 제품 TDD RED와 준비 실패를 구분하고 중앙 기록에 명령·개별 결과를 보존한다.

### 2026-09-16 실제 forward 대응 사전등록

| 기능 ID | 기능/검사 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| FW01 | 기본 writer 긴 GOP 250/50 원본·mux·파일 대응 | 수락 input, mux 경계, native file의 내용·시각 대조 | 비대상: 설계 계측 | 비대상: 설계 계측 | 비대상: UI 없어야 정상 |
| FW02 | 분수 FPS 실제 변환 | 30000/1001의 ns/tick forward 관측 | 비대상: 설계 계측 | 비대상: 설계 계측 | 비대상: UI 없어야 정상 |
| FW03 | B-frame 원본 대응 | 내용·PTS/DTS·native CTTS 분리 대조 | 비대상: 설계 계측 | 비대상: 설계 계측 | 비대상: UI 없어야 정상 |
| FW04 | VFR 마지막 길이 | 실제 mux sink duration과 native endpoint 대조 | 비대상: 설계 계측 | 비대상: 설계 계측 | 비대상: UI 없어야 정상 |
| FW05 | 실제 forward 증거의 음성·정확 구간 | 독립적으로 내용·ordinal·시각·native 표를 변조해 거부,⅔ns 미충족·⅓ns overlap 확인 | 비대상: 설계 계측 | 비대상: 설계 계측 | 비대상: UI 없어야 정상 |

제품 수정 PASS가 아닌 3-A 근거 수집 검사다. `bash scripts/internal/recording_forward_probe_run.sh` 예정.
검사별 정의·실행 상태는 중앙 release-test-records의 2026-09-16 절을 따른다.

### 2026-09-15 3-A 변환 식별 가능성 사전등록

| 기능 ID | 기능/검사 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| MAP-A01 | 실제 TP01 tail50개 원본 ns를 같은 native 표의 서로 다른 rational 위상 두 개가 모두 설명 | `node --test scripts/internal/recording_mapping_ambiguity.test.mjs`, 기존 고정 CSV/JSON 읽기, 두 후보 floor의 실제 원본 일치 | 비대상: 설계 계측 | 비대상: 설계 계측 | 비대상: UI 없어야 정상 |
| MAP-A02 | 첫 파일 끝과 tail 시작은 두 후보에서0 또는1/6ns gap | 동일 명령, 정수ns값은 같아도 rational gap을 구분 | 비대상: 설계 계측 | 비대상: 설계 계측 | 비대상: UI 없어야 정상 |
| MAP-A03 | TP03 PTS 후보 위상을 DTS에 일반화하지 않음 | 동일 명령, nativeDTS0에서candidate floor−1 vs실제원본0 반례 | 비대상: 설계 계측 | 비대상: 설계 계측 | 비대상: UI 없어야 정상 |

### 2026-09-15 시간 정밀도 후보 분리계측 추가 사전등록

| 기능 ID | 기능/검사 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| NP-T01 | movie 기본/track1e9 긴GOP250+50, edit·원본PTS/DTS 정확성 | `recording_timing_profile_run.sh --track-only`, 실제 count/native 대조 | 비대상: 실험 | 비대상: 실험 | 비대상: UI 없어야 정상 |
| NP-T02 | 동일 profile 분수fps | 동일 명령, native 단위·원본 시작 대조 | 비대상: 실험 | 비대상: 실험 | 비대상: UI 없어야 정상 |
| NP-T03 | 동일 profile B-frame | 동일 명령, CTTS/edit·원본 PTS/DTS 대조 | 비대상: 실험 | 비대상: 실험 | 비대상: UI 없어야 정상 |
| NP-T04 | 동일 profile VFR 및 NP-T04-L 5초간격 한계 | 동일 명령, 마지막길이와 STTS 한계 특성화. 제품 PASS 아님 | 비대상: 실험 | 비대상: 실험 | 비대상: UI 없어야 정상 |

## 시간 구간 3번 선수조건: 신규 ns profile 실험

| 기능 ID | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- |
| NP01 | 실제긴GOP ns profile·MDHD버전·원본시작 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| NP02 | 실제분수fps ns profile·끝점 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| NP03 | 실제B-frame ns profile·CTTS/edit·원본시작 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| NP04 | VFR/마지막70ms·단일delta5초 한계 실험 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |

검증 전용 실험이며 제품 기능 완료 ID가 아니다. 정의·실제 결과는 release-test-records를 따른다.

## S11 준비 시간 구간 계측·계산 계약

검증 전용이며 제품 완전 판정 수정이 아니다. 개별 실행 정의는 release-test-records의 2026-09-15 시간 구간 절을 따른다.

| 기능 ID | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- |
| TP01 | 실제30fps/GOP250 입력·파일·demux·parser 시각 대조 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| TP02 | 실제30000/1001·마지막 샘플 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| TP03 | 실제B-frame·CTTS·PTS/DTS 재정렬 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| TP04 | 실제VFR·마지막70ms | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| TP04-W | 동일 입력/caps writer 앞 parser 분리 계측 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| EP01 | 끝점 변환과 각 항 절삭의1ns 반례 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| EP02 | 분수fps literal 끝점 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| EP03 | 실제1ns 누락 보존 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| EP04 | 샘플별 가변 duration | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| EP05 | presentation interval 재정렬 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| EP06 | 마지막 명시 duration·없으면unknown | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| EP07 | 무효 시간단위·길이·overflow·변환 거부 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| EP08 | 증거 부족·기존 부분 승격 금지 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |

## S11 P0 타임라인 지연 진단 — 실행 전 등록

| 기능 ID | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- |
| P0-DIAG01 | HTTP 정상/헤더 실패/본문 실패를 단조 elapsed·phase·고정 route 분류로 관측, URL·query·비밀 미노출 자체검사 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-DIAG02 | 동일 격리 실제 앱1회에서 요청별 header/body/total 지연과 최초 실패 구간 기록. 기존4초/180초/64MiB 제한 유지 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-DIAG03 | 실제 실패의 근거를 분석하여 원인 확정 후 해당 수정·영향검증. 미확정 상태에서 timeout 확대/반복수정 금지 | 최종 코드 고정 후 별도 | 최종 코드 고정 후 별도 | 브라우저 제외 |
| P0-DIAG04 | 헤더 대기1초 초과 시 검증 소유 서버PID만1초 sample, 실행전체1회. 안전 함수스택만 보존하고 sampler/원문/root 정리 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-DIAG05 | 검증 opt-in 임시 서버 stage enter/exit 계측으로 snapshot/파일검사/재확인 경계 분리. 고정 stage·단조elapsed만 보존, 진단후 계측제거 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-DIAG06 | catalog 동일mutex의 wait/held 분리,50ms이상 안전함수명·시간만 해제후 출력. 동작/수명불변, 진단후제거 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-DIAG07 | 긴 UpdateDerivedJob 점유의 순수검증/직렬화 및 append/apply 비용 분리. 임시계측만, 진단후제거 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-CP01 | 실제 H264/managed writer의250 samples 원본으로 Ready/Complete·receipt·파일hash·예약해제 확인, shape/hash와 serialize/parse 각3회측정 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| P0-CP02 | 실제 작업전이로 자동checkpoint 발생 확인, 원본/후보복원·서명비교·commit·전체전이 시간분리. 임시 opt-in계측 최종제거 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| P0-CP03 | 전체요청decoded증거가 있는상태에서 두번째원본 미확정→3750ms예산후partial의 정확구간/이유, Stop후같은증거+source2의complete 대조 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| P0-CP04 | 선형clock mapping1 baseline과 별도로 PTS/duration불변·1ms간격 도착의 합성burst profile에서250mapping 실제크기 Ready/Complete·자동checkpoint 재현. 실제앱clock 원인이라고 단정 안 함 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| P0-CP05 | 정확히 동일한 mutation 후보에서 원본 복원1회·후보 재사용의 임시 계측 RED/GREEN | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| P0-CP06 | 내부 canonical 순서 비교의 동일 값 및 같은 길이 다른 payload·순서·개수 음성 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| P0-CP07 | 원본 복원 선행·실패 전파 직접 검토와 공개 경계 불법 replay 거부. checkpoint 내부 불법 원본 직접 주입 미실행 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| P0-CP08 | 변경된 후보의 실제 축약·동등·멱등·SQLite/JSONL·pending 복구·자동 checkpoint 기존 SC 회귀 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| P0-HTTP01 | 지연 전용 관측의 pending/전이 완료·부분 녹화·다른 참조 거부 자체검사. 기존 정확2개 완전 출력 oracle 불변 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-HTTP02 | 최종 제품의 실제 이벤트→전이 완료와 이후5초 timeline HTTP 관측. 기존 요청4초/총180초/정리 상한 유지. 부분 결과는 지연 관측만 가능하며 완전2출력·재기동 PASS가 아님 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-PERF01 | 독립 source 1개·250 samples·45 confirmed slices의 기존 직렬화/복원 비용 측정, canonical 왕복과 source/mapping/identity 손상 거부 기준 고정. 제품 수정 전 baseline | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| P0-PERF02 | 동일 호스트·기본 최적화에서 record 직렬화 3회 중앙값 60000us 이하의 명시적 성능 검사, 수정 전 canonical SHA256 및 모든 거부 조건 유지. 다른 환경의 보편 기준 아님 | 이번 제외 | 이번 제외 | 비대상: UI 없어야 정상 |
| P0-ACTUAL01 | 최종 계측 제거 빌드·영향 회귀 후 S11-CI07/08/11 실제 앱 재검증. HTTP4초/전체180초·정확 출력2개/두 번째 기동·원본 복제 불변 조건 유지 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-STATE01 | complete 출력1개도 미완료 유지하면서 안전한 실제 출력 개수 관측 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-STATE02 | pending/partial/complete 상태 변화·최종 상태를 고정 enum/count로 구분 | 이번 제외 | 이번 제외 | 브라우저 제외 |
| P0-STATE03 | ID/path/임의 문자열 미노출·숫자형 요청 구간만 제한 개수로 관측, 실제 trigger/dispatch PTS 상관 | 이번 제외 | 이번 제외 | 브라우저 제외 |

## S11 내부 녹화 증거 전달 보완 — 실행 전 등록

| 기능 ID | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- |
| S11-EV01 | 분석 read DTO 왕복: 동일 결과의 입력 식별·namespace·원본 연관·decoded snapshot 보존. source/frame/PTS가 다른 결과의 증거로 대체하지 않음 | S11 최종 코드 고정 후 영향 판정, 이번 미실행 | S11 최종 코드 고정 후 영향 판정, 이번 미실행 | 비대상: 내부 DTO, 브라우저 제외 |
| S11-EV02 | 실제 rule evaluation 전후 동일 녹화 증거 보존, 기존 이벤트 판정 불변 | 위와 같음 | 위와 같음 | 비대상: 내부 경계 |
| S11-EV03 | canonical/application dispatch projection과 저장 진입 복원에서 동일 증거 전달 | 위와 같음 | 위와 같음 | 비대상: 내부 경계 |
| S11-EV04 | 증거 부재·식별 모순의 기존 연결 거부 유지, 임의 최신 증거 보충 없음 | 위와 같음 | 위와 같음 | 비대상: 내부 경계 |
| S11-EV05 | 불변 snapshot 공유·해제와 기존 history의 snapshot 미보관 유지, collector 크기 제한 불변 | 위와 같음 | 위와 같음 | 비대상: 내부 경계 |
| S11-EV06 | 공개 분석/이벤트 직렬화에 내부 증거 미노출, 기존 application dependency 경계·관련 회귀 유지 | 위와 같음 | 위와 같음 | 브라우저 제외, 직렬화 검사는 UI PASS 아님 |

승인 범위는 내부 전달 누락 보완이며 저장 포맷·녹화/보존 정책·공개 schema 변경은 제외한다. 실제 앱 재검증과 통합 순서는 기존 S11-CI01~11 정의를 유지한다.

## S11 현행 통합 검증 연결 — 실행 전 등록

| 기능 ID | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- |
| S11-CI01 | 현행 순차 실행: HTTP API→인증→전송 수명→default composition→실제 앱. child별 실제 exit·정확 summary·정리 출력 결박 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |
| S11-CI02 | 실패 전파: child 실패·출력 한도·누락/중복 summary·cleanup 실패를 거부하고 뒤 단계 notRun. 종료 처리를 검증 결과와 구분 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |
| S11-CI03 | 완료 범위 구분: legacy integrationExecutionPass 의미 보존. 새 currentIntegrationExecutionPass만 사용하고 전체 S11·UI·장시간 PASS는 false/미실행 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |
| S11-CI04 | 이벤트 상관: 실제 dispatch tuple과 EventRecord ID 연결. 이전 ID·다른 tap/source/rule/track/PTS·복수 후보 거부; 기존 음성 계약 유지 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |
| S11-CI05 | 공개 DTO와 복수 출력: 페이지 전체·total/unplacedTotal·itemId 중복 검사. 동일 출력의 다중 mapping 행과 파일 집합 구분, 독립 기대 파일2개. reference/job/Complete·completeness·정밀 문자열 검사 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |
| S11-CI06 | 재기동 비교 자체검사: 기존 ID·HTTP bytes/hash 보존 및 새 event/reference/job/output 비중복. 누락·변형·새 생산 부재 거부 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |
| S11-CI07 | 실제 앱 이벤트 통합: 소유 입력 source→실제 tap 분석/dispatch→EventRecord→reference/job→출력 파일2개 전체 HTTP. 고정 요청 범위가 정확 두 원본에 교차함을 독립 확인. 소유 regular 파일 bytes/hash 대조 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |
| S11-CI08 | 실제 두 번째 기동: 첫 제품 프로세스 정상 종료·HTTP/RTSP 반환→같은 격리 archive 두 번째 제품 실행. 기존 출력 보존과 새 생산을 별도 확인 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |
| S11-CI09 | 격리·정리: 외부 환경/ICE 차단·작업 소유 입력/상태/root. 성공/실패/중단의 서버·자식·포트·임시 파일 정리. raw 비밀/URL 미보존 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |
| S11-CI10 | 기존 검사 재사용 경계: HTTP API/auth/lifecycle/default focused 실제 실행과 기존 accepted/partial/손상/삭제 검사의 정확 매핑 구분. 합성 seed와 실제 분석 흐름을 서로 대체하지 않음 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |
| S11-CI11 | 종료 저장소 복제본 adapter: 공개 DTO에 없는 epoch/generation/order/track을 기존 C++ Catalog로 대조. live/원본 입력 거부·소유 복제본만 Open, 원본 전후 목록/bytes/hash 불변, 정확 두 원본 동일 시간축·정밀 문자열. 복제본 복구 결과를 원본의 복구 전 상태로 주장하지 않음 | 비대상: 단기 준비 | 비대상: 단기 준비 | 비대상: 실제 UI 아님 |

상세 정의·결과는 통합 준비 기록에 보존한다. 사전등록은 실행 PASS가 아니며 최종 S11 검증은 별도다.

## S11 인증 선수조건 보완 — 실행 전 등록

| 기능 ID | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- |
| AUTH-P01 | 실행별 임시값: 서로 다른5개·정책 충족·두 실행 비재사용; 원문 미출력 | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |
| AUTH-P02 | 상속/추적 차단: inherited 값 무시, xtrace/allexport 차단; child argv/env/log 원문 없음 | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |
| AUTH-P03 | HTTP 비밀 전달: 실제 transport의 JSON/urlencoded·invite URL·header 의미 보존, curl argv 원문 없음; config escaping 음성 포함 | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |
| AUTH-P04 | JSON stdin: 빈값/따옴표/역슬래시/개행 JSON quoting 정확, Node argv 원문 없음 | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |
| AUTH-P05 | 소유권/정리: root0700·민감파일0600, 성공/실패/중단 정리와 정리 실패 비정상exit | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |
| AUTH-P06 | 서버 격리: env allowlist·상태/미디어 소유root·외부설정 차단. setupRequired=true일 때 ICE 검사를 설정 완료 뒤로 지연, false 즉시 검사·잘못된 응답 거부. double관측과 실제서버 증거 구분 | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |
| AUTH-P07 | 기존 인증 회귀: bootstrap/users/routes·role/scope/history 기대값 유지; 자체검사 후 격리 실제3모드 별도기록 | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |
| AUTH-P08 | S06 선수조건: 외부5env 없이 기존 Node memory auth 경로 선택, 기존 read-model/API/lifecycle 순서 유지 | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |
| AUTH-P09 | 등록기 정합성: operator env 강제조건 제거 후 안전 준비경계 검사, 누락된보안연결 거부 | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |
| AUTH-P10 | 비밀번호 변경 상태 진단: 공통 expect_eq의 기존 비교·exit를 유지하고 고정 검사명·3자리 상태만 기록; 임의 label/본문/비밀·잘못된 상태는 출력 금지. 정상·HTTP 오류·잘못된 값·비대상 검사 반례 | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |
| AUTH-P11 | 승인 readback 보존: verify_password_change_lifecycle 본문 불변, 공통 진단의 자체검사·inventory 후 격리 auth-users 실제 실행. 최초 미확정 실패는 해결로 승격하지 않음 | 비대상: 준비 경계 | 비대상: 준비 경계 | 비대상: 실제 UI 아님 |

개별 명령·예상 RED·실제 결과는 [인증 준비 기록](release-artifacts/v4.1.0/s11-preparation-mapping/auth-preparation.md)에 보존한다. 사전등록은 PASS가 아니다.

S11 준비의 [v4.1.0 테스트 매핑 감사](release-artifacts/v4.1.0/s11-preparation-mapping/README.md)는 등록·소스·실행 연결의 차이를 기록한다. 실행 결과나 전체 coverage 충족 판정이 아니며 기존 ID/총계를 재번호화하지 않는다.

후속 매핑 보완은 감사의 S00~S09 보완 판정과 S10 미결박 분류를 기준으로 읽는다. shared/상위 요구/deprecated/실제 검사 공백을 분리하며 과거 ID를 재사용·재번호화하지 않는다. 제품 테스트는 이번 문서 보완에서 실행하지 않았다.

## S10 3D-3 D HTTP 안정화

실제 최종98행(HTTP85/harness5/seed8), 과거3행은 [D 전수 결과](release-artifacts/v4.1.0/s10-public-consumption/D-results.md)에 보존한다. 브라우저 제외 및 실제 서버 두 번째 기동 미실행을 유지한다.

| 기능 ID | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- |
| D3D-01 | 관리 fixture: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-02 | 실제 timeline DTO: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-03 | 입력 오류: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-04 | 실제 파생 파일: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-05 | Range/HEAD: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-06 | 인증/권한: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-07 | 대용량 유효 파일: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-08 | 응답 hold: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-09 | 종료/정리: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-10 | 내구 시작복구: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-11 | harness 보존: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3D-12 | 최종 gate: D-definition 사전 oracle | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |

C 화면 소비 사전 정의의 메인 실행 최종29개(기존7/추가22)는 [C 결과](release-artifacts/v4.1.0/s10-public-consumption/C-results.md)에 연결한다. VM/DOM 안정화이며 실제 브라우저 사용자 제외 경계는 유지한다.

### S10 3D-3 B timeline 투영

실행 결과779행과 과거607행은 [B 전수 결과](release-artifacts/v4.1.0/s10-public-consumption/B-results.md)에 보존한다. focused38·구성 self22·직접회귀657·등록기35·정식ID27을 구분하며 실제 브라우저 제외를 유지한다.

| 기능 ID | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- |
| D3B-01 | actual V2 mapping 조회/문자열 시간 | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3B-02 | 400/403/503·채널 권한 | 이번 미승인 | 동일 | C 순수 소비 후속 |
| D3B-03 | UTC0/null/int64/overflow | 이번 미승인 | 동일 | 동일 |
| D3B-04 | stable itemId/복수mapping | 이번 미승인 | 동일 | 동일 |
| D3B-05 | actual 파생 AU/output 투영 | 이번 미승인 | 동일 | 동일 |
| D3B-06 | 부분 overlap 원본 보존 | 이번 미승인 | 동일 | 동일 |
| D3B-07 | wrong lineage/page밖 우선 | 이번 미승인 | 동일 | 동일 |
| D3B-08 | output 현재 불가/완료 분리 | 이번 미승인 | 동일 | 동일 |
| D3B-09 | source 삭제 뒤 UTC 투영 | 이번 미승인 | 동일 | 동일 |
| D3B-10 | unknown 별도 pagination | 이번 미승인 | 동일 | 동일 |
| D3B-11 | 관련/unknown workspace 상한 | 이번 미승인 | 동일 | 동일 |
| D3B-12 | request 축/비노출 | 이번 미승인 | 동일 | 동일 |
| D3B-13 | 출력없는 placeholder/대체 | 이번 미승인 | 동일 | 동일 |
| D3B-14 | 고정 timebase span mismatch/non-integral 미확인 | 이번 미승인 | 동일 | 동일 |
| D3B-15 | read_service 직접 링크 runner11개 및 기존 assertion 회귀 | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3B-16 | D02 승인 종료4경로 static oracle와 source 변형 거부 | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 비대상: verifier 자체 검사 |

### S10 3D-3 A media 제공

| 기능 ID | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- |
| D3A-01 | 실제 Complete 출력별 fd·bytes/type | 이번 미승인 | S11 최종 영향 대조·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3A-02 | partial 요청 출력 제공·full 구분 | 이번 미승인 | 동일 | 비대상: 내부 media 안전 경계 |
| D3A-03 | channel authorizer/다른 채널 거부 | 이번 미승인 | 동일 | 동일 |
| D3A-04 | orphan/manual Event 거부 | 이번 미승인 | 동일 | 동일 |
| D3A-05 | Ready/Committed 거부 | 이번 미승인 | 동일 | 동일 |
| D3A-06 | fd hold/삭제 경합·release | 이번 미승인 | 동일 | 동일 |
| D3A-07 | 손상/metadata 변경·hold 누수 | 이번 미승인 | 동일 | 동일 |
| D3A-08 | 원본 삭제 후 durable 출력 제공 | 이번 미승인 | 동일 | 동일 |

## S10 3C-5.3a 내구 job 등록

| 기능 ID | 기능·oracle | 안정화 | 30분 | 120분 | UI | 경계 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-J01 | compact job 계약 왕복 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J02 | 멱등 ID와 immutable 충돌 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J03 | 엄격 parser/상한 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J04 | 원자 Intent | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J05 | live source 결박 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J06 | generic hold/pin 격리 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J07 | source 상태 경쟁 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J08 | 동일 job 재요청 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J09 | SQLite/fallback/rebuild | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J10 | replay/checkpoint | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J11 | event 동시quota | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J12 | disk 동시예약 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J13 | provider 실패 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J14 | cleanup 후 Failed | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J15 | 부분선택 사실보존 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J16 | 출력 계획/순서 | 승인 focused | S11최종판정·이번미실행 | 조건부 진행·S11영향대조·이번미승인 | 비대상: UI 없어야 정상 | 5.3a만 |
| S10-J17 | 무관source 추가 멱등 | 승인 focused RED/GREEN | S11최종판정 | 조건부·이번미승인 | 비대상: UI 없어야 정상 | 동일선택 ID |
| S10-J18 | cleanup wall시계 역행 | 승인 focused RED/GREEN | S11최종판정 | 조건부·이번미승인 | 비대상: UI 없어야 정상 | 순서는상태로판정 |
| S10-J19 | catalog coordinator 단일 소유 | 승인 focused RED/GREEN | S11최종판정 | 조건부·이번미승인 | 비대상: UI 없어야 정상 | 중복 coordinator의 일반/파생 admission·삭제 차단 |
| S10-J20 | 원장 불확실 후 공통 쓰기 차단 | 승인 focused RED/GREEN | S11최종판정 | 조건부·이번미승인 | 비대상: UI 없어야 정상 | 격리 append 실패 후 직접 삭제·corrupt·완료 차단 |

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-R11 | confirmed source 전수 결박·FD전체교차 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | 입력누락 성공승격 금지 |
| S10-R12 | I420 visible plane hash | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | stride padding 동일성 아님 |
| S10-R13 | 전체 deadline·취소·partial 소유 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | stop/cleanup 경계 |
| S10-R14 | 단발 취소 단조 고정 | 내부 Budget focused RED/GREEN | S11 판정 | S11 조건부 | 비대상: UI 없어야 정상 | 해제 후 재사용 방지 |

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-R01 | 실제 H264 AU payload·decode remux 출처 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | 내부 FD 출력, publish 없음 |
| S10-R02 | 비영점·B-frame·GstSegment 실제 seek | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | 고정 offset 금지 |
| S10-R03 | 분수90k timebase·1ns 미충족 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | verified/fullySatisfied 분리 |
| S10-R04 | GOP preroll·후행 dependency 실제범위 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | 요청과추가범위 분리 |
| S10-R05 | 다중 source/epoch 독립 출력 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | 단일영상·연속재생 주장 없음 |
| S10-R06 | source/output FD·inode 별칭 거부 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | 경로 임의open 없음 |
| S10-R07 | source size/hash/파일변경 거부 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | 원본 보존 |
| S10-R08 | 양수 byte상한·부분쓰기 실패 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | caller cleanup 책임 |
| S10-R09 | unsupported codec·ambiguous 선택 거부 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | 판단 완화 없음 |
| S10-R10 | partial 선택의 전체요청·미충족 보존 | derived-remux 실제fixture | S11 판정 | S11 조건부 | 비대상 | 선택 밖 unknown 제거 금지 |

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-D22 | 실제 30000/1001 decoder duration overlap 선택 | derived-remux 실제fixture·derived-selection | S11 판정 | S11 조건부 | 비대상 | 서로 다른 PTS overlap과 같은 PTS 모호성 분리 |

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-D21 | namespace reset 이후 재eviction에서 이전큰PTS 격리 | derived-selection focused/runtime | S11 판정 | S11 판정 | 비대상 | 반복namespace 증거 수명 |

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-D14 | 유효후보와 손상후보 병존 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 내부 후보 완전성 |
| S10-D15 | queued sequence 이후 callback 제외 | derived-selection focused/runtime | S11 판정 | S11 판정 | 비대상 | 내부 시간 증거 |
| S10-D16 | namespace reset·과거 eviction 격리 | derived-selection focused/runtime | S11 판정 | S11 판정 | 비대상 | 기존 reset 판단 불변 |
| S10-D17 | decoder 실제 duration 복원 | derived-selection focused/runtime | S11 판정 | S11 판정 | 비대상 | duration 추정 없음 |
| S10-D18 | 실제 decoder→manager 선택 정상범위 | observation runtime | S11 판정 | S11 판정 | 비대상 | VP8 fixture는 선택시간 검증, remux지원 아님 |
| S10-D19 | 실제 namespace reset 내부증거 단절 | observation runtime | S11 판정 | S11 판정 | 비대상 | 공개 metadata 불변 |
| S10-D20 | history snapshot 수명 제한 | observation runtime | S11 판정 | S11 판정 | 비대상 | live/latest 전용 내부 필드 |

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-D01 | 실제 callback 직접 구간 누적·불변 snapshot | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 내부 시간 대응; UI 없어야 정상 |
| S10-D02 | 원본 PTS 0과 부재·fallback·duration 부재 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 공개 직렬화 변화 없음 |
| S10-D03 | pre/post·음수 확장·overflow | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 반열림 요청 보존 |
| S10-D04 | exact 구간 union 정상 선택·파일 식별 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 재생 가능 판정 아님 |
| S10-D05 | 한 점 외삽 금지·표본 사이 미확인 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | source duration 추정 금지 |
| S10-D06 | namespace·generation·track 격리 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 서로 다른 원점 합성 금지 |
| S10-D07 | 중복 PTS·복수 원본 후보 모호성 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 후보 자동 축약 금지 |
| S10-D08 | bounded 증거 cap·초과 범위 미확인 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 잘라 성공 금지 |
| S10-D09 | epoch·공백·삭제·미확인 구분 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 별도 출력 입력 유지 |
| S10-D10 | UTC piecewise 품질·복수 후보·unplaced | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 원본 UTC mapping 유지 |
| S10-D11 | 분수 timebase exact 변환·잔차 거부 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 1ns 일괄 무시 금지 |
| S10-D12 | 후행 구간은 watermark 없으면 미확인 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 무한 pending 금지 |
| S10-D13 | source binding 무결성·source/channel 불일치 | derived-selection focused | S11 판정 | S11 판정 | 비대상 | 경로만으로 선택 금지 |

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-C419 | media-pts 초기 요청 원문 왕복 | consumer-reference/connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in; 영상 생성·범위 증명 아님 |
| S10-C420 | UTC 초기 요청 원문 왕복 | consumer-reference/connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in; 영상 생성·범위 증명 아님 |
| S10-C421 | 0·최대 pre 요청 및 오류 경계 | consumer-reference/connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in; 영상 생성·범위 증명 아님 |
| S10-C422 | 실제 bridge 초기 pre-roll 수락·pending 유지 | consumer-reference/connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in; 영상 생성·범위 증명 아님 |
| S10-C423 | 초기 요청 멱등·갱신·generation 분리 | consumer-reference/connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in; 영상 생성·범위 증명 아님 |
| S10-C424 | 초기 요청 SQL·JSONL 복구 | consumer-reference/connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in; 영상 생성·범위 증명 아님 |
| S10-C425 | 초기 요청 checkpoint 복구 | consumer-reference/connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in; 영상 생성·범위 증명 아님 |

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-C501 | H264 실제 파일 시각 측정 | 실제 파일 측정 단기 | S11 판정 | S11 판정 | 이번 비대상 | 제품 UI 없음; 파생 기능 PASS 아님 |
| S10-C502 | 비영점 원본 시각 측정 | 실제 파일 측정 단기 | S11 판정 | S11 판정 | 이번 비대상 | 제품 UI 없음; 파생 기능 PASS 아님 |
| S10-C503 | 정상 segment 분할 측정 | 실제 파일 측정 단기 | S11 판정 | S11 판정 | 이번 비대상 | 제품 UI 없음; 파생 기능 PASS 아님 |
| S10-C504 | B-frame decode preroll 측정 | 실제 파일 측정 단기 | S11 판정 | S11 판정 | 이번 비대상 | 제품 UI 없음; 파생 기능 PASS 아님 |
| S10-C505 | 비영점 B-frame 시각 측정 | 실제 파일 측정 단기 | S11 판정 | S11 판정 | 이번 비대상 | 제품 UI 없음; 파생 기능 PASS 아님 |
| S10-C506 | 분수 frame rate 시각 측정 | 실제 파일 측정 단기 | S11 판정 | S11 판정 | 이번 비대상 | 제품 UI 없음; 파생 기능 PASS 아님 |
| S10-C507 | 시계 역행과 미디어 시각 분리 | 실제 파일 측정 단기 | S11 판정 | S11 판정 | 이번 비대상 | 제품 UI 없음; 파생 기능 PASS 아님 |
| S10-C508 | PTS 초기화 epoch 분리 | 실제 파일 측정 단기 | S11 판정 | S11 판정 | 이번 비대상 | 제품 UI 없음; 파생 기능 PASS 아님 |

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-C401 | 관측·참조 원자 저장 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C402 | 쌍 identity 불일치 거부 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C403 | 동일 원본 재전달·event 병합 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C404 | 다른 원본 동일PTS 구분 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C405 | SQL·JSONL·checkpoint 쌍 복구 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C406 | 실제 OnResult 원본 참조 저장 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C407 | OnEvent 강제 표본 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C408 | 종료track 과거참조 보존 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C409 | 종료track 참조부재 unknown | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C410 | sampling·queue·StopAndDrain 회귀 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C411 | exact·미색인 복수 후보 보존 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C412 | nearest/ambiguous/unavailable 미승격 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C413 | UTC unknown·삭제 상태 재판정 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C414 | 실제 TryResolve 요청참조 저장 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C415 | event 재전달·확장·세대 구분 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C416 | source/channel 충돌 거부 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C417 | 같은 원본 미디어 교집합 우선 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |
| S10-C418 | 공개 결과·구형 fallback 불변 | consumer-connection focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 opt-in: 신규 UI 없음 |


| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-C341 | 계약 왕복 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C342 | unknown/중복 필드 거부 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C343 | ID·종류·소유자 제약 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C344 | 품질·원본 nullable 조합 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C345 | 원본 수치·track 경계 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C346 | event 요청·시간축 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C347 | observation 요청 금지 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C348 | 요청 음수·역전·padding | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C349 | 미지원 schema 거부 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C350 | 실제 원장 저장·조회 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C351 | 동일 참조 멱등 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C352 | 동일 ID 충돌 거부 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C353 | opt-in·미open 거부 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C354 | SQL·JSONL 재시작 동등 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C355 | checkpoint 참조 보존 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |
| S10-C356 | 손상·충돌 replay 선차단 | consumer-reference focused | S11 판정 | S11 판정 | 이번 비대상 | 내부 저장: UI 없어야 정상 |


| 기능 ID | 합격 기준 | 안정화 | 30분 | 120분 | UI 풀테스트 |
| --- | --- | --- | --- | --- | --- |
| C323-A | 거부 결과가 tuple/last/완전성을 바꾸지 않음 | write-boundaries 단위 + writer 통합 | S11 | S11 | 신규 UI 비대상 |
| C323-B | 성공 결과 원본 tuple·last 반영 | write-boundaries 단위 + writer 통합 | S11 | S11 | 신규 UI 비대상 |
| C323-C | 4096 이후 성공/실패 상태 전이 | write-boundaries 단위 + writer 통합 | S11 | S11 | 신규 UI 비대상 |
| C334-A | validate→publish→commit→clear 순서 | write-boundaries 단위 + ready 통합 | S11 | S11 | 신규 UI 비대상 |
| C334-B | validate 실패 후 다음 단계 차단 | write-boundaries 단위 + ready 통합 | S11 | S11 | 신규 UI 비대상 |
| C334-C | publish 실패 후 다음 단계 차단 | write-boundaries 단위 + ready 통합 | S11 | S11 | 신규 UI 비대상 |
| C334-D | commit 실패 후 ready/final 보존 | write-boundaries 단위 + ready 통합 | S11 | S11 | 신규 UI 비대상 |
| C334-E | clear 실패 결과 반환 | write-boundaries 단위 + ready 통합 | S11 | S11 | 신규 UI 비대상 |

C323/C334의 이전 호출 주입 계획은 내부 단위+실제 통합 방식으로 대체 승인됐다. 상세 이력은 중앙 기록을 따른다.

## S10 3C-3B 실제 writer·ready 결박

| 기능 ID | 기능·합격 기준 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-C321 | 실제 writer 수락 결박: H264/VP8 실제 encode→writer→decode 후 bound segment와 generation/order/track/ordinal/원본PTS 일치 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C322 | 미수락 입력 제외: keyframe 대기·다른 track·빈 payload·동일 ordinal replay가 binding에 들어가지 않음 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C323 | push 실패 제외: 내부 수락 함수의 거부 결과 불변과 실제 GST_FLOW_OK 이후 연결 확인; 호출 주입은 폐기 | 내부 C323-A~C + 실제 synthetic writer 통합 | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C324 | 4096 색인 상한: 실제 writer 4096/4097 이상 수락에서 prefix4096 유지·last 갱신·영상 지속·tail unknown | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C325 | 정상 분할: 같은 epoch의 여러 segment가 각각 자기 수락 tuple만 보존하고 영속 순서를 유지 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C326 | 세대 전환·재시작: source generation/order와 media epoch를 독립 보존, 재시작 조회·다른 세대 혼입 차단 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C327 | B-frame 원본PTS: decode 순서 증가와 PTS 재정렬에서 원본PTS/ordinal 보존·UTC unknown 의미 유지 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C328 | ready3 엄격 계약: binding 필수·extra/mixed/null/schema/identity 오류 거부, 기존 ready1/2 직렬화 유지 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C329 | ready 버전별 상한: version1/2 1MiB, version3 2MiB 상한을 읽기·쓰기 양쪽에서 확인 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C330 | partial-only 복구: 실제 미디어 ready3+partial만 있는 중단 상태에서 segment와 binding 한꺼번에 복구 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C331 | two-links 복구: publish 중 partial/final 동일 inode 2links 상태 복구 및 exact binding 유지 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C332 | final-only 복구: publish 뒤 commit 전 final+ready 상태에서 bound catalog 복구 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C333 | committed-ready 복구: bound commit 뒤 ready 잔존 시 멱등 복구, 중복 원장·상태 부활 없음 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C334 | commit 실패 보존: 내부 순서 함수에서 commit 실패 후 clear 미호출·ready/final 보존, 실제 ready 복구와 결합 | 내부 C334-A~E + 실제 synthetic ready 통합; OS 강제 실패 아님 | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C335 | prepublish 거부: 삭제·identity충돌·손상 미디어 또는 ticket이면 publish/소급등록 금지·원본 보존 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C336 | 기존 ready·소유권 회귀: ready1/2·nonce marker preserve·fd/no-follow/no-replace·hash/크기·정리 불변 | 실제 synthetic writer/ready focused | S11 판정 | writer 수명 변경: S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |

## S10 3C-3A 원본 수락 결박

| 기능 ID | 기능·합격 기준 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-C301 | 결박 schema 왕복: 고정 field 집합·sample tuple·nullable 없는 값의 JSON 왕복 및 잘못된 schema/type/추가 field 거부 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C302 | 식별·ordinal 검증: 빈/잘못된 ID, 0 generation/order/ordinal, 중복·역전 ordinal 거부 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C303 | PTS 재정렬 보존: 증가 ordinal의 중복·감소 PTS를 허용하고 임의 정렬·새 epoch 생성 없음 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C304 | 미디어 범위·timebase: 정수 유리수 변환과 닫힌 media 범위 검증; 비정수·overflow·범위 밖 거부 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C305 | 색인 상한·미색인 꼬리: 4096 prefix 상한, complete/last/reason 정합성 및 초과·허위 truncated 거부 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C306 | 단일 bound mutation: segment와 binding을 한 envelope로 append/replay하고 두 부분을 함께 투영 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C307 | source·저장 identity 결박: source/channel/store/segment/media_epoch 불일치 거부; source_generation과 epoch는 독립 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C308 | 불변·멱등: 동일 bound payload 복구만 수용; 다른 payload·mutation 충돌 거부 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C309 | 소급·다운그레이드 금지: 기존 unbound V2에 binding 추가 및 bound ID의 unbound 복구 거부 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C310 | 정확한 원본 tuple 조회: generation/order/track/ordinal/PTS 전부 일치한 수락 후보만 반환 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C311 | 미색인·실제 부재 구분: prefix 내부 누락과 last 초과는 none; truncated tail만 unknown; 범위 추정 exact 금지 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C312 | 복수 segment 후보: 같은 원본이 여러 segment에 수락됐으면 모든 후보·영속 순서 보존 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C313 | 삭제·corrupt·pending 차단: 상태 변경 뒤 원본 위치 조회/재수용 차단, 동일 옛 mutation replay로 부활 없음 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C314 | 채널·조회 오류 경계: 다른 source/channel 혼입 금지, invalid/null/미open 조회 거부·output 초기화 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C315 | SQL·JSONL 재시작 동등: binding JSON projection·재시작·fallback 원본 후보/unknown 상태 동일 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C316 | checkpoint 보존: managed checkpoint 및 재시작에서 원본 tuple·완전성·ID·상태 보존 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C317 | 손상 원장 선차단: bound record 손상·truncated/unsupported·duplicate envelope 충돌 시 부분 공개 금지 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C318 | 예약·옵트인 경계: bound record opt-in·예약 tuple·store 결박 및 예약 소급/ID 재사용 거부 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C319 | 기존 segment·조회 불변: segmentV2 직렬화·UTC mapping 및 query journal/hold 무변경; unbound 위치 조회 유지 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C320 | 실제 finalize 수락 경계: 실제 소유 파일 경로를 사용하는 새 catalog finalize/recover API, wrong path·missing·기존 ID 거부 | 격리 source-binding focused | S11 판정 | 실제 생산/수명 연결 후 S11 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |

## S10 3C-2 공통 구간 해석

| 기능 ID | 기능·합격 기준 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-C201 | 미디어 구간 mapping 경계: 한 segment의 여러 mapping을 query 범위로 잘라 별도 조각으로 보존 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C202 | unknown UTC의 미디어 위치: 닫힌 unknown mapping은 미디어 범위를 보존하며 UTC를 만들지 않음 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C203 | 미디어 범위 밖: query 중 segment 앞뒤 부분은 미포함으로 남김 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C204 | 미확정 끝: 열린 mapping 끝을 query 끝까지 확정 coverage로 확장하지 않음 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C205 | UTC 중첩 mapping: 같은 파일의 역행·중첩 mapping 후보를 전부 보존 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C206 | 저장소 경계·결정 순서: 두 catalog 각각 store 보존, 동일 store 다중 파일/order 정렬, cross-store 원장 혼입 거부 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C207 | 정상 segment 분할: 같은 epoch라도 물리 segment 경계를 보존하고 자동 결합하지 않음 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C208 | 반열린 구간 경계: 빈·역전 입력 거부와 인접 끝점 비중복 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C209 | 유리수·비정수 경계: 정확한 timebase 변환; 비정수 끝은 반올림 없이 미확정 후보로 보존 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C210 | 정수 범위 안전성: 극단 PTS/UTC/timebase 곱셈에서 overflow나 임의 clamp 없음 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C211 | UTC 공백·unplaced 구분: known UTC coverage gap과 UTC를 알 수 없는 media 후보를 별도 보존 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C212 | 입력 오류 초기화: 잘못된 ID·null output·미개방 catalog 거부 시 이전 결과 잔존 없음 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C213 | 삭제·채널 경계: 삭제된 ID와 다른 채널의 segment를 잘못 연결하지 않음 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C214 | 재시작 SQL·JSONL 동등: 동일 원장 재시작의 모든 구간·후보·품질 일치 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C215 | 원본 mapping·조회 불변: 원본 provenance/uncertainty/reason 및 mapping 범위 유지; journal·hold 무변경 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C216 | unknown 채널 격리: 타 채널 unknown 및 pending/corrupt segment를 현재 범위 결과에 섞지 않음 | 격리 range focused | S11 판정 | 이번 읽기 전용 단위 미진행 | 이번 비대상 | 비대상: 신규 UI 없음 |

## S10 3C-1 원본·분석 연관

| 기능 ID | 기능·합격 기준 | 안정화 | 30분 | 120분 | UI 풀테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-C101 | 유일 timestamp 연관: 단일 유효 입력의 generation/order/ordinal/track/원본 PTS 보존; 프레임 고유성 아님 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C102 | 최근접 추정 분리: 기존 숫자 PTS 선택은 유지하되 correlation은 nearest이며 확정 참조 없음 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C103 | 중복 timestamp 모호성: 동일 decoder PTS에 다른 관측이 있으면 ambiguous; 임의 최신 선택 금지 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C104 | 원본 미관측: observation 부재·빈 generation·0 order/ordinal이면 unavailable | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C105 | 출력 PTS 부재: 없는 출력 timestamp를 유효 0으로 취급하지 않음 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C106 | 원본 PTS 부재·범위: 없는 원본 PTS·표현 범위 초과값은 확정 연관 불가; 유효0은 보존 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C107 | bounded 이력: 상한 밖 과거 입력은 unavailable; 무한 증가 없음 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C108 | 충돌·동일 입력 재전달: 동일 observation 재전달과 충돌 metadata를 구분; conflicting duplicate는 모호 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C109 | 세대·track 분리: timestamp가 같아도 다른 generation/track 관측을 합치지 않음 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C110 | 자체 영상 실제 decoder: 자체 생성 영상의 callback correlation과 기존 PTS·영상 frame 전달 확인 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C111 | 실제 manager 전달: SharedStream→decoder→queue→AnalysisResult의 correlation 원문 유지 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-C112 | 미관측 입력 기존 동작: 원본 관측 없는 입력의 기존 영상·숫자PTS 동작 및 public payload 유지 | 격리 focused/runtime | S11 판정 | 최종 diff 기준 판정 | 이번 비대상 | 비대상: 신규 UI 없음 |


## S10 후속 3B 보존·재생 보호

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-B01 | UTC 조작 없는 삭제 표식: V2 불변 segment의 직렬화·파싱 원문 일치, V1 UTC range 혼입 없음 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B02 | 상태 원장 엄격성: 잘못된 payload/entity/충돌 중복 거부 및 원문 보존 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B03 | 불변 metadata와 상태 분리: pending/corrupt/deleted 전이 후 원본 finalized payload 불변 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B04 | 부활 차단: 잘못된 전이·finalize 재시도로 정상 상태 복원 금지 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B05 | 체크포인트·재시작: overlay/tombstone·SQLite/JSONL 동일 상태 복원 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B06 | 영속 용량 삭제 순서: UTC 후퇴에도 order_sequence 순 삭제 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B07 | 혼재 순서 명시: legacy/여러 store는 결정적 별도 순서, 실제 시간 순서 주장 금지 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B08 | 보수적 기간 만료: 모든 known 매핑의 끝+uncertainty 최댓값을 ms 상향 변환 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B09 | 기간 미확정 분리: unknown/overflow이면 age 불가·capacity 가능 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B10 | 등급·reserve 분리: continuous/event quota와 disk reserve 경계 유지 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B11 | pin·hold 보호: 보호된 ID 삭제/손상 전이 거부 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B12 | 상태별 용량 계수: pending/corrupt byte 집계 유지·자동 삭제 제외 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B13 | 내구 삭제 순서: pending fsync 후 unlink, unlink 후 tombstone | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B14 | 중단 삭제 복구: pending 재시작·missing file 재시도 후 부활 없음 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B15 | 손상 수동 정리: corrupt는 explicit manual-corrupt-cleanup만 허용 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B16 | UTC unknown 파일 재생: 정상 continuous 파일 fd 제공 및 실제 hold 확인 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B17 | 재생 identity 경계: wrong channel/event provenance 부재/fallback 충돌 거부 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B18 | 경로·누락 거부: missing/symlink/hardlink 재생 거부와 hold 반환 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B19 | 동일 크기 손상 검출: SHA 불일치·컨테이너 오류 거부와 hold 반환 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B20 | 삭제·재생 경쟁: 한쪽만 안전하게 성공, fd 종료 뒤 hold 반환 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B21 | borrowed fd 검사: caller 소유권 유지·검사 전후 파일 변화 감지 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B22 | GST 미지원 경계: GStreamer 없는 build는 새 재생 Unavailable | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |
| S10-B23 | 기존 저장 port 경계: V2 삭제 미지원 port는 명시 거부 | 보존·재생 focused | S11 최종 판정 | 녹화 수명 변경: S11 범위 확정 후 | 이번 비대상 | 비대상: 신규 UI 없음 |

## S10 후속 3A 내부 위치 해석

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-LOC01 | 정확 미디어 위치: segment·epoch·PTS·timebase·mapping 원문 보존 | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC02 | UTC 불명확 미디어 위치: 범위가 입증된 exact 위치는 Single+has_unknown; 열린 tail은 Unknown | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC03 | 서로 다른 파일의 UTC 중첩: 후보 두 개를 Multiple로 보존 | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC04 | 한 파일의 서로 다른 UTC 매핑: mapping ID가 다른 후보를 병합하지 않음 | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC05 | 점 조회 반개구간: start 포함/end 제외; 구간 밖은 None | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC06 | 알 수 없는 UTC: unknown 매핑과 열린 끝을 외삽하지 않음 | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC07 | 알려진 후보와 미확정 공존: 후보를 보존하고 has_unknown으로 불완전성 표시 | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC08 | 다른 timebase 정확 변환: 분모가 ns가 아닌 PTS를 checked rational로 보존 | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC09 | 정수로 표현 불가능한 위치: 반올림하지 않고 Unknown | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC10 | 산술 극값: int64 경계 차이·곱셈·최종 위치 overflow 거부 | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC11 | 삭제 ID의 channel 경계: 동일 channel exact ID만 Deleted; 다른 channel은 None | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC12 | 잘못된 입력: null 결과·잘못된 ID/channel 및 미open 거부, 상태 변경 없음 | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC13 | 재시작/저장 모드 일치: JSONL/SQLite 재open 결과의 ID·매핑·순서 일치 | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |
| S10-LOC14 | 읽기 전용 경계: 파일 부재와 무관한 metadata 해석; 원장/hold 불변 | 위치 해석 focused | 이번 비대상 | 이번 비대상: 읽기 내부 단위 | 비대상 | 비대상: UI 없어야 정상 |

## S10 외부 STUN 차단 검증 준비

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-ISO01 | 중앙 S10 외부 STUN 차단 재검증의 개별 정의 | 단위/동일 미디어 회귀 | 비대상: 검증 준비만 변경 | 비대상: 제품/바이너리 미변경 | 비대상 | 비대상: UI 없어야 정상 |
| S10-ISO02 | 중앙 S10 외부 STUN 차단 재검증의 개별 정의 | 단위/동일 미디어 회귀 | 비대상: 검증 준비만 변경 | 비대상: 제품/바이너리 미변경 | 비대상 | 비대상: UI 없어야 정상 |
| S10-ISO03 | 중앙 S10 외부 STUN 차단 재검증의 개별 정의 | 단위/동일 미디어 회귀 | 비대상: 검증 준비만 변경 | 비대상: 제품/바이너리 미변경 | 비대상 | 비대상: UI 없어야 정상 |
| S10-ISO04 | 중앙 S10 외부 STUN 차단 재검증의 개별 정의 | 단위/동일 미디어 회귀 | 비대상: 검증 준비만 변경 | 비대상: 제품/바이너리 미변경 | 비대상 | 비대상: UI 없어야 정상 |
| S10-ISO05 | 중앙 S10 외부 STUN 차단 재검증의 개별 정의 | 단위/동일 미디어 회귀 | 비대상: 검증 준비만 변경 | 비대상: 제품/바이너리 미변경 | 비대상 | 비대상: UI 없어야 정상 |
| S10-ISO06 | 중앙 S10 외부 STUN 차단 재검증의 개별 정의 | 단위/동일 미디어 회귀 | 비대상: 검증 준비만 변경 | 비대상: 제품/바이너리 미변경 | 비대상 | 비대상: UI 없어야 정상 |
| S10-ISO07 | 중앙 S10 외부 STUN 차단 재검증의 개별 정의 | 단위/동일 미디어 회귀 | 비대상: 검증 준비만 변경 | 비대상: 제품/바이너리 미변경 | 비대상 | 비대상: UI 없어야 정상 |
| S10-ISO08 | 중앙 S10 외부 STUN 차단 재검증의 개별 정의 | 단위/동일 미디어 회귀 | 비대상: 검증 준비만 변경 | 비대상: 제품/바이너리 미변경 | 비대상 | 비대상: UI 없어야 정상 |
| S10-ISO09 | 중앙 S10 외부 STUN 차단 재검증의 개별 정의 | 단위/동일 미디어 회귀 | 비대상: 검증 준비만 변경 | 비대상: 제품/바이너리 미변경 | 비대상 | 비대상: UI 없어야 정상 |
| S10-ISO10 | 중앙 S10 외부 STUN 차단 재검증의 개별 정의 | 단위/동일 미디어 회귀 | 비대상: 검증 준비만 변경 | 비대상: 제품/바이너리 미변경 | 비대상 | 비대상: UI 없어야 정상 |

## S10 후속 2번 입력·writer 연결

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-INPUT01 | 원본 timestamp 부재·유효 0·uint64 범위; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-INPUT02 | SEGMENT/buffer 직렬 세대 결박; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-INPUT03 | DISCONT 단독 연속성 유지; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-INPUT04 | 관측기 새 수명 세대 분리; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-INPUT05 | cache 복사 관측 보존; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-INPUT06 | PTS 재정렬 입력 불변; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-INPUT07 | clock 짝 읽기 provenance; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-INPUT08 | SEGMENT 재전달 멱등성; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-INPUT09 | 중복 설치와 BUFFER_LIST; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-INPUT10 | 동일 buffer 다중 pad·재전달; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-WR01 | 정상 미디어 분할·관리 저장; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-WR02 | UTC 중간 후퇴; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-WR03 | UTC keyframe 경계 후퇴; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-WR04 | UTC 전진; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-WR05 | PTS 재정렬·중복; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-WR06 | 원본 세대 변경·재시작; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-WR07 | 재전달·queue 처리 지연; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-WR08 | duration 부재·overflow·관측 부재; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |
| S10-WR09 | 매핑 예산·저장 상한·복구; 중앙 사전등록의 직접 oracle | 입력/writer focused | S11 최종 판정 | source/media 변경으로 S11 대상, 이번 미실행 | 이번 비대상 | 비대상: UI 없어야 정상 |

## S10 저장소 활성화 선행 1C

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-SC01 | 실제 반복 이벤트 fixture 유효성 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC02 | 예약의 전체 원장 읽기 제거 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC03 | 관리 V2 후보의 전체 재생 제거 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC04 | 이전 이벤트 payload 크기 감소 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC05 | 최종 이벤트와 모든 원장 ID 보존 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC06 | 멱등 checkpoint와 V2 보존 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC07 | raw checkpoint 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC08 | receipt 재시도·직접 생성 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC09 | SQLite·JSONL 재시작 동등성 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC10 | stage prefix 복구 선행 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC11 | 불일치 stage 보존·poison | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC12 | 첫 ID 수용 순서 보존 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC13 | 암호 비활성 raw 유지 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC14 | 암호 비활성 checkpoint 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC15 | 암호 비활성 receipt open 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC16 | 누적 증가량 자동 checkpoint | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC17 | checkpoint 전후 hold·삭제·관측 보존과 두 모드 재시작 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC18 | 쓰기·파일동기화·rename·디렉터리동기화 오류 후 poison과 재시작 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC19 | 손상·미지원·ID 충돌 원장 원문 보존 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC20 | raw catalog의 receipt 투영 선행 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SC21 | poison 상태에서 hold 쓰기 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |

## S10 저장소 활성화 선행 1B

S10-SB07: SQLite -wal/-shm/-journal의 symlink·hardlink 각각 사전거부(6개); 안정화=catalog focused, 30분/120분/UI=비대상, UI 없어야 정상. 중앙에 실행 전 개별6행 등록.

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-SB01 | 두 번째 관리 catalog 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SB02 | 실패 catalog의 원장·hold 변경 차단 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SB03 | 연결 중 무소유 append 차단·예약 허용 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SB04 | catalog 파괴 뒤 소유권 반환 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SB05 | 안전하지 않은 관리 옵션 거부: outside | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SB05 | 안전하지 않은 관리 옵션 거부: dotdot | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SB05 | 안전하지 않은 관리 옵션 거부: media-symlink | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SB05 | 안전하지 않은 관리 옵션 거부: sqlite-symlink | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SB05 | 안전하지 않은 관리 옵션 거부: sqlite-hardlink | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SB05 | 안전하지 않은 관리 옵션 거부: disabled | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SB06 | 실패 연결 해제·poison journal 새 수명 재open | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |

## S10 저장소 활성화 선행 1번

S10-SW12의 test-only `scripts/internal/recording_journal_fd_probe.h`는 journal TU 한정 실제 syscall 전달 관측이며 제품 빌드에는 포함하지 않는다.

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-SW11 | managed 미완결 tail 원문 보존 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SW12 | 복제 FD CLOEXEC와 exec 후 미상속 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |

실행 전 등록. 중앙 기록의 S10-SW01~10을 따른다. 원장 성장/실제 writer 연결 완료를 뜻하지 않는다.

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-SW01 | 빈 관리 root 초기화와 수명 lease | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SW02 | 동일 프로세스 중복 소유 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SW03 | 다른 프로세스 소유·fork 상속 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SW04 | 소유자 파괴 뒤 lease 반환 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SW05 | 관리 예약·추가·재생의 소유 FD | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SW06 | raw 관리 원장·구형 기본 경로 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SW07 | 비어 있지 않은 기존 root 무변환 보존 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SW08 | 부분 초기화 재시도 정확성 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SW09 | 링크·inode·marker 안전성 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-SW10 | 정확 root·V2 옵션 단일 catalog 연결 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |


## S10-3C 세그먼트 시간 저장·복구

실행 전 등록. 세부 입력과 기대값은 중앙 테스트 기록의 S10-M01~09 및 구현계획 S10-3C를 따른다.

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-M01 | V2 정수·출처·ID·순서 roundtrip | 해당 contracts/catalog/finalize focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-M02 | unknown null·사유·미확정 media 끝 보존 | 해당 contracts/catalog/finalize focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-M03 | mapping 미디어 전수·중복·인접성 검증 | 해당 contracts/catalog/finalize focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-M04 | strict 형식·정수·metadata 상한 | 해당 contracts/catalog/finalize focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-M05 | 기존 V1 golden 불변 | 해당 contracts/catalog/finalize focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-M10 | V2 scalar/mapping 직접 문자열 출력의 영속 canonical 바이트 동등성 | `recording_contract_smoke.cpp` / 기존 contracts focused | 비대상 | 비대상 | 비대상 | 비대상: 내부 직렬화 |
| S10-M11 | V2 serializer 단독 비용의 변경 전/후 비교 | `recording_contract_smoke.cpp --v2-benchmark <입력 corpus>` opt-in | 비대상 | 비대상 | 비대상 | 비대상: 내부 직렬화 |
| S10-M06 | 영속 예약과 finalize 결박 | 해당 contracts/catalog/finalize focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-M07 | journal/SQLite/JSONL 재시작 동등성 | 해당 contracts/catalog/finalize focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-M08 | ready 재시작과 멱등 정리 | 해당 contracts/catalog/finalize focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-M09 | 삭제·ID/매핑/경로 충돌 원본 보존 | 해당 contracts/catalog/finalize focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |

S10-M10은 변경 전 소스의 전체 출력 corpus와 독립 literal을 기준으로 ASCII/빈 문자열,
quote·backslash·slash·모든 control byte·NUL·UTF-8/원바이트, scalar/mapping 필드 순서,
숫자/nullable/codec, mapping 0/1/복수/256/257 및 1MiB 직전/경계/초과를 대조한다.
serializer가 출력할 수 있는 도메인 무효 입력과 validator/parser의 거부를 구분하고 실패 output 보존도 검사한다.
선택 인자 `--v2-corpus <새 파일>`은 전체 바이트·validity·parse 결과를 배타 생성한 길이-prefix corpus에 남긴다.
기존 소스로 먼저 확보한 corpus를 수정된 소스로 덮어쓰거나 새 결과로 기대값을 만들지 않는다.
직접 컴파일한 변경 소스의 링크 결속을 확인하며 Quote/Escape·codec·parser/validation·1MiB·admission은 불변이다.
classic locale만 직접 출력하고 nonclassic은 기존 Quote 경로를 유지하며, 특수 숫자 grouping locale의 바이트와 거부 결과도 대조한다.
Writer/Journal/Recovery의 영속 바이트 의존성을 검토하되 실행하지 않은 소비자 통합은 NOT_TESTED다.
Focused 동등성은 검색 p95·혼합 처리량·제품 메모리 PASS가 아니다.

S10-M11은 기존 Golden에서 고정한 scalar 중심, mapping 0/1/3/256, escape/UTF-8와
보존된 실제 V2 segment의 크기 중앙값 표본을 사용한다. mapping 0은 serializer 전용 무효 도메인이며
정상 parser 통과로 승격하지 않는다. 나머지는 측정 전에 canonical parse·입력 검증을 통과해야 한다.
입력은 길이-prefix (이름, parse 입력, 독립 기대 바이트) 7쌍으로 고정하고 1MiB 필드 상한,
정확한 이름·순서·EOF를 확인한다. 20회 warmup 후 각 400회(256 mappings는 100회)를 측정한다.
steady clock의 각 Serialize 호출만 측정하며 parse·입력 생성·검증·파일 I/O·출력·반환 문자열 소멸은 제외한다.
모든 warmup/측정 반환값의 길이·FNV-1a64와 전체 바이트를 기대값과 대조하며 저장 corpus는 SHA256으로 결속한다.
기존 default/Golden assertion은 그대로 유지한다. 입력 손상·바이트/hash 불일치·불완전 출력은 실패다.
HEAD 소스와 현재 소스를 같은 compiler/옵션/locale로 직접 컴파일하고 Runtime Archive는 사용하지 않는다.
외부 기존 감독으로 6쌍의 독립 프로세스를 B/C, C/B 교차 실행하며 단일 최솟값 대신 round별 중앙값,
평균·p95·범위와 대응 개선율을 보존한다. 순서·반복 누락, source/link 불일치, 감독·시간·출력·공간·cleanup 실패는
유효한 측정이 아니다. 기존 감독 한도 180초/1GiB RSS/512MiB workspace/2MiB 출력을 유지한다.
실제 실행 전에는 성능 미측정이며 clock 오버헤드·CPU 부하·hash 검증의 cache 영향·classic locale 제한을 명시한다.
할당 횟수와 전체 Search 개선량은 별도 계측 없이 추정하지 않는다. Golden/영속 회귀·Search gate를 대체하지 않는다.

## S10-3B 저장 계층 순서 예약

세부 입력·판정은 `release-test-records.md`의 S10-O01~10 사전등록과 구현계획 S10-3B를 따른다.
실제 writer 미연결 상태의 내부 저장 API이며 장시간/UI PASS를 대신하지 않는다.

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-O01 | 최초 번호·store 결박·payload 보존 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-O02 | 동일 예약 재시도 번호·원문 불변 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-O03 | 재시작 후 번호 재사용 없음 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-O04 | 네 ID 및 다른 mutation ID 충돌 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-O05 | 손상·미지원·tail·비정상 예약 거부 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-O06 | 양수·중복·정수 overflow 경계 보존 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-O07 | 프로세스 동시 발급 유일성·다음 번호 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-O08 | 일반 Append 우회 및 잘못된 입력 차단 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-O09 | inode·parent·symlink·hardlink 원본 보호 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S10-O10 | 기존 V1 segment·catalog 호환 | catalog focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |

## S09 장시간 실패 필드 진단

S09-LD02(실행 전 등록): 실제 H.264 writer에 4,034ms 후퇴한 UTC와 파일 반복 PTS를 입력하여 finalized 두 구간의 V1 유효성·파일 크기·입력 UTC 보존을 확인하고, 출력된 실제 메타데이터를 LongrunProgress가 `utc-progress`로 거부하는지 확인한다. 안정화 focused 대상, 30분/120분/UI 비대상(대체 PASS 불가). 호스트 시각 변경 없음.

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S09-LD01 | 기존 세그먼트 실패 기준 유지, 이유별 진단과 원문 경로/ID/임의 문자열 비노출 | recording_longrun_progress.test.mjs | 비대상 | 기존 LR02 실패 시 진단, 120분 PASS 대체 불가 | 비대상 | 비대상: UI 없어야 정상 |

## S09 종료 수명 LC01~06 실행 전 등록

실제 Registry/SharedStream/SessionManager와 barrier SourceWorker만 사용한다. 명령은 `bash scripts/internal/verify_stream_shutdown_lifecycle.sh`이며 각 시나리오는 제한된 별도 프로세스로 실행한다. LC01~04는 기존 소멸자의 stop/drain/cancel 누락이 예상 RED이고 LC05~06은 기존 grace/lease 회귀다. 실제 GStreamer/app/장시간 종료의 PASS를 대체하지 않는다.

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S09-LC01 | worker strong 참조가 있어도 registry 종료 전에 Stop/join 완료 | shutdown focused | 후속 승인 범위 | 후속 승인 범위 | 비대상 | 비대상: UI 없어야 정상 |
| S09-LC02 | 모든 stream 참조를 전체 worker Stop 완료까지 유지 | shutdown focused | 후속 승인 범위 | 후속 승인 범위 | 비대상 | 비대상: UI 없어야 정상 |
| S09-LC03 | 실행 중 idle callback을 manager 소멸자가 drain | shutdown focused | 후속 승인 범위 | 후속 승인 범위 | 비대상 | 비대상: UI 없어야 정상 |
| S09-LC04 | 종료 시 pending idle 예약 취소 | shutdown focused | 후속 승인 범위 | 후속 승인 범위 | 비대상 | 비대상: UI 없어야 정상 |
| S09-LC05 | 정상 grace 이후 idle stream 및 resource 해제 | shutdown focused | 후속 승인 범위 | 후속 승인 범위 | 비대상 | 비대상: UI 없어야 정상 |
| S09-LC06 | grace 중 lease 재획득은 stream 유지 | shutdown focused | 후속 승인 범위 | 후속 승인 범위 | 비대상 | 비대상: UI 없어야 정상 |

## S09 운영 요청 최소 진단 SD01~08

개별 정의와 실행 전 등록은 `release-test-records.md`의 S09 서버 요청 경계 최소 계측 절을 따른다. 다음은 그 정의의 inventory 매핑이며 새 PASS 판정이 아니다. 진단은 기본-off이고 두 GET의 고정 route·로컬 ID·elapsed·phase·전송 결과만 출력한다.

| 기능 ID | 동작·PASS 기준 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 | UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| S09-SD01 | 정확한 opt-in만 허용, 비대상 출력0 | focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S09-SD02 | 두 GET enum·ID·phase·elapsed 보존 | focused/integration | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S09-SD03 | query/header/body/원문URL 비노출 | focused/integration | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S09-SD04 | sink 예외 비전파 | focused | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S09-SD05 | send bool 보존·재시도 없음 | focused 및 실제 연결 검토 | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S09-SD06 | 실제 서버 opt-in 진단 연결 | loopback integration | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S09-SD07 | 기본-off 진단0·HTTP 계약 유지 | loopback integration | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| S09-SD08 | 정상 종료·PID/포트/temp 정리 | loopback integration | 비대상 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |

S09 사전등록 절의 실행 승인·미실행 표기는 등록 당시 이력이다. 현재 사용자 승인과
실행 결과는 구현 계획의 Task9 판정표 및 `release-test-records.md`를 따른다.
이 inventory의 기능·검증 기준은 유지하며 과거 승인 제한을 현재 상태로 재해석하지 않는다.

## S09 PE05 PATH 문자열 전수 경계 사전등록

sentinel 실행 존재만으로 PATH 우선순위 보존을 증명하지 않는다. main 직전 설정한 PATH와 predev integrated/initial/refresh 및 test_all run_step에서 sentinel이 읽은 PATH 문자열의 exact 동일성을 추가 확인한다. 기존 로그인셸 코드를 잠시 복원하여 예상 RED를 확인하고 같은3곳 nonlogin fix 후 최종 회귀한다. 호스트profile 변경 없음, 승인 focused 범위만 실행한다.

## S09 PE 로그인 셸 제거 사전등록

PE01 실제 predev run_step의 integrated·initial report 및 refresh에서 PATH앞 sentinel 선택 보존, PE02 실제 test_all run_step PATH보존, PE03 양 경계 BASH_ENV표식 미실행, PE04 기존133개 args/exit/quoting/report 회귀. 기존 fixture main 직전에서만 PATH와 BASH_ENV를 설정하여 호스트profile은 변경하지 않는다. 실제 source 함수 실행, 느린 서버 경계는 기존 stub 유지. 예상 RED는 로그인 셸 PATH 재정의로 sentinel 미실행 또는 BASH_ENV표식 실행. 안정화 focused 대상,30/120/UI 비대체. 명령 `node scripts/internal/recording_predev_failfast.test.mjs`, 이후 `bash -n scripts/internal/verify_predev_stability.sh scripts/internal/test_all.sh` 및 diffcheck. 실제 서버/predev120/커밋/푸시 금지.

## S09 PH15 보존 전용 경로 경계 사전등록

PH15: 같은 bytes/SHA의 `scripts/current.mjs`를 예외로 등록해도 실제 verifier exit1이어야 한다. 현재 예외 경로가 보존 디렉터리로 제한되지 않아 exit0인 예상 RED를 먼저 확인한다. 안정화 focused 대상이며 30/120/UI를 대체하지 않는다. 기존14개 유지, 제품 실행코드에 예외를 확장하지 않는다.

## S09 PH 보존 헤더 예외 사전등록

`recording_preserved_header.test.mjs`는 실제 verifier와 의존 파일을 임시 최소 repo에 복사해 실행한다. 역사6개 원본은 읽기만 하고 fixture 복사본만 변경한다. 예상 RED: PH01 exact6 바이트 일치인데 헤더 누락으로 exit1; 요구 exit0. 사후 오류를 RED로 바꾸지 않는다. 예외는 동결6개 헤더에만 적용하며 영어 검사는 유지한다.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| S09-PH01 | 정확6개 바이트 일치 헤더 면제 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH02 | 한 바이트 변경 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH03 | 정상 헤더 추가에도 해시 변경 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH04 | 미등록 헤더 누락 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH05 | 일치 해시여도 영어 주석 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH06 | 등록 파일 삭제 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH07 | 중복 경로 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH08 | 잘못된 해시 형식 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH09 | 경로 이탈 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH10 | 파일 심링크 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH11 | 상위 디렉터리 심링크 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH12 | 한글 사유 누락 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH13 | 비정규 경로 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |
| S09-PH14 | 예외 배열 형식 오류 거부 | 실제 verifier fixture | 비대체 | 준비 blocker 검사만 | 비대상 |

승인 명령: `node scripts/internal/recording_preserved_header.test.mjs --red`, 동일 무인자 GREEN, `./server.sh verify-code-comments`, `./server.sh verify-script-inventory`, `git diff --check`. cleanup 크기/부재와 모든 결과 보존. 서버/장시간/커밋/푸시 금지.

## S09 IR 내부 report-smoke 현재 범위 사전등록

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-IR01 | actual test_all report 직전 현재 부분 JSON 생성·한개만 render, 완료문구 없음 | 실제 shell seam TDD | 비대체 | 실행준비만 | 비대상 |
| S09-IR02 | 최종 JSON에 새 카운터/elapsed 반영, schema/logDir quote 보존 | 기존 print_summary 실제실행 | 비대체 | 실행준비만 | 비대상 |
| S09-IR03 | 특수 LOG_DIR/decoy제외·보고서 실패 및 첫실패 전파 | 실제 Python renderer/controlled failure | 비대체 | 실행준비만 | 비대상 |
| S09-IR04 | rendered 부분5/0·최종실패0/1 또는5/1 및status 정확, exactschema counts 누락/문자열/bool/음수 fail·'-'(0치환금지), 기존generic/event/predev/unknown-schema 불변 | actual Python renderer TDD | 비대체 | 실행준비만 | 비대상 |

예상 RED는 현 test_all report argv가 현재 LOG_DIR/test-summary.json 한개가 아닌 것과 조기 부분 JSON 부재다. 기존 PF/PR72개 회귀 포함, 실제 서버/장시간은 실행하지 않는다.

## S09 PD120 기존 predev 이번 실행 범위 사전등록

확정 명령 `./server.sh verify-predev --soak-minutes 120 --fail-fast`. 중앙 `S09 PD120 실제 predev 실행 사전등록`의 PD120-01~14, I01~21, 매반복 S01~05를 기존 정의에 연결한다. 새 제품기능이나 PASS 등록이 아니며 실제 child assertion/반복 전수는 실행 후 보존한다. main env와 cleanup 범위는 실행 전 확정 대상이다.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-PD120 | 기존 predev build/mainserver/integrated21/반복5/queue2/idle/stop/ports/report/cleanup exact 실행 | 선수 결과 별도 | 이번 미실행·비대체 | 기존 승인된120 사전등록, 실제 미실행 | Codex RuleUI 제외; UI풀테스트 별도 미실행 |

외부 TURN/LAN/RTSP/HTTP·HLS 미승인 제외. test_all 내부 report-summary 전체/tmp glob은 IR 보완으로 현재 부분 summary 한개만 읽도록 수정·seam 검증했다. 실제predev은 미실행이다. 녹화직접120/자원추세 정상 판정을 이번 predev으로 대체하지 않는다.

## S09 PR predev 보고서 입력 범위 사전등록

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-PR01 | 실제 initial/refresh 호출이 현재 SUMMARY_FILE 한개만 전달 | 기존 PF seam TDD | 실제 미실행·비대체 | 실제 미실행·비대체 | 비대상 |
| S09-PR02 | 공백/두 종류 따옴표/명령치환 문자가 argv 그대로 유지되고 실행되지 않음 | 실제 shell 경계 검사 | 비대체 | 비대체 | 비대상 |
| S09-PR03 | 실제 Python summarizer 출력에서 unrelated fixture 제외, initial/refresh 실패 기록과 exit 전파 | 임시 현재/무관 JSON 및 실패경계 | 비대체 | 비대체 | 비대상 |
| S09-PR04 | summary 이름의 [x]*?를 Python glob에서도 리터럴 처리, 매칭 decoy 제외 | 실제 Python renderer RED→GREEN | 비대체 | 비대체 | 비대상 |
| S09-PR05 | deprecated: 임시 Python formatter 실패경계 제거, Bash builtin 치환으로 단순화 | 62836 RED 이력 보존; 최종 PR04로 실제 renderer 검증 | 비대체 | 비대체 | 비대상 |

예상 RED: 현재 initial/refresh argv의 첫 입력이 현재 summary와 다르거나 glob인 검사 실패. 공통 summarizer/schema/step counts/기본 fail-fast 변경 없이 호출 입력만 보완한다. pretty report는 전수 증거표를 대체하지 않는다.

## S09 PF predev integrated fail-fast 전달 사전등록

기존 predev 실제 main/run_step을 테스트 전용 서버·네트워크 경계 stub과 실행한다. 예상 RED는 명시 `--fail-fast` 실행의 integrated child argv에서 옵션이 빠지는 assertion이다. 기본 cumulative 동작과 다른 옵션은 유지한다. 서버/장시간 검증이 아니라 실행 인자·실패 전파 계약 검사다.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-PF01 | 명시 fail-fast가 integrated child에 전달, 기본 실행에는 없음 | focused TDD 승인 | 실제 미실행·비대체 | 실제 미실행·비대체 | 비대상: UI 없어야 정상 |
| S09-PF02 | no-start/external/rules/VA/image/redaction 옵션 보존 | focused 실행 승인 | 비대체 | 비대체 | 비대상 |
| S09-PF03 | child 실패후 후속 case 차단·기본 cumulative 보존·cleanup | 실제 main 경계 및 기존 failure fixture | 비대체 | 비대체 | 비대상 |

## S09 SI 조건부 dispatch 인식 보완 사전등록

메인 session67480 `./server.sh verify-script-inventory` exit1/11pass1fail: documented commands unknown startup7refs. 초기 '문서오류' 설명은 정정한다. 실제 server.sh3067 조건부 --unit sh 및 기본 mjs 분기는 존재하고 파서가 누락했다. SI01 실제형태 조건부 두target RED, SI02 직선/alias/bash/node/ROOT_DIR 고정path, SI03 외부경로/python/주석/문자열가짜exec/다른case require혼입거부. 임의shell 전체파서 아님. 신규순수검사→동일목록검증만승인; startup/app/GST/auth/장시간실행금지.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-SI01 | 조건부startup두target | 순수TDD/목록검증 승인 | 비대상 | 비대상 | 비대상 |
| S09-SI02 | 직선·alias·고정canonical path | 순수검사 승인 | 비대상 | 비대상 | 비대상 |
| S09-SI03 | 가짜exec/외부path/다른case 거부 | 순수음성 승인 | 비대상 | 비대상 | 비대상 |

## S09 LR 실제 경로 구현 사전등록(실제 실행 금지)

TDD 스킬 적용. LR01 명시120분 CLI만 허용·오류temp전거부, LR02 bounded 증분 segment/삭제순서·각채널30초진전·중복/metadata오류거부, LR03 실제revision조회 후 quota128MiB/age3h 및 disable→snapshot→disabled restart→reenable 순서, LR04 PID별5초표본/10000상한/summary reviewRequired·duration증명분리. 예상 RED: parseLongrunArgs(['--duration-minutes','120'])가7200000을 반환하지 못하는 assertion; 이후 진전/삭제/정지 검증의 미구현 assertion. 순수 합성clock/행은 실제녹화PASS가 아니다. 실제앱/GST/build/auth/120분 금지.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-LR01 | 기간/unknown CLI temp전거부 | 순수·CLI음성 승인 | 비대체 | 실행도구 구현만, 실제미실행 | 비대상 |
| S09-LR02 | 두채널UTC진전/30초 watchdog/삭제상관/ID상한 | 순수단위 승인 | 비대체 | 직접120분 미실행 | 비대상 |
| S09-LR03 | 정상API revision·disable/restart/reenable·immutable/SHA | 순수계약만 승인 | 미실행 | 실제경로 미실행 | 비대상 |
| S09-LR04 | PID별표본/요약/실측duration·cleanup | 순수단위 승인 | 미실행 | 자원판정reviewRequired 유지 | 비대상 |


## S09 AP10-F seeded source 기대집합 보완 사전등록

실제 GET /ops/api/sources의 sources/sourceId를 초기 독립 기대집합으로 고정하고 성공 POST ID를 추적, 재시작 GET 목록과 exact 대조한다. status 응답 자체로 기대값을 만들지 않는다. 순수 helper 15case: seeded 초기집합, admin seeded 허용, 허용scope 필터, 무관scope빈집합, 누락/중복/잘못ID/권한외extra 거부, 목록형식거부, 초기중복거부, 재시작 동일/누락/extra, POST ID추가, 잘못scope거부. 예상 RED는 sourceRegistryIds가 빈집합을 반환하여 seeded 초기집합 assertion 실패. 실제 앱 재검증 아님.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-AP10-F | 독립 source 초기집합·POST 추적·재시작 exact 대조·scope 누락/중복/권한외 ID 거부 | 진행 대상: 순수15case 승인, 실제앱 재실행 금지 | 기존 필수영역 미실행 | 녹화직접 미실행 | 비대상: 검증기 내부 |

S09-LS03 사전보완: 테스트 check 밖 fixture 예외도 failed1/nonzero로전파하고 기존51case미완주도실패한다. 테스트전용 --fixture-error 음성실행으로비정상exit/본문비노출확인뒤51단위재실행. 안정화한정승인·실제서버/장시간/UI비대체.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-LS01 | PID/start 분리·first/last/max/delta/elapsed·warmup후2표본 미달null | 진행 대상: 순수단위 승인 | 도구준비만·실행미승인 | 도구준비만·실행미승인 | 비대상: UI 없어야 정상 |
| S09-LS02 | 필수값/시간/identity/cumulative 감소·10000표본/64그룹 상한거부 | 진행 대상: 순수음성단위 승인 | 미실행 | 미실행 | 비대상 |
| S09-LS03 | gap 실측표시·항상 resourceTrendPass false/reviewRequired true | 진행 대상: 결과한계단위 | 실제longrun대체불가 | 실제longrun대체불가 | 비대상 |

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-EQ01 | worker 최초기록 뒤 deadline전 동일event 원장 증가0 | 진행 대상: enqueue focused 승인 | 버전필수·이번 미실행 | retry영향, 이번 미실행 | 비대상: UI 없어야 정상 |
| S09-EQ02 | 여러 event 각각처리·고유ID/일정 보존 | 진행 대상: 동일 focused | 버전필수·이번 미실행 | 이번 미실행 | 비대상: UI 없어야 정상 |
| S09-EQ03 | watchdog/StopAndDrain/원 exit/temp부재 | 진행 대상: bridge-only 회귀 | 이번 미실행 | 이번 미실행 | 비대상: UI 없어야 정상 |

S09-EQ01~03 사전등록: 실제 Catalog+Bridge 고정clock/미해석PTS Pending으로 worker 최초 journal 기록을 확인한 뒤 retry deadline 이전 journal 증가0, 두 event 각각 최초처리·ID보존을 검증한다. Enqueue move 후 키 소실이면 retry 일정이 Refill로 당겨져 EQ01 예상 RED. 안정화: --enqueue-only RED/GREEN 및 --bridge-only 관련회귀 승인. 30/120/UI·실제app·외부/GST source 이번 미실행, UI 없어야 정상. bounded watchdog·temp bytes/부재 cleanup 포함.

S09-OBS 실제 실행 사전등록: 승인된 `./server.sh verify-v410-recording-foundation --app-observe` 단기1회에서 native collector compile, 실제 PID별 RSS/thread/FD/startIdentity, 7type·고유ID·UTF8 ID bytes, 동일 archive 새 PID 재시작과 cursor 연속성, 최종 backlog/partial0, 기존 AP 전수 및 프로세스/포트/root/registry/log cleanup을 확인한다. 안정화 진행 대상·이번1회 승인. 30분/UI 미승인 필수 blocker, 직접녹화120 미승인·기존 predev120 비대체. 자원 추세 PASS 또는 전체 S09 완료로 확대하지 않는다.

S09-OBS04 사전등록 보완: 정상 tick의 partial bytes 관측은 허용하지만 최종 close의 partial>0은 거부한다. 앱 종료 미확인/개별실패는 observationCompleted=false이며 실패정리 close(false)는 reader FD를 닫는다. 안정화 단위 승인; 30/120/UI 이번 미실행, UI 없어야 정상.

S09-OBS 사전등록: 5초currentPID collector+증분journal7type·고유mutation/entity ID합100k/UTF8합32MiB bound, 동일livePID start변경거부·새PID그룹분리, 최초journal미생성pending/최종미측정실패, 중복tick금지·stop in-flight대기·오류시앱cleanup유지. 안정화 신규순수/임시파일단위만이번승인, 실제app-observe/30/UI/direct120미승인·predev120비대체. UI없어야정상. 가짜collector 단위는실제녹화PASS아님.

S09-ALL 사전등록: 기본/--all credential guard→고정runtime→고정app-auth 순서, 실패후후속미실행, exitnull/nonzero·summary누락/실패·cleanup누락/실패거부, runtime환경5secret제거·app계승, 출력secret redaction을순수DI로검사한다. 안정화 신규단위+authhelper24회귀만승인. 30/UI버전필수미승인·120기존predev승인과직접녹화미승인분리, 이번모두미실행. UI없어야정상인검증기다.

## S09 증분 journal reader 사전등록

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-JR01 | LF완결행·빈파일·append·여러poll 무중복·consumed byte offset | 진행 대상: 신규단위 승인 | 버전필수·이번미실행 | 직접녹화120 미승인·reader준비만 | 비대상: UI 없어야 정상 |
| S09-JR02 | split UTF8·완성JSON noLF·tail repair 미소비재읽기 | 진행 대상 | 미진행: 단위경계 | 미진행: 단위경계 | 비대상 |
| S09-JR03 | chunk/poll/backlog/line 상한·초과오류 latch | 진행 대상 | 이번미실행 | 이번미실행 | 비대상 |
| S09-JR04 | 손상JSON/schema/type/기본필드 거부·7type 양성 | 진행 대상 | 미진행 | 미진행 | 비대상 |
| S09-JR05 | root containment·symlink·비일반파일·inode교체·prefixtruncate·close 오류 | 진행 대상 | 미진행 | 미진행 | 비대상 |
| S09-JR06 | 실제임시파일/FD 종료·bytes와부재cleanup | 진행 대상 | 이번미실행 | 이번미실행 | 비대상 |

S09-PM04 사전등록 보완: OS errno6개(EACCES/EPERM/ENOENT/ESRCH/EIO/0) 분류 양성·stage보존을 순수helper에서 검사. 실제Linux권한/PID재활용 재현은 미실행.

## S09 외부 PID collector 사전등록

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| S09-PM01 | 실제 별도 child PID/startIdentity와 유효 RSS/FD/thread 측정 | 진행 대상: collector focused 승인 | 진행 대상: 버전 필수·미승인 | 녹화 직접120 측정기 준비·실행 미승인 | 비대상: UI 없어야 정상 |
| S09-PM02 | child FD16개/thread3개/64MiB 페이지 접근 뒤 실제 증가, 해제 뒤 FD/thread 감소 | 진행 대상 | 실제 장시간 미실행 | 실제 장시간 미실행 | 비대상 |
| S09-PM03 | 종료 PID/잘못PID/누락/범위 초과는 null·validfalse·nonzero | 진행 대상 | 미진행: 단위 경계 | 미진행: 단위 경계 | 비대상 |
| S09-PM04 | 숫자·부분 stat/overflow/부분 FD read·포화 판별력 | 진행 대상: 순수 parser | 미진행 | 미진행 | 비대상 |
| S09-PM05 | child 완전종료·임시binary/root bytes 확인 및 부재 | 진행 대상 | 이번 미실행 | 이번 미실행 | 비대상 |

AP10-D/F 추가: 실제 timeline nonempty9101 전수(옛fallbackID 재표출 요구없음), 공유helper empty/타channel 거부·양성 및 coverage 한개누락 거부·전수양성. 안정화 helper 범위이며 실제auth 미실행.

AP10-F 추가 판별력: Cookie/cookie/Headers의 unauth 제거·Range/Content-Type 보존·중첩 secret 양순서 치환. AP10-D/E는 timeline admin/허용200·unauth401·다른channel/viewer/noops403, status unauth401까지 포함하며 실제auth는 아직 미실행이다.

S09 AP10 auth 구현 사전등록(실제auth 실행금지): AP10-A credential5개string≥12/서로다름·root/GST/app생성전거부; AP10-B setup/login/productionhash·재시작재로그인·메모리cookie; AP10-C 실제continuous/fallback/derived각admin+9101operator Range206 literal; AP10-D unauth401/9201operator media404·timeline403/viewer403/noops403·known/nonexistent응답동일; AP10-E status현재source scope필터·제한계정globalobservations없음·민감정보비노출; AP10-F 순수credential/cookie/redaction helper RED/GREEN 및일회격리cleanup. 안정화영역 구현/단위만이번승인, 실제auth는5env미설정으로미실행. 30/120/UI는기존영역판정유지·대체아님.

S09 AP08 원장진행 TDD 사전등록: AP07 완료 직후cursor/knownIDs 이후 신규9201 continuous Finalized distinct2개를 양수UTC/PTS·size·64lowerhex SHA·finalized_at_ms·시간진행으로 확인한다. 즉시tombstone된자료도 finalized→request→completed순서와실파일부재로검증하되 원장SHA를실파일재검사로표현하지 않는다. quota256복원후신규finalize와정상stop뒤살아있는파일size/SHA를별도확인한다. 단위 oldcursor/다른channel/중복ID/1개/invalidrange/size/sha/순서/Stop-old-only 거부, 실제형태두개즉시삭제인식 기대RED→GREEN. 기존AP08안정화영역이며 실제앱/장시간/UI는이번미실행.

S09 AP08 진단 사전등록: 기존 live-only/10초 predicate는 변경하지 않고 대기 직전·성공/실패 직후 quota PUT 이전offset부터9201 finalized/deletion_requested/completed 순서와 whitelist metadata를 보존한다. GET recordings/status의 해당channel enabled/active/storageBlocked/continuousBytes/quota를 수집하되 active는 subscriber존재이며 packet진행 증거가 아니다. 진단오류와 원래timeout을 모두 보존한다. 안정화 AP08 진단만이며 PASS 승격/장시간/UI 승인은 아니다.

S09 AP06/AP12 입력 보완 사전등록: 실제 retention snow/x264 quant0/keyint30/30fps/120frames는640×360으로 생성하고 sourcePOST 전에 실측96MiB 미만을 요구한다. root448MiB 선제감시/512MiB 한계·180초·합계64MiB초과/각segment64MiB미만/3개이상/15초 관측 기준은 그대로다. 과거1280×720 실패는 중앙기록 역사로 보존한다. 이번 실제 앱은 event→retention→동일archive restart 연속상태 검증 때문에 AP02/03도 재실행하며 별도 unit/build/장시간/UI 승인은 아니다.

S09 AP11 시간 대조 보완 사전등록: 실제 EventRecord 공통 `updateTime`을 응답 PTS의
밀리초 변환과 정확 비교한다. track-health 메타데이터에는 top-level pts가 없다는
producer 계약을 반영하며, 기본 event-record 메타데이터는 추가 pts 일치도 확인한다.
두 실제 schema의 양성, 잘못된 updateTime·알 수 없는 schema·누락 metadata 거부를
선택기 검사에 추가한다. 기존 old ID·rule·source·track·복수 ID 거부는 유지한다.
이는 기존 AP11 안정화 범위이며 제품·공개 schema 변경이나 장시간/UI 실행 승인이 아니다.

S09 AP03/AP11 선택 보강 사전등록: eventCase 전 durable ID 전수snapshot, 실제 tap dispatch의 rule/type/track 및 result sourceKey/PTS와 durable stream/channel·updateTime 및 metadata.ruleId tuple 일치, 최초응답 최소track 고정·고유ID 유일성. oldID update/wrongrule/tap/시간/track/복수ID 음성과 정확신규·동일ID 반복 양성을 `--event-selection-negative`로 검사한다. metadata는 위 두 실제 schema만 허용하고 기본 schema의 추가PTS 대조도 유지한다. AP03 새rule9102 전에 실제 latest PTS가 최신finalized.endPTS+750ms를 넘는지 확인하고 rollback/epoch변화는 오류로 보존한다. 기존 AP03/AP11의 안정화 영역 보강이며 30/120/UI 승인·범위는 기존 행 유지.

## V410 S09 fallback identity binding 사전등록

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S09-BF-01 | 실제 bridge→catalog→reader raw/numeric mapped fallback 양성 및 journal reopen | 신규 binding focused 및 승인 S05/S06 short | 진행 대상: 버전 필수, 이번 미실행 | 녹화 영역 대상, 직접검사 미승인·이번 미실행 | 비대상: 내부 결속, UI 대체 아님 |
| V410-S09-BF-02 | 독립 고정 length-prefix SHA vector와 opaque 길이/문자 | 신규 binding focused 및 승인 S05/S06 short | 진행 대상: 버전 필수, 이번 미실행 | 녹화 영역 대상, 직접검사 미승인·이번 미실행 | 비대상: 내부 결속, UI 대체 아님 |
| V410-S09-BF-03 | event/rawstream/rawchannel/catalogchannel/catalogsource/link/hash 각각 변조 거부 | 신규 binding focused 및 승인 S05/S06 short | 진행 대상: 버전 필수, 이번 미실행 | 녹화 영역 대상, 직접검사 미승인·이번 미실행 | 비대상: 내부 결속, UI 대체 아님 |
| V410-S09-BF-04 | malformed bound prefix·noOpenSSL failclosed 및 legacy downgrade 금지 | 신규 binding focused 및 승인 S05/S06 short | 진행 대상: 버전 필수, 이번 미실행 | 녹화 영역 대상, 직접검사 미승인·이번 미실행 | 비대상: 내부 결속, UI 대체 아님 |
| V410-S09-BF-05 | resolver 실패/다른 채널 및 기존 bound 재결속 거부: ID/locator 원본 보존 | 신규 binding focused 및 승인 S05/S06 short | 진행 대상: 버전 필수, 이번 미실행 | 녹화 영역 대상, 직접검사 미승인·이번 미실행 | 비대상: 내부 결속, UI 대체 아님 |
| V410-S09-BF-06 | 같은 RecordFallback 반복 ID 안정 및 legacy 자동승격 없음 | 신규 binding focused 및 승인 S05/S06 short | 진행 대상: 버전 필수, 이번 미실행 | 녹화 영역 대상, 직접검사 미승인·이번 미실행 | 비대상: 내부 결속, UI 대체 아님 |
| V410-S09-BF-07 | legacy exact 양성·legacy mismatch 거부·resolver 없는 exact 경로 | 신규 binding focused 및 승인 S05/S06 short | 진행 대상: 버전 필수, 이번 미실행 | 녹화 영역 대상, 직접검사 미승인·이번 미실행 | 비대상: 내부 결속, UI 대체 아님 |
| V410-S09-BF-08 | wrongchannel·manifest type/size/symlink/duplicate/tombstone 기존 read guard 유지 | 신규 binding focused 및 승인 S05/S06 short | 진행 대상: 버전 필수, 이번 미실행 | 녹화 영역 대상, 직접검사 미승인·이번 미실행 | 비대상: 내부 결속, UI 대체 아님 |
| V410-S09-BF-09 | UTF8·빈 rawstream 규칙 및 필수 identity 빈값 거부 | 신규 binding focused 및 승인 S05/S06 short | 진행 대상: 버전 필수, 이번 미실행 | 녹화 영역 대상, 직접검사 미승인·이번 미실행 | 비대상: 내부 결속, UI 대체 아님 |
| V410-S09-BF-10 | focused 실행 오류전파·mktemp bytes/부재·S05/S06 관련 회귀 | 신규 binding focused 및 승인 S05/S06 short | 진행 대상: 버전 필수, 이번 미실행 | 녹화 영역 대상, 직접검사 미승인·이번 미실행 | 비대상: 내부 결속, UI 대체 아님 |

## V410 S09 실제 앱 통합 사전 등록

AP05 재개 음성 세부항목: 공유 fallbackMedia의 completed encoded 실파일 선택, encoded schema/status/contentType·byteSize·격리경로 변형 거부. AP02는 실제 첫 continuous finalized barrier 뒤 rule/tap으로 양수 PTS를 관측하며 초기 음수 이벤트 이력은 정상 provisional 실패 원인으로 보존한다.

AP13은 실제 초기 provisional event의 manifest identity 관찰만 수행한다. requested_range·fallback 재생 성공/Range 또는 전체 앱 검증의 PASS를 뜻하지 않는다.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S09-AP-13 | 실제 생성 manifest의 event 일치, stream/channel hash·catalog 일치boolean·encodedClip 필드 관찰 및 종료cleanup | --identity-diagnostic 1회 | 미진행: 진단 자체 비대상 | 미진행: 진단 자체 비대상 | 비대상: 진단 |

oracle 2/3/4와 실제 생성 media의 일부 oracle1을 검증한다. auth 미설정 상태에서는 `--app-nonauth` 부분 실행만 허용하며 전체 foundation/S09 PASS가 아니다. 실제 로컬 source/event를 사용하고 원장/SQLite는 읽기 보조일 뿐 합성 상태로 대체하지 않는다.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S09-AP-01 | 실제 앱 opt-in source→finalized의 ID·metadata·SHA·UTC/PTS 및 파일크기 대조 | 신규 foundation focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120 비대체 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-02 | 실제 rule/tap EventRecord와 동일 event/link의 frame-buffer fallback 포착 | 신규 foundation focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120 비대체 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-03 | 별도 실제 event의 Complete derived·remux provenance·원본 overlap 결속 | 신규 foundation focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120 비대체 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-04 | timeline event priority200·continuous100·supersededByEventIds 및 요청/실제 범위 | 신규 foundation focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120 비대체 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-05 | derived와 fallback 각각 실제 GET Range206·Content-Range·literal 파일 byte 비교; fallback은 manifest가 아닌 completed encodedClip.mediaPath WebM이며 schema/event/codec/size/containment 확인 | 신규 foundation focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120 비대체 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-06 | 별도 실제 source에서 3개 이상 segment, 각64MiB미만·합계64MiB초과 확보 | 신규 foundation focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120 비대체 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-07 | 유효quota64MiB 하향 뒤 독립 endUTC/ID oldest 삭제요청·완료·tombstone·실파일 부재 | 신규 foundation focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120 비대체 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-08 | retention 뒤 신규 finalized 생성 및 삭제ID 부활 없음 | 신규 foundation focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120 비대체 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-09 | 정상 종료·새PID 동일 archive 재시작, 기존 ID/metadata/SHA/link/관측/tombstone 보존 및 재녹화 | 신규 foundation focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120 비대체 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-10 | 5개 auth env 부재 시 시작금지; nonauth 부분coverage와 전체PASS 분리 | 신규 foundation focused | 미진행: 검증도구 자체 비대상 | 미진행: 검증도구 자체 비대상 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-11 | literal oracle 음성대조: priority/Range bytes/oldest순서/중복ID 변조 거부 | 신규 foundation focused | 미진행: 검증도구 자체 비대상 | 미진행: 검증도구 자체 비대상 | 비대상: API 검증; UI 풀테스트 대체 아님 |
| V410-S09-AP-12 | 격리cwd/env/loopback·소유 process 종료·port0·cleanup; 생성 중512MiB 감시와 timeout 실패전파 | 신규 foundation focused | 미진행: 검증도구 자체 비대상 | 미진행: 검증도구 자체 비대상 | 비대상: API 검증; UI 풀테스트 대체 아님 |


## V410 S09 실제 runtime 통합 사전 등록

이 묶음은 oracle 1/5/7만 검증한다. warmup 1회 후 3회 반복하며 RSS는 관찰값일 뿐 누수 없음의 판정이 아니다.
실제 S05 검출용 입력 `video/imports/va_tracking_event_1280x720_30fps_h264.mp4`를 사용한다. RT04는 대기 중 공개 snapshot의 positive detections/tracks/유효 context 누적 관측과 durable locator를 함께 요구하며 loop 뒤 ambiguous epoch를 임의 추정하지 않는다.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S09-RT-01 | 실제 등록 file source opt-in 뒤 source worker/stream/recorder/subscriber 각각 1 | 신규 runtime focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120은 비대체 | 비대상: 내부 통합; UI 풀테스트 대체 아님 |
| V410-S09-RT-02 | 동일 revision reconcile 반복 및 analysis attach 뒤 recorder/source 비증식 | 신규 runtime focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120은 비대체 | 비대상: 내부 통합 |
| V410-S09-RT-03 | 실제 source packet finalize의 V1/source/channel/epoch/UTC/PTS/파일크기/SHA 정확성 | 신규 runtime focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120은 비대체 | 비대상: 내부 통합 |
| V410-S09-RT-04 | 실제 decoder/tracker→production projector→catalog observation 및 실제 finalized locator 존재 | 신규 runtime focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120은 비대체 | 비대상: 내부 통합 |
| V410-S09-RT-05 | locator 동일 source/channel/epoch, PTS 반개구간 및 UTC 환산 대조 | 신규 runtime focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120은 비대체 | 비대상: 내부 통합 |
| V410-S09-RT-06 | stop/drain 뒤 stream/source/subscriber/recorder/analysis 0, partial/ready/marker 잔여 없음 | 신규 runtime focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120은 비대체 | 비대상: 내부 통합 |
| V410-S09-RT-07 | warmup1+3회 실제 종료 후 thread/FD/RSS 측정 및 내부 owner 0; 전역 pool drift 별도 보고 | 신규 runtime focused | 진행 대상: 버전 완료 필수, 미승인·이번 미실행 | 120분 영역 대상; 녹화직접검사 미승인, predev120은 비대체 | 비대상: 내부 통합 |
| V410-S09-RT-08 | oracle 음성 대조(중복 count/잘못된 epoch/상한 PTS/UTC 변조/잔여 subscriber) 거부; wrapper 오류전파·cleanup | 신규 runtime focused | 미진행: 도구 자체 비대상 | 미진행: 도구 자체 비대상 | 비대상: 검증 도구 |
| V410-S09-RT-09 | 실제 source 직후 조기실패·예외/정상 공통 RAII 정리, idle cleanup owner0 뒤 해제; timeout nonzero failclosed | 신규 --fail-after-source 및 정상 runtime | 미진행: 도구 자체 비대상 | 미진행: 도구 자체 비대상 | 비대상: 검증 도구 |

## V410 S08 startup 복구 사전 등록

ST13 검증기 경계: seed/read-model shell 조기실패(CXX 실패 포함)는 nonzero로 전파하고 전용 build root 정리. ST14는 실제 local sample source opt-in과 녹화 enabled=1에서 정상 신규 segment 및 복구 실패 시 worker 부작용 부재를 대조한다.

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S08-ST-01 | 실제 앱 recording off에서도 missing finalized를 Corrupt로 내구 반영한 뒤 HTTP 시작 | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-02 | 실제 healthy archive 시작·재시작 metadata와 journal byte noappend | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-03 | ready 원래 ID 복구가 HTTP 시작 전에 완료·반복 noappend | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-04 | durable pending 삭제 존재/이미 unlink 상태를 tombstone으로 수렴·재시작 멱등 | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-05 | pending+stale ready는 삭제 완료 뒤 ready 충돌로 시작 거부 | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-06 | pending unlink 실패 원본/원장 보존 및 worker·HTTP 미시작 | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-07 | ready 충돌 원본 보존 및 worker·HTTP 미시작 | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-08 | checksum 계산불가/권한/파일변경·경로 검사불가 시작 거부·정상으로 무시 금지 | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-09 | Pending event hold/source-output 손상 적용거부·원본 보존·미시작 | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-10 | 기존 Corrupt 자료를 검사 재등록·정상 승격하지 않음 | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-11 | 실제 memory/SQLite/fallback lifecycle 및 restart parity | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-12 | 경로 해석 실패 Finalized도 전체 snapshot에 포함·시작 거부 | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-13 | 실제 S06 HTTP seed SHA 정확성 및 startup 뒤 Range bytes 유지 | startup focused·실제 격리 앱 및 승인 영향 회귀 | 미진행: 버전 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 실행 없음 | 비대상: 내부 startup; UI 풀테스트 대체 아님 |
| V410-S08-ST-14 | 실제 enabled local source 신규 segment 정상 생성·종료; 동일 설정 복구 실패 시 신규segment/partial/원장추가 없음 | startup active app | 미진행: 최종코드 별도 승인 | 진행 대상: 최종코드 기존 승인 predev120, 이번 미실행 | 비대상: 내부 startup |

## V410 S08 finalize 복구 사전 등록

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S08-FR-01 | ready partial을 기존 cleanup이 보존하고 원래ID로 복구 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-02 | publish 전후 final/partial 및 동일inode nlink2 crash 멱등 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-03 | catalog commit 뒤 ticket 잔여 재시작 noappend/identity 보존 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-04 | ticket version/중복키/metadata/nonce/path strict 거부 및 원본보존 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-05 | symlink/hardlink/경로escape/권한I/O 검사불가 보존 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-06 | size/checksum/container 손상 확정 시 원위치 논리 격리, binding 내구진단→Mark 전후 재시작 수렴 및 정상등록 금지 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-07 | tombstone/DeletionPending/Corrupt 우선 및 동일ID 충돌 거부 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-08 | provenance없는 orphan 등록금지 및 ticket없는 기존cleanup 유지 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-09 | continuous 실제writer ready 순서/성공정리/reservation; 단일packet invalid ready전 정리 및 다음 양수구간 재개 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 진행 대상: 버전 최종코드에서 기존 승인 predev120, 녹화 직접관찰 묶음 별도승인 대기 | 비대상: 내부복구 |
| V410-S08-FR-10 | ready 이후 callback실패 보존/반복write차단/Stop무삭제 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 진행 대상: 버전 최종코드에서 기존 승인 predev120, 녹화 직접관찰 묶음 별도승인 대기 | 비대상: 내부복구 |
| V410-S08-FR-11 | 실제 MPEGTS tsdemux Healthy·checksum 변조 Corrupt·지원외 codec 및 일반 demux 오류 Unavailable/원본 보존 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-12 | event source/link/output/epoch/요청범위 strict provenance | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-13 | event 새output recovery output/sourcehold 재구성·재시작중복금지 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-14 | event 기존output Open복원hold 추가취득금지·terminalrelease | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-15 | Pending 선행기록실패 lease/reservation 정리 및 remux 금지 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |
| V410-S08-FR-16 | SQLite/fallback 복구parity 및 repeat crash identity/digest불변 | finalize recovery focused 및 승인회귀 | 비대상: 이번단계 | 비대상: 별도승인분리 | 비대상: 내부복구 |


## V410 S08-B2b 실제 media 검사 (실행 전 등록)

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S08-B2b-01 | 실제 H264/MP4·VP8/WebM healthy noappend | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-02 | 안전 parent의 leaf ENOENT 확정 missing | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-03 | size mismatch detail→checksum-mismatch | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-04 | 동일size 바이트 SHA256 불일치 | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-05 | size/hash 일치 malformed container 거부 | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-06 | symlink/hardlink/rootescape/nonregular unavailable | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-07 | missing root/parent unavailable | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-08 | 전체시간예산 초과 unavailable noappend; 0/overflow 예산 거부, demux 단일 요청 16MiB 상한 | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-09 | 파일 변경 감지 unavailable | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-10 | held/pending/deleted 상태 적용 거부 | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-11 | 확정손상 적용·replay Corrupt | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-12 | 지원외container/codec/잘못된checksum metadata unavailable; H264/MP4·H264/MPEGTS·VP8/WebM 지원, request-limit은 손상 아님 | media inspector focused 및 FR11 | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-13 | 예상영상stream/buffer/EOS 확인·metadata mismatch | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-14 | GStreamer 없는 빌드 unavailable | media inspector focused | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-15 | qtdemux registry 제거 시 Unavailable/noappend, 복원 확인 | media inspector --boundaries | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-16 | chmod000 실제 EACCES 및 Unavailable/noappend, 권한 복원 | media inspector --boundaries | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-17 | 실제 audio-only MP4는 expected video 부재로 Corrupt | media inspector --boundaries | 비대상 | 비대상 | 비대상: 명시 내부 검사 |
| V410-S08-B2b-18 | 실제 FD/appsrc callback에서 16MiB+1 request-limit/noIO/EOS, expired/EOS, seek 범위/offset 검사 | media inspector --limits 직접 callback 단위 경계 | 비대상 | 비대상 | 비대상: 명시 내부 검사 |

## V410 S08-B2a 손상 상태 적용 (실행 전 등록)

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S08-B2a-01 | 기존 corruption replay finalized→Corrupt | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-02 | Mark 정상 전이·반복 noappend | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-03 | 없는ID/잘못된reason/pending/deleted 거부 noappend | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-04 | held segment 변경 거부 | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-05 | Pending link source/output 변경 거부 | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-06 | 실제 SQLite lifecycle/원본 codecs_json 구분 | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-07 | SQLite-on/off 및 재시작 parity | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-08 | 동일metadata finalized 재등장 no-op | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-09 | 다른metadata/path/envelopeentity finalized 거부 | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-10 | pending/deleted corruption replay 우선순위 | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-11 | unknown/malformed mutation 진단·재생성 금지 | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-12 | Resolve 후 segment-base/UTC1500/PTS500000000 literal 확인, 초기 locator 유지·Corrupt revoke·media location 차단 | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-13 | SQLite 투영 실패 fallback 상태 보존 | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |
| V410-S08-B2a-14 | 동일 corruption envelope 생성전거부/생성후수용 SQL순서 | corruption focused | 비대상 | 비대상 | 비대상: 내부 상태 적용 |

## V410 S08-B1 journal tail 복구 (실행 전 등록)

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S08-B1-01 | 빈 원장 Append/Replay | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-02 | newline 원장 prefix 바이트 보존 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-03 | truncated tail 격리 뒤 valid2 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-04 | 완결 JSON noLF 미승격 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-05 | 연속 재시작/추가 append 멱등 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-06 | 격리 payload byte exact·재사용 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-07 | 격리 실패 원본 불변 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-08 | 중간 corrupt line 보존·정상행 replay | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-09 | journal symlink 거부 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-10 | journal hardlink 거부 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-11 | Open 후 inode 교체 거부 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-12 | 내부 parent symlink 거부 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-13 | macOS 시스템 alias 정상 허용 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-14 | quarantine symlink/hardlink 거부 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-15 | 16MiB 초과 꼬리 원본보존 거부 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-16 | Replay I/O오류 catalog Open 거부 | recovery focused, S03 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-B1-17 | 삭제 journal/parent 재Open 거부·재생성 금지 | recovery focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |

## V410 S08-A V1 호환 gate (실행 전 등록)

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S08-A-01 | digest manifest 누락 거부 | Node gate test | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-A-02 | golden 바이트 변조 거부 | Node gate test | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-A-03 | 4개 고정 digest와 정상 reader 통과 | 새 gate, 계약 smoke | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-A-04 | fixture 누락 거부 | Node gate test | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-A-05 | manifest 이상·digest 교체·추가/누락 entry 거부 | Node gate test | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-A-06 | 실제 C++ reader의 V1 필수 의미 보존 | 계약 smoke | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-A-07 | 실제 reader unknown optional additive 수용·기존 의미 보존 | 계약 smoke | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S08-A-08 | 실제 reader schema 변경·필수 ID 누락 거부 | 계약 smoke | 비대상 | 비대상 | 비대상: UI 없어야 정상 |

## V410 S07 관측 개별 항목 (실행 전 등록)

| 기능 ID | 동작·PASS 기준 | 안정화 | 30분 | 120분 | UI 존재·UI 테스트 |
| --- | --- | --- | --- | --- | --- |
| V410-S07-01 | V1 계약 유지, V2 null/located strict roundtrip | S07 focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S07-02 | V2 JSONL replay와 SQLite projection 동일 | S07 focused, S03 | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S07-03 | 60초 30fps 단일 track 1초 sampling bounded | S07 focused | 진행 대상·별도 승인 전 미실행 | 진행 대상·별도 승인 전 미실행 | 비대상: UI 없어야 정상 |
| V410-S07-04 | start/event/end 동일 PTS reasons 병합·한 번 summary | S07 focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S07-05 | stop/rollback/multi-tap namespace 분리 | S07 focused | 진행 대상·별도 승인 전 미실행 | 진행 대상·별도 승인 전 미실행 | 비대상: UI 없어야 정상 |
| V410-S07-06 | writing pending finalize 실제 UTC/PTS/keyframe 해석 | S07 focused | 진행 대상·별도 승인 전 미실행 | 진행 대상·별도 승인 전 미실행 | 비대상: UI 없어야 정상 |
| V410-S07-07 | gap/deleted/corrupt/ambiguous epoch null 실패안전 | S07 focused | 비대상 | 비대상 | 비대상: UI 없어야 정상 |
| V410-S07-08 | queue/state/pending 상한, interval 우선 drop, critical rejection 상태 | S07 focused | 진행 대상·별도 승인 전 미실행 | 진행 대상·별도 승인 전 미실행 | 비대상: 신규 화면 없음 |
| V410-S07-09 | observer 실패·지연 비전파, tap lock 밖 enqueue | S07 focused, build | 진행 대상·별도 승인 전 미실행 | 진행 대상·별도 승인 전 미실행 | 비대상: UI 없어야 정상 |
| V410-S07-10 | 실제 event ID와 production observer wiring·recording off 독립 | S07 focused, S05 | 비대상 | 비대상 | 비대상: 기존 serializer 불변 |


이 문서는 현재 release 목표 `v4.5.0` 기준의 기능별 테스트 분류 기준표입니다.
현재 소스 목표는 이미 공개된 버전이나 실제 실행 증거와 별개이며, 공개 상태는 릴리즈 metadata를 따릅니다.
독자는 개발/테스트 에이전트이며, lifecycle은 active release target 동안 유지되는 test inventory입니다.
AGENTS.md가 개발/테스트/보고/커밋 권한의 최상위 규칙이고, 이 문서는 기능 ID와 테스트 영역만 관리합니다.

중요한 경계:

- 이 문서는 **테스트 실행 결과 문서가 아닙니다**.
- 이 문서는 **현재 테스트가 존재한다는 증거가 아닙니다**.
- inventory 단독으로 UI PASS 판정 불가이며 결과 문서 없이 inventory만으로 UI PASS 판정 불가입니다.
- coverage 대조 전에는 `테스트 있음`, `UI 있음`, `완료`라고 보고하지 않습니다.
- raw JSON/API-only 확인은 UI 풀테스트 evidence가 아닙니다.
- 테스트 영역은 `안정화`, `30분`, `120분`, `UI` 네 가지만 사용합니다.
- 실기기/외부 endpoint/credential 조건은 별도 영역이 아니라 안정화 조건 또는 UI 제외 기록에 편입합니다.

## Test Area Roles

| 영역 | 역할 | PASS evidence | 대체 불가 |
| --- | --- | --- | --- |
| 안정화 | build, static, API/schema, auth route, media path, verifier 중심 선수 테스트 | 실제 명령, exit code 0, summary/report fail 0, 실패/skip 사유 | 30분/120분 장시간 PASS, UI 직접 조작 evidence |
| 30분 | 장기간 테스트 지시 시 기본 soak | v3.9.0 release-grade `verify-v390-server-longrun --duration-minutes 30` summary/report와 내부 delegated predev summary. historical `verify-predev --soak-minutes 30` evidence는 legacy/compatibility로만 보존 | 안정화, 120분, UI 풀테스트 |
| 120분 | 메모리 릭, 장시간 누수, runtime drift 감시 | 사용자 승인 후 `verify-v390-server-longrun --duration-minutes 120` 또는 VA runtime 120분 longrun report. historical `verify-predev --soak-minutes 120` evidence는 legacy/compatibility로만 보존 | 안정화, 30분, UI 풀테스트 |
| UI | 인앱 브라우저 직접 클릭/타이핑/선택/반응형/시각 품질/role guard 확인 | route, 계정/권한, viewport/theme, 직접 조작, screenshot/artifact, 재검수 결과 | 스크립트 smoke, raw JSON/API-only 확인 |

## Summary

아래 요약은 역사적 canonical 986개 ID의 고정 집합이다. S05와 GStreamer 환경 신규 등록은 별도 고정 ID로
관리하며 이 집합이나 historical UI 424개를 재번호화하지 않는다. S06 신규 34개도 별도 등록한다.

| 항목 | 수 |
| --- | ---: |
| 전체 기능 항목 | 986 |
| UI 직접 필요 | 400 |
| UI 간접 필요 | 36 |
| UI 비대상 | 550 |
| 테스트 필요 | 986 |
| 안정화 대상 | 976 |
| UI 풀테스트 대상 | 424 |
| 30분 soak 대상 | 50 |
| 120분 대상 | 7 |

| 현재 등록 범위 | 수 |
| --- | ---: |
| 역사적 canonical ID | 986 |
| S05 개별 action ID | 27 |
| GStreamer 환경 개별 action ID | 13 |
| 녹화 ID 매핑 개별 action ID | 13 |
| S06 개별 action ID | 34 |
| V410 S07 관측 신규 개별 ID | 10 |
| V410 S08-A V1 호환 신규 개별 ID | 8 |
| V410 S08-B1 journal 신규 개별 ID | 17 |
| V410 S08-B2a 상태 적용 신규 ID | 14 |
| V410 S08-B2b media 검사 신규 ID | 18 |
| V410 S08 finalize 복구 신규 ID | 16 |
| V410 S08 startup 복구 신규 ID | 14 |
| V410 S09 runtime 통합 신규 ID | 9 |
| V410 S09 실제 앱 통합 신규 ID | 13 |
| V410 S09 fallback binding 신규 ID | 10 |
| 현재 등록 총계 | 1202 |

이는 등록 합계이지 전 제품 발견·실행 완료 선언이 아니다. S01~S04의 신규 등록 정합성은
이번 S05 보정에서 전수 감사하지 않았다.

S05 등록기의 변형 단위 시험은 가변적인 현재 총계나 다른 등록군 이름에 결합하지 않는다.
실제 문서 검증은 유지하고, 합계·중복·잘못된 수의 시험 입력만 독립 literal fixture로
구성한다. 이는 기존 검증기 시험의 보완으로 새 제품 ID를 추가하지 않으며,
`release-test-records.md`의 INV-BASE/EXTEND/MULTI/MULTI-WRONG/NEGATIVE에 실행 전 등록했다.
안정화 영역 대상이고 30분·120분·UI는 이 단위 시험 자체에는 비대상이다.
제품 ID 매핑 보완의 기존 장시간 테스트 판정은 별개로 유지한다.

## V410-S06 개별 동작 등록

2026-09-06 S06 구현·테스트 실행 전에 등록한 34개 고정 ID다. 아래는 기능 정의이며
구현·실행 완료 evidence가 아니다. 실제 명령·개별 결과·RED 이력·미실행은
`release-test-records.md`의 S06 절에 기록한다. UI contract 자동 검사는 브라우저
재생·시각 검수·UI 풀테스트를 대체하지 않는다. 기존 canonical/S05/ENV/IDMAP ID는 유지한다.

검증 도구 자체의 정리 실패 보존·강제 종료 거부·포트 부재 판정은 내부 보조 항목
`V410-S06-H01~H03`으로 release-test-records에 실행 전에 등록한다. 안정화 내부 harness
회귀이며 제품 action 총계에는 추가하지 않는다. 30분·120분·UI는 이 도구 동작 자체에는
비대상이고, 제품 I01~I34의 기존 네 영역 판정을 변경하거나 제품 PASS를 대체하지 않는다.
H03의 반환 객체 전달·미확인 성공 거부는 같은 내부 항목의 H03-R01/R02로 세분화한다.
실행 전 정의와 실제 결과는 release-test-records에 보존하며 제품 action 총계는 유지한다.

| 기능 ID | 개별 동작 | 구현 경계 | PASS 출력/판정 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트·UI 존재 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| V410-S06-I01 | 녹화 상태 조회 | status API (S06 구현됨; 실행 결과는 기록 참조) | 전역 opt-in·catalog degraded·채널 상태를 실제 서비스 값으로 반환 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I02 | 상태 조회 범위 제한 | status API 권한 투영 (S06 구현됨; 실행 결과는 기록 참조) | 허용 채널만 반환하고 내부 경로·source URL·진단 원문을 숨김 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I03 | 채널·UTC 반개구간 조회 | timeline read service (S06 구현됨; 실행 결과는 기록 참조) | 지정 채널의 [start,end) 교집합만 반환하고 인접 경계와 다른 채널을 제외 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I04 | 잘못된 조회 인자 거부 | timeline API validation (S06 구현됨; 실행 결과는 기록 참조) | 누락·음수·overflow·역전 시간·잘못된 offset/limit을 거부 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I05 | 안정 정렬과 페이지 | timeline read service (S06 구현됨; 실행 결과는 기록 참조) | startTimeMs DESC, displayPriority DESC, segmentId ASC 정렬 후 offset/limit 적용 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I06 | 이벤트 우선 표시 계약 | timeline read service (S06 구현됨; 실행 결과는 기록 참조) | 같은 시간의 event 200과 continuous 100을 반환하고 event 우선 순서를 유지 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I07 | 원본과 이벤트 교차 참조 | timeline read service (S06 구현됨; 실행 결과는 기록 참조) | 겹치는 정확한 event ID만 supersededByEventIds에 중복 없이 반환 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I08 | 미완성·삭제 lifecycle 거부 | timeline/media read service (S06 구현됨; 실행 결과는 기록 참조) | writing·corrupt·deletion_pending·deleted는 재생 허용하지 않음 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I09 | 누락·비정상 미디어 거부 | media resolver (S06 구현됨; 실행 결과는 기록 참조) | 파일 없음·비일반 파일·크기 불일치를 정상 playable로 반환하지 않음 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I10 | 파생 이벤트 범위·완전성 | event read model (S06 구현됨; 실행 결과는 기록 참조) | 요청 범위와 실제 파생 범위를 혼동하지 않고 partial/complete 상태 보존 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I11 | fallback과 파생 우선순위 | event read model/media resolver (S06 구현됨; 실행 결과는 기록 참조) | 완료 derived 우선, fallback은 내구 참조와 허용 root 확인 후 사용하며 불가 사유 표출 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I12 | 관리자 녹화 접근 | 녹화 API role/scope guard (S06 구현됨; 실행 결과는 기록 참조) | admin의 허용 범위 status/timeline/media 요청을 허용 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I13 | 운영자 녹화 접근 | 녹화 API role/scope guard (S06 구현됨; 실행 결과는 기록 참조) | operator의 허용 범위 status/timeline/media 요청을 허용 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I14 | viewer 녹화 접근 거부 | 녹화 API role guard (S06 구현됨; 실행 결과는 기록 참조) | viewer의 세 endpoint 접근을 거부 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I15 | 미인증 녹화 접근 거부 | 녹화 API auth guard (S06 구현됨; 실행 결과는 기록 참조) | 미인증 요청에 제품 auth 정책을 적용하고 미디어 byte를 전송하지 않음 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I16 | 채널 scope 없는 접근 거부 | 녹화 API scope guard (S06 구현됨; 실행 결과는 기록 참조) | 조회 및 opaque ID 직접 접근으로 채널 scope를 우회할 수 없음 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I17 | opaque ID와 path 입력 거부 | media endpoint (S06 구현됨; 실행 결과는 기록 참조) | 미등록 ID·절대경로·..·인코딩 traversal을 거부하고 파일 경로를 JSON에 넣지 않음 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I18 | symlink 경로 탈출 거부 | media resolver (S06 구현됨; 실행 결과는 기록 참조) | root·중간 경로·leaf symlink 탈출을 거부 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I19 | 검사 이후 파일 교체 방어 | fd-bound media read (S06 구현됨; 실행 결과는 기록 참조) | 열린 일반 파일 fd에 전송을 결박하고 경로 교체가 다른 파일 전송으로 이어지지 않음 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 대상: 전송·lease lifecycle, 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I20 | 닫힌 byte Range | HTTP direct sender (S06 구현됨; 실행 결과는 기록 참조) | bytes=시작-끝 요청에 206·Content-Range·Accept-Ranges·정확한 byte 반환 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I21 | 열린·suffix byte Range | HTTP direct sender (S06 구현됨; 실행 결과는 기록 참조) | bytes=시작- 및 bytes=-길이에 파일 크기 경계를 적용해 정확한 byte 반환 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I22 | 비정상 byte Range | HTTP direct sender (S06 구현됨; 실행 결과는 기록 참조) | 잘못된 범위·overflow·파일 끝 초과·지원하지 않는 다중 범위를 일관되게 거부 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I23 | HEAD 미디어 응답 | HTTP direct sender (S06 구현됨; 실행 결과는 기록 참조) | GET과 맞는 길이·형식·Range header를 반환하되 body는 전송하지 않음 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I24 | 대용량 bounded 전송 | HTTP direct sender (S06 구현됨; 실행 결과는 기록 참조) | 전체 파일을 HttpResponse body에 넣지 않고 최대 256KiB 읽기로 전송 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 대상: 전송·lease lifecycle, 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I25 | 재생 lease와 순환 삭제 | catalog lease/retention (S06 구현됨; 실행 결과는 기록 참조) | 삭제 요청과 원자적으로 lease를 취득하고 전송 중 삭제를 차단, 해제 후 허용 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 대상: 전송·lease lifecycle, 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I26 | 전송 오류·연결 종료 정리 | HTTP sender/lease lifecycle (S06 구현됨; 실행 결과는 기록 참조) | 실패·disconnect·정상 종료에서 fd와 lease가 누수되지 않음 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 대상: 전송·lease lifecycle, 별도 승인 | 비대상: UI 없어야 정상 |
| V410-S06-I27 | 채널·시간 필터 조작 | /ops/events 녹화 필터 (S06 구현됨; 실행 결과는 기록 참조) | 선택·입력·조회 후 요청 범위에 맞는 목록과 빈 결과 상태 반영 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 대상: /ops/events 실제 브라우저, 별도 승인 |
| V410-S06-I28 | 이벤트 기본 선택 | /ops/events timeline (S06 구현됨; 실행 결과는 기록 참조) | event badge·종류·시간을 표시하고 겹치는 이벤트를 기본 재생 대상으로 선택 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 대상: /ops/events 실제 브라우저, 별도 승인 |
| V410-S06-I29 | 상시녹화 원본 보기 | /ops/events 원본 보기 (S06 구현됨; 실행 결과는 기록 참조) | continuous 원본 펼침·선택이 해당 미디어로 연결되고 event 원본 관계 보존 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 대상: /ops/events 실제 브라우저, 별도 승인 |
| V410-S06-I30 | 녹화 영상 재생 컨트롤 | /ops/events video (S06 구현됨; 실행 결과는 기록 참조) | controls/preload=metadata, 선택 영상·Range 재생 반영; 실제 codec/container 재생은 브라우저 확인 필요 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 대상: /ops/events 실제 브라우저, 별도 승인 |
| V410-S06-I31 | 비재생·불완전 상태 UI | /ops/events status (S06 구현됨; 실행 결과는 기록 참조) | partial은 일부 구간·재생 가능 여부 표시(정확한 missingRanges 표출 요구 없음); 실제 삭제 참조 event·손상 fixture 각각 공통 불가 안내와 재생 차단; 미완결 event·공백·오류 확인. Writing 재생 금지는 내부 V410-S06-I08 및 verify-v410-recording-timeline --read-model로 별도 검증하며 Pending UI로 대체하지 않음 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 대상: /ops/events 실제 브라우저, 별도 승인 |
| V410-S06-I32 | 용량·녹화 상태 UI | /ops/events status card (S06 구현됨; 실행 결과는 기록 참조) | continuous/event quota와 storage-blocked 상태를 실제 조회 값으로 표시 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 대상: /ops/events 실제 브라우저, 별도 승인 |
| V410-S06-I33 | S06 화면 범위 유지 | /ops/events navigation (S06 구현됨; 실행 결과는 기록 참조) | 새 primary nav·자연어/vector 검색 입력을 추가하지 않고 기존 테마·배치 유지 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 대상: /ops/events 실제 브라우저, 별도 승인 |
| V410-S06-I34 | 화면 권한·정보 비노출 | /ops/events role/redaction (S06 구현됨; 실행 결과는 기록 참조) | viewer 접근 제한, 내부 경로·source URL·raw debug 미노출, responsive/theme 상태 확인 | 대상: S06 focused/관련 회귀 | 대상: 버전 종료 시 별도 승인 | 조건부: 관련 누수·drift 발견 시 별도 승인 | 대상: /ops/events 실제 브라우저, 별도 승인 |

## V410-IDMAP 개별 동작 등록

실제 숫자 source ID와 runtime stream key 연결 보완이다. 기존 canonical 986개 및 S05
27개와 별도 등록하며 기존 고정 verifier를 완화하지 않는다. 구현·회귀와 실제 서비스
foreground GREEN은 2026-09-05 evidence로 확인했다. 30분·120분·UI 및 다른 실행 방식은
이 안정화 결과로 대체하지 않는다.

| ID | 동작 | 구현 경계 | 테스트 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| V410-IDMAP-I01 | 신규 숫자 link 접수 | `CatalogEventRecordingBridge::TryResolve` | `recording_identity_smoke.cpp` I01, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I02 | 원본 EventRecord·epoch 유지 | `CatalogEventRecordingBridge::TryResolve` | `recording_identity_smoke.cpp` I02, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I03 | 미등록 매핑 거부 | `CatalogEventRecordingBridge::TryResolve` | `recording_identity_smoke.cpp` I03, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I04 | stream key 우선순위 | `CatalogEventRecordingBridge::TryResolve` | `recording_identity_smoke.cpp` I04, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I05 | 정지 후 durable retry | `CatalogEventRecordingBridge::TryResolve` | `recording_identity_smoke.cpp` I05, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I06 | 재시작 durable 복구 | `CatalogEventRecordingBridge::TryResolve` | `recording_identity_smoke.cpp` I06, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I07 | resolver 없는 fixture 호환 | `CatalogEventRecordingBridge::TryResolve` | `recording_identity_smoke.cpp` I07, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I08 | actual stream key 게시 | `RecordingSessionService::ResolveRecordingChannel` | `recording_identity_smoke.cpp` I08, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I09 | 복수 채널 모호성 거부 | `RecordingSessionService::ResolveRecordingChannel` | `recording_identity_smoke.cpp` I09, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I10 | StartAux 완료 전 비공개 | `RecordingSessionService::StartChannel` | `recording_identity_smoke.cpp` I10, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I11 | 시작 실패 매핑 제거 | `RecordingSessionService::ResolveRecordingChannel` | `recording_identity_smoke.cpp` I11, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I12 | 정지 후 조회 거부 | `RecordingSessionService::ResolveRecordingChannel` | `recording_identity_smoke.cpp` I12, `verify_recording_identity.sh` | 대상: focused | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |
| V410-IDMAP-I13 | 녹화 I/O 중 조회 비차단 | `RecordingSessionService::ResolveRecordingChannel` | `recording_identity_smoke.cpp` I13, `verify_recording_identity.sh` | 대상: writer latch | 대상: 별도 승인 연속 녹화 | 조건부: 별도 승인 누수·복구 | 비대상: UI 없어야 정상 |

## V410-S05 개별 동작 등록

아래 27개는 S05의 정식 고정 ID다. S08에서는 기존 ID를 보존해 종합 gate에 연결하며
등록 자체를 S08로 미루지 않는다. 신규 UI는 없으며 S06 UI 구현은 이번 범위가 아니다.
정확한 check ID·기대 메시지·시험 함수 연결은
`test/fixtures/recording/v1/s05-action-inventory.json`에서 대조한다.
정적 등록 검사는 실행 PASS가 아니다. `verify-v410-event-recording`이 실제 C++ assertion과
application-only check 및 실제 저장 큐 네 프로세스 결과를 모두 수집한 뒤 각 ID의 PASS를
판정한다. I02의 JSONL 비활성·퇴출·journal 재구축·실제 파생은 20개 runtime check이며,
두 source mutation의 실제 assertion 실패도 필수 대조한다. 반복 lease 검사는
같은 check를 여러 원본에 실행할 수 있으며 ID 정의 중복은 허용하지 않는다.

| 기능 ID | 개별 동작 | 구현 파일·함수 | 검증 함수·check ID | PASS 출력/판정 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트·UI 존재 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V410-S05-I01 | 선택 시간축 DTO 왕복 | `src/ingress/event_storage_application_service.cpp` · `DispatchEventRecordsForApplication` | `compiled fake canonical matrix preserves all fields failure/null outputs and lifecycle order` · V410-S05-I01-C01, V410-S05-I01-C02, V410-S05-I01-C03 | 선택 시간축·anchor·epoch 및 실패 출력 전체 매핑 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I02 | 저장 큐 이전 내구 접수 | `src/analysis/event_storage.cpp` · `Enqueue` | `recording link is durably admitted before the bounded storage queue can drop an event` · `VerifyAdmission` · `VerifyRecovery` · V410-S05-I02-C01, V410-S05-I02-C02, V410-S05-I02-C03, V410-S05-I02-C04, V410-S05-I02-C05, V410-S05-I02-C06, V410-S05-I02-C07, V410-S05-I02-C08, V410-S05-I02-C09, V410-S05-I02-C10, V410-S05-I02-C11, V410-S05-I02-C12, V410-S05-I02-C13, V410-S05-I02-C14, V410-S05-I02-C15, V410-S05-I02-C16, V410-S05-I02-C17, V410-S05-I02-C18, V410-S05-I02-C19, V410-S05-I02-C20, V410-S05-I02-C21 | 정적 계약 및 실제 JSONL 비활성·큐 퇴출 내구 접수·새 프로세스 복구·H264 파생·멱등성 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I03 | 명시적 PTS UTC 및 pre/post | `src/recording/event_recording_bridge.cpp` · `TryResolve` | `VerifyEventLinking` · V410-S05-I03-C01 | pre 1000/post 200으로 UTC 10300~12500 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I04 | anchor 없는 PTS 내구 복구 | `src/recording/event_recording_bridge.cpp` · `TryResolve` | `VerifyEventLinking` · V410-S05-I04-C01, V410-S05-I04-C02, V410-S05-I04-C03 | finalized mapping 복구·불명확 PTS Pending 보존 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I05 | 이벤트 중복 및 범위별 ID | `src/recording/event_recording_bridge.cpp` · `TryResolve` | `VerifyEventLinking` · V410-S05-I05-C01, V410-S05-I05-C02, V410-S05-I05-C03 | 동일 update 1회·확장 새 ID·긴 prefix 비충돌 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I06 | 링크 계약과 가산 필드 | `src/recording/recording_contracts.cpp` · `ValidateEventRecordingLinkV1` | `VerifyLinkContractInvariants` · V410-S05-I06-C01, V410-S05-I06-C02, V410-S05-I06-C03, V410-S05-I06-C04, V410-S05-I06-C05, V410-S05-I06-C06, V410-S05-I06-C07, V410-S05-I06-C08 | 왕복 보존·축소/겹침/분할 누락/잘못된 terminal 거부 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I07 | 정렬 overlap 및 누락 구간 | `src/recording/event_recording_bridge.cpp` · `Process` | `VerifyEventLinking` · V410-S05-I07-C01, V410-S05-I07-C02, V410-S05-I07-C03, V410-S05-I07-C04 | 3개 순서·접점 제외·gap 11000~12000 Partial | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I08 | 원본 lease 획득 및 해제 | `src/recording/recording_catalog.cpp` · `AcquireEventSourceLease` | `VerifyEventLinking` · V410-S05-I08-C01, V410-S05-I08-C02 | 각 원본 파생 중 hold 1·완료 뒤 0 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I09 | 이벤트 용량과 예약 분리 | `src/recording/retention_coordinator.cpp` · `AdmitEventWrite` | `VerifyEventQuotaIsolation` · V410-S05-I09-C01, V410-S05-I09-C02, V410-S05-I09-C03, V410-S05-I09-C04 | continuous 보존·오래된 event 삭제·예약 수명 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I10 | 긴 remux 접수 비차단 | `src/recording/event_recording_bridge.cpp` · `Process` | `VerifyQueueRefillAndCleanupHold` · V410-S05-I10-C01 | blocked deriver 중 다른 접수 100ms 이내 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I11 | 포화 큐 내구 재흡수 | `src/recording/event_recording_bridge.cpp` · `Process` | `VerifyQueueRefillAndCleanupHold` · V410-S05-I11-C01 | 최대 대기 1에서 3개 이벤트 모두 완료 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I12 | frame-buffer fallback 연결 | `src/recording/event_recording_bridge.cpp` · `RecordFallback` | `VerifyEventLinking` · V410-S05-I12-C01 | 동일 Partial link에 실제 절대 locator 보존 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I13 | 완료 파생 clip 반환 | `src/recording/event_recording_bridge.cpp` · `TryResolve` | `VerifyEventLinking` · V410-S05-I13-C01, V410-S05-I13-C02, V410-S05-I13-C03 | ready·Complete·derived ID/path 동시 일치 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I14 | H264 무재인코딩 실측 출력 | `src/recording/event_clip_deriver.cpp` · `Derive` | `VerifyRealRemux` · V410-S05-I14-C01, V410-S05-I14-C02, V410-S05-I14-C03, V410-S05-I14-C04, V410-S05-I14-C05 | MP4 입력→TS 출력 크기·checksum·keyframe 확대; 동일 함수 EOS parse도 성공 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I15 | 출력 무덮어쓰기와 fd 결박 | `src/recording/event_clip_deriver.cpp` · `Derive` | `VerifyRealRemux` · V410-S05-I15-C01, V410-S05-I15-C02 | 기존 final/foreign partial 크기 보존 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I16 | 소유 crash partial 복구 | `src/recording/recording_catalog.cpp` · `Open` | `VerifyRealRemux` · V410-S05-I16-C01, V410-S05-I16-C02 | v2 UUID marker 일치 partial 정리 후 재파생 성공 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I17 | VP8 파생 거부 | `src/recording/event_clip_deriver.cpp` · `Derive` | `VerifyRealVp8Remux` · V410-S05-I17-C01 | 실제 VP8 source에서 파일 없이 명시적 거부 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I18 | segment ID 충돌 거부 | `src/recording/event_recording_bridge.cpp` · `Process` | `VerifyRestartRecoveryAndIdConflict` · V410-S05-I18-C01, V410-S05-I18-C02 | 타 channel/class ID는 Failed·derive 0회 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I19 | finalized 파생물 재시작 연결 | `src/recording/event_recording_bridge.cpp` · `Process` | `VerifyRestartRecoveryAndIdConflict` · V410-S05-I19-C01, V410-S05-I19-C02 | 기존 derived ID·actual range 연결·derive 0회 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I20 | terminal 단계와 삭제 보호 | `src/recording/event_recording_bridge.cpp` · `ReleaseTerminalResources` | `VerifyQueueRefillAndCleanupHold` · V410-S05-I20-C01, V410-S05-I20-C02, V410-S05-I20-C03, V410-S05-I20-C04, V410-S05-I20-C05 | cleanup/marker/release 실패는 Pending 자원 유지·재시도 다른 hold 보존 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I21 | 보류 확장 및 재시작 수렴 | `src/recording/event_recording_bridge.cpp` · `TryResolve` | `VerifyDeferredFailureAndPtsUpdates` · V410-S05-I21-C01, V410-S05-I21-C02, V410-S05-I21-C03, V410-S05-I21-C04, V410-S05-I21-C05 | UTC 실패/Partial 수렴·PTS 2회 확장·재시작 총3회 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I22 | hold overflow 거부 | `src/recording/recording_catalog.cpp` · `AcquireEventSourceLease` | `VerifyQueueRefillAndCleanupHold` · V410-S05-I22-C01 | 저장 int64 한계에서 증가 거부 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I23 | SQLite 동일 링크 갱신 | `src/recording/recording_catalog.cpp` · `PutEventLink` | `VerifyEventLinking` · V410-S05-I23-C01, V410-S05-I23-C02 | sqlite-primary 유지 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I24 | terminal replay 및 삭제 차단 | `src/recording/recording_catalog.cpp` · `RequestDeletion` | `VerifyPendingDerivedHoldRecovery` · V410-S05-I24-C01, V410-S05-I24-C02, V410-S05-I24-C03, V410-S05-I24-C04 | 단계별 hold 복원·hold 0이어도 terminal 전 삭제 거부 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I25 | 전송 DTO 경계 | `src/ingress/webrtc_http_server_ops_incidents.cpp` · `ProjectEventStorageDispatchRequest` | `transport has zero canonical bypass and exact projection/call ordering` · V410-S05-I25-C01 | 전송 DTO 우회·필드 누락·잘못된 호출 순서 거부 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I26 | 출력 fd 검증 계약 | `src/recording/event_clip_deriver.cpp` · `Derive` | `event clip output remains fd-bound and measured before no-replace publication` · V410-S05-I26-C01 | fd 결박·timestamp 측정·no-replace 출판의 정적 경계 | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |
| V410-S05-I27 | 제품 시작·종료 순서 | `src/application/media_server_application.cpp` · `RunMediaServerApplication`; `src/analysis/event_storage.cpp` · `EventStorageDispatcher::Stop`, `EventFrameBuffer::CancelPostEventWaits` | `S05 구성은 생산자 전에 bridge를 등록하고 의존성 종료 전에 drain한다`, `VerifyShutdownCancellation` · V410-S05-I27-C01, V410-S05-I27-C02, V410-S05-I27-C03, V410-S05-I27-C04 | 생산자 전 bridge 등록·시작실패/정상 4경로 조기 bridge drain·storage 미래 frame 대기 취소·접수 기록 drain 뒤 detach | 대상 | 대상: 별도 승인 후 녹화 연속 운용 | 대상: 별도 승인 후 누수·복구 장시간 관찰 | 비대상: UI 없어야 정상 |

## V410 GStreamer 실행 환경 개별 동작 등록

S05 후속 환경 보완이며 녹화 로직·UI 변경은 아니다. 실행 전 등록이며 결과는
`docs/release-test-records.md`에 별도 기록한다. fixture는 다른 OS 실측을 대체하지 않는다.

| 기능 ID | 개별 동작 | 구현·검증 연결 | 안정화 테스트 | 30분 테스트 | 120분 테스트 | UI 테스트·UI 존재 |
| --- | --- | --- | --- | --- | --- | --- |
| V410-ENV-01 | Linux 환경 불변 | env_common.sh / test_linux_unchanged | 대상 | 미진행: 이번 변경 비대상 | 미진행: 직접 경로 변경 없음 | 비대상: UI 없어야 정상 |
| V410-ENV-02 | Homebrew prefix·scanner 탐색 | env_common.sh / test_prefix_discovery, test_explicit_prefix | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-03 | GTK·Python만 제외 | gst_plugin_cache.py / test_filter | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-04 | 사용자 플러그인·공백 경로·우선순위 보존 | gst_plugin_cache.py / test_custom_paths, test_custom_so_plugins | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-05 | 캐시 재사용·갱신·동시 생성·상속 후 경로 추가 | gst_plugin_cache.py, env_common.sh / test_reapply, test_upgrade, test_concurrent, test_inherited_custom_paths | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-06 | 변조·잘못된 캐시 거부 | gst_plugin_cache.py / test_unsafe_cache, test_tampered_cache | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-07 | 전용 registry·명시 registry 유지 | env_common.sh / test_registry | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-08 | system 진단 모드·잘못된 모드 거부 | env_common.sh / test_system_profile, test_invalid_profile | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-09 | 로컬 설정 뒤 환경 적용 | build/start/foreground/test_all / test_override_order | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-10 | nohup·launchd 환경 전달과 실제 lifecycle | start_server.sh / test_nohup_environment, test_launchd_environment; verify_v410_s05_service_lifecycle.mjs / 실제 녹화·event link·restart·normal stop·cleanup | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-11 | 녹화 검증 명령 공통 적용·비미디어 CLI 무부작용 | server.sh, verify_v410_event_recording.sh / test_dispatch_environment, test_cli_no_gst_side_effects | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-12 | 실제 cold/warm 검색·44 factory·READY·무음 H264 | 공통 환경 적용 후 별도 실제 GStreamer 프로세스; fixture verifier와 구분 | 대상 | 미진행 | 미진행 | 비대상: UI 없어야 정상 |
| V410-ENV-13 | S05·빌드·등록·문서 회귀 | verify-v410-event-recording, v410_s05_inventory.test.mjs의 등록군 확장·총계/canonical/S05/중복/음수/소수/표 누락 검사, build, 문서/인벤토리 검증 | 대상 | 미진행: 기존 릴리즈 gate 유지 | 미진행: 기존 S05 판정 유지 | 비대상: 신규 UI 없음, 기존 릴리즈 gate 유지 |

## Current Coverage Status

이 절은 inventory 문서 자체의 coverage 상태입니다. 실제 안정화 테스트, 30분 soak, 120분 longrun, UI 풀테스트를 실행했다는 뜻이 아닙니다.

| 항목 | 현재 상태 | 결론 |
| --- | --- | --- |
| 기능 ID 목록 | 986개 기능 ID를 `UI-*`, `AUTH-*`, `SRC-*`, `RULE-*`, `EVT-*`, `CLIENT-*`, `MEDIA-*`, `LAB-*`, `SAFE-*`, `OPS-*`로 분리하고 exact-ID 집합을 고정 | ID/cardinality 목록은 current. 기존 semantic manifest closure는 REVIEW4-53 독립 재구축 전 완료 evidence가 아님 |
| 코드 로직 위치 | 기존 manifest가 986개 ID별 owner symbol→route/control→action→state→readback→verifier chain과 review reason/digest를 기록 | migration이 locator/edge/reason/approval을 함께 만든 historical source claim이며 REVIEW4-53에서 실제 call/data-flow로 독립 재구축 대기 |
| 제품 UI 위치 | UI 필요/간접 또는 UI absence boundary 441개 ID와 UI 테스트 영역 424개 manual case ID를 지정 | REVIEW4-56이 exact 424 기능별 input/control/action/state/readback/cleanup 설계를 닫았습니다. Requested/observed·completion·visual·Policy 독립 readiness는 REVIEW4-57~60 대기 |
| 안정화 테스트 매핑 | 기존 986개 ID에 `validateReview3CallChain` assertion과 verifier command를 지정 | 기존 mapping은 REVIEW4-53의 무관/generic/self-comparison negative를 통과하기 전 semantic 완료나 실행 PASS가 아님 |
| 30분 테스트 매핑 | 30분 대상 기능을 media/session/runtime 중심으로 분리 | 기준표 작성 완료 |
| 120분 테스트 매핑 | memory leak/runtime drift 조건부 대상 분리 | 기준표 작성 완료 |
| VA seed 데이터 | `test/fixtures/manual_ui_fulltest_va_seed_matrix.json`로 numeric ID/API payload 기준 full UI seed matrix를 고정 | 준비 기준일 뿐 실행 증거 아님 |
| UI 풀테스트 결과 | 기능 ID별 result template 기록란은 별도 문서가 관리 | 결과 문서 없이 inventory만으로 UI PASS 판정 불가 |
| Coverage gate | `./server.sh verify-feature-inventory-coverage`가 `media-server.feature-inventory-coverage.v1` report로 기능 ID별 연결을 점검 | `coverageStatus: covered/missing`, `executionEvidenceStatus: not-execution-evidence`, `missing coverage target` 누락 ID는 release gate에서 FAIL. covered는 mapping coverage이며 실행 PASS가 아님 |
| VLM current expansion | VLM route, control, action, runtime state, sidecar, privacy guard, feature-only retention과 v3.9 source baseline/feature completion inventory active roadmap, v3.8 operator-gated action pilot latest published baseline, v3.7 site-aware operations previous published baseline, v3.6 simulation input/run/dry-run/impact diff/safe apply readiness/field evidence adapter/default-off simulation explanation historical baseline, v3.5 live operations historical baseline을 현재 기능 ID에 연결 | 실행 증거 아님 |

## V390-REVIEW3-36 RulesJson Scope Decisions

`AnalysisDocumentRegistry::RulesJson()`에 남아 있던 두 `notImplementedYet` 문자열은 제품 기능
행이 아니었습니다. 아래 결정은 기능 row 수를 늘리지 않으며, JSON ledger
`test/fixtures/v390_review3_discovery_ledger.json`과
`./server.sh verify-v390-review3-discovery-ledger`가 source 경계를 대조합니다.

| 결정 ID | 기존 marker | disposition | inventory 영향 | 테스트 영역 | 결정 근거 |
| --- | --- | --- | ---: | --- | --- |
| V390-RULESJSON-NON-VA-AUTO-MATCH | automatic rule matching for non-VA streams | excluded-by-design | 0 | 안정화 | 저장 rule 선택은 명시적으로 VA가 활성화되어 analysis tap이 붙은 뒤에만 수행합니다. 비-VA media path에 분석을 자동 부착하면 제품 분석 경계를 바꾸므로 v3.9 기능에서 제외하고 미구현 광고 문자열을 제거했습니다. |
| V390-RULESJSON-RTSP-WEBRTC-LONGRUN | long-running RTSP/WebRTC route matching validation | transferred-to-test-condition | 0 | 120분 | 기존 route/profile matching의 duration evidence이며 제품 기능이 아닙니다. RTSP/WebRTC media path 변경 또는 선수 테스트 risk signal과 사용자 실행 승인이 있을 때 AGENTS 7.6.2의 조건부 120분 검증으로 수행합니다. 이번 단계에서는 실행 PASS로 기록하지 않습니다. |

두 결정 뒤 전체 기능 항목은 계속 986개입니다. Markdown ledger는 `AGENTS.md`를 별도 전문
감사하고, 나머지 tracked Markdown 173개에 대해 full-read byte count, SHA-256, 문서 분류,
명시 상태 marker, exact paragraph 중복, 조치를 파일별로 보존합니다. 이 정적 ledger는 문서
내용과 source marker coverage evidence일 뿐 UI 풀테스트·30분·120분 실행 evidence가 아닙니다.

## v3.9.0 Feature Completion, Structure Stabilization, and Test Model Preparation Coverage Mapping

이 절은 현재 active source target의 baseline/inventory 연결만 남깁니다. 아래 행은
실행 evidence가 아니며, feature discovery/dev, 구조 안정화 구현, 테스트 방식 전환
구현, UI 풀테스트, 30분/120분, published metadata, release action PASS로 승격하지
않습니다.

### Verification runner rebase Tasks 1–7 선등록 (2026-08-12)

최초 source는 `327afe0d4b3282400f1925252c59a53b87827224`이고 최초 actual RED는
`UI-001`의 `action redirect chain parent resourceType mismatch`입니다. 아래 행은
Task 8 Static 실행 전에 등록한 안정화 테스트 항목입니다. Recorded replay는 expected
value가 아닌 보조 회귀 evidence이고 actual browser/UI 풀테스트를 대체하지 않습니다.

| 기능 | 구현 파일·함수 | dispatch / positive boundary | negative boundary | 테스트 영역 및 실행 경계 |
| --- | --- | --- | --- | --- |
| V390 request capture-only recorder | `scripts/internal/v390_ui_request_event_recorder.mjs` `createRequestEventRecorder`, `captureSafely`, `objectIdentity`, `requestKindFor`, `snapshot` | `./server.sh verify-v390-ui-request-lifecycle-rebase-contract`; immutable request/response/finished/failed envelope, exact raw object identity, strict sequence/time/correlation capture | callback getter throw, missing/wrong resource type, explicit undefined projection, duplicate/foreign response, cross-case leak를 callback throw 없이 exhaustive capture error로 보존 | 안정화 `required`; 30분 `not-run`; 120분 `not-run`; UI `not-run` |
| V390 post-case request lifecycle evaluator | `scripts/internal/v390_ui_request_lifecycle_evaluator.mjs` `evaluateRequestLifecycle`, response exact-object binding, exact-one classification/census | 같은 lifecycle dispatch; actual-like positive `UI-001-bootstrap-redirect`, `UI-002-action-redirect`, representative API fetch, same-route rejection | callback-capture-error, missing-resource-type, wrong-redirect-parent, duplicate-response, stale-invocation, cross-action-leak와 raw/projected identity·redirect chain 결함을 fail-closed | 안정화 `required`; 30분 `not-run`; 120분 `not-run`; UI `not-run` |
| V390 native adapter callback capture integration | `scripts/internal/v390_ui_native_adapter.mjs` `createNativeRequestLifecycleLedger`, request/response callback recorder, immutable invocation ledger, memoized post-case evaluator | `verify-v390-ui-native-adapter-contract`, `verify-v390-ui-browser-callback-free-identifier-contract`, `verify-v390-ui-request-lifecycle-rebase-contract`; request-first/route-first 및 exact response identity | callback classifier/throw 재도입, global active-owner fallback, stale/cross-action ownership, subresource contamination, runtime-secret sink 부재를 거부 | 안정화 `required`; 30분 `not-run`; 120분 `not-run`; UI `not-run` |
| V390 one-case child finally summary | `scripts/internal/run_v390_ui_native_exact_cases.mjs` `finalizeCaseChildAttempt`, `buildMinimalCaseChildSummary`, `writeCaseChildSummaryAtomic`; `scripts/internal/v390_ui_native_exact_cases_lib.mjs` `createNativeExactCaseChildSummary` | `./server.sh verify-v390-ui-case-child-isolation-contract`; exactly one selected/attempted PASS 또는 ordinary FAIL summary, cleanup/source/policy-input binding, create-only atomic write | callback/lifecycle/DOM/API/rejection/timeout/cleanup/secret scan 실패, malformed summary, summary write failure 전용 infra marker, tainted disk artifact 제거·독립 rescan | 안정화 `required`; 30분 `not-run`; 120분 `not-run`; UI `not-run` |
| V390 canonical 424 child parent/failure census | `run_v390_ui_native_exact_cases.mjs` `runCanonicalExactParent`; `v390_ui_native_exact_cases_lib.mjs` `selectCanonicalParentCases`, `runCanonicalParentOrchestration`, `validateCanonicalParentChildSummary`, `validateCanonicalParentAcceptanceSummary` | `./server.sh verify-v390-ui-canonical-parent-isolation-contract`; ordered unique 424, ordinary FAIL 뒤 전수 시도, selected=attempted=424와 exhaustive census/firstFailure | malformed/missing/stale/duplicate/reordered/symlink/wrong-source/run/cleanup/actual child와 exit/status 모순 거부; only server bootstrap, port contamination, summary write가 infra-fatal | 안정화 `required`; 30분 `not-run`; 120분 `not-run`; UI `not-run` |
| V390 acceptance/Policy/final-integrity/launcher complete-census gate | `verify_v390_test_acceptance_bundle.mjs`, `v390_ui_policy_v4_evidence_producer.mjs` `evaluateCanonicalParentPolicyV4`/`producePolicyV4EvidenceFromCanonicalParent`, `v390_full_suite_eligibility_lib.mjs` `evaluateV390FullSuiteEligibility`, `v390_ui_native_exact_cases_lib.mjs` `qualifyCanonicalParentPolicyRows`/`validateCanonicalFinalIntegrityBindings`, `verify_v390_final_evidence_integrity.mjs`, `user_test_launcher_common.sh` | `verify-v390-test-acceptance-bundle-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-v390-ui-policy-v4-independence-contract`, `verify-v390-final-evidence-integrity-contract`, `verify-v390-user-test-launchers-contract`; exact 424 success만 eligible/qualified/UI PASS | partial/stale/defaulted/static/replay/pilot/diagnostic/synthetic parent·Policy rows, path/digest/run/source/cleanup drift, missing summary/false gate, retained secret를 fail-closed. Complete attempted-424 FAIL은 census integrity만 PASS 가능하고 UI/release는 FAIL | 안정화 `required`; 30분 `not-run`; 120분 `not-run`; UI `not-run` |

Task 8 사전 등록 시점 공식 generator invocation `0`, Policy/evidence producer actual
invocation `0`입니다. `./test_ui.sh`, actual exact 424, Policy v4 actual qualification,
30분, 120분은 실행하지 않았습니다. Task 8 recorded replay `548/548`은 auxiliary
Static으로만 실행 예정이며 actual completion evidence가 아닙니다.

#### Task 8 최종 Static ledger

| 항목 | 최종 evidence | 실행 경계 |
| --- | --- | --- |
| Semantic review | Candidate `e4d6e57c53ae975efbb46f24d24ec160a61ac188c3b67fce379386fb98b63b36`; reviewedOn `2026-08-12`; carry-forward 981 + independent 5 | 최종 package/decision/snapshot digest는 원자적 source-of-truth `test/fixtures/v390_review4_feature_semantic_source_approvals.json`에서 검증한다. 이 self-bound inventory에는 변동 digest를 복제하지 않는다 |
| Drift writer ledger | Read-only drift proof 뒤 공식 writer만 실행하고 native generator와 actual Policy producer는 실행하지 않음 | writer 호출 수와 transaction 전 실패 이력은 Task 8 실행 report에 보존한다. Actual browser evidence를 생성하지 않음 |
| Build/static | `build-gst-onnx/media_server` SHA-256 `ac86d34d309768e4b254f3b0275e476434389887fda9a1ccd124294342dc204c`, 17,511,664 bytes; lifecycle 10, child 35, parent 40, native 55, adapter 58, runtime 63, acceptance 32, launcher 21, integrity 15, Policy 28 및 inventory/docs/syntax/diff PASS | Static contract 결과이며 actual UI/Policy/release PASS가 아님 |
| Replay/actual | Recorded replay exact `548/548` auxiliary; actual exact 424 browser executed `0`/not-run `424`; `./test_ui.sh`, 30분, 120분 미실행 | Replay는 actual completion evidence를 대체하지 않음 |

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| v4.1.0 Recording Foundation 현재 범위 | 기존 canonical 986개와 S05 고정 ID 27개 분리 | `verify-v410-research-gate`, `verify-v410-entry-baseline`, `verify-v410-recording-contracts`, `verify-v410-recording-recorder`, `verify-v410-recording-catalog`, `verify-v410-recording-retention`, `verify-v410-event-recording`, `verify-project-inventory`, `verify-feature-inventory-coverage` | S05 local 구현·개별 등록·재실행·독립 결속 검증 완료. 이전 등록 누락 FAIL과 보정 이력은 release-test-records에 보존합니다. S06 timeline API/UI, 검색 관측, UI 풀테스트, 30분/120분, published metadata, release action PASS가 아닙니다 |
| v3.9.1 release correction | `OPS-163`, `SAFE-196` inherited scope | `verify-release-metadata`, `verify-v391-documentation-truth`, `verify-public-repo-readiness`, `verify-docs-links`, `verify-docs-ui-assets` | current source `3.9.1`, latest published `v3.9.0`의 metadata/docs/public evidence/UI asset correction입니다. 기능 ID·API/schema/media 동작을 추가하지 않으며 fresh build, 30분, exact UI 424/Policy v4, 120분, release action은 별도 evidence가 필요합니다. |
| v4.0.0 Local Operations Policy and Stabilization roadmap | `OPS-163`, `SAFE-196` inherited scope | `verify-v400-roadmap-contract`, `verify-v400-entry-baseline`, `verify-script-inventory`, `verify-project-inventory`, `verify-docs-links` | 과거 v4.0 로드맵 완료 문구를 현재 문서에 강제하지 않습니다. 구명령은 현행 `verify-release-metadata` 로컬 문서 검사로 연결되며 현재/미래 계획은 release context의 roadmap 문서를 따릅니다. 과거 실행·현재 승인·제품/릴리즈 PASS가 아닙니다. |
| v4.0.0 (1) v4.0.0 baseline 정렬 | `OPS-163`, `SAFE-196` inherited scope | `verify-v400-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets`, `verify-v400-roadmap-contract`, `verify-script-inventory`, `verify-project-inventory` | 구명령은 `VERSION`과 release context에 따른 현행 로컬 문서 정합성 검사입니다. 현재 source를 4.0.0으로 고정하지 않으며 과거 실행 결과나 원격 공개를 재판정하지 않습니다. |
| v4.0.0 (2) User Review Gate | `OPS-165`, `SAFE-198` inherited scope | `verify-v400-user-review-gate`, `verify-v400-roadmap-contract`, `verify-script-inventory`, `verify-project-inventory` | 과거 `approved-through-recorded-user-goals`를 현재 승인으로 재사용하지 않습니다. 구명령은 현행 로컬 문서 검사만 수행하고 작업·장시간·외부 변경 승인은 사용자 지시와 AGENTS를 따릅니다. 현재 승인·UI/장시간/릴리즈 PASS가 아닙니다. |
| v4.0.0 (3) 검증 계층 축소 규칙 | `OPS-166`, `SAFE-199`, `OPS-167`, `SAFE-200` inherited scope | `verify-v400-verification-layer-reduction`, `verify-v390-evidence-test-gate-prep`, `verify-script-inventory`, `verify-project-inventory` | 986/424/50/7 현행 정의, 기존 v400 명령 연결, wrapper/coverage의 비실행 경계와 지정 6개 REVIEW4 승인·소스 proof를 검사합니다. 과거 파일 개수·완료 표·전체 파일 hash 고정은 검사하지 않습니다. 정적 검사이며 제품/UI/30분/120분/원격 공개 PASS가 아닙니다. |
| v4.0.0 (4) 로컬 운영 정책 freeze | `OPS-181`, `SAFE-214` inherited scope | `verify-v400-local-ops-policy-freeze`, `verify-v390-deferred-product-owner-signoff`, `verify-v390-action-execution-deferral-decision`, `verify-v390-onvif-credential-provider-status`, `verify-v390-backup-recovery-handoff-validation`, `verify-v390-conditional-field-ai-decisions`, `verify-v390-reid-readiness-consistency`, `verify-v390-external-field-smoke-no-device-closure`, `verify-script-inventory`, `verify-project-inventory` | 5개 미구현/제외 기능의 기존 독립 결정·현재 false 토큰과 명령 연결을 검사합니다. field-smoke 자료의 비실행 상태는 실제 외부 검증 PASS가 아닙니다. 정적 검사이며 제품/UI/30분/120분/원격 공개 PASS가 아닙니다. |
| v4.0.0 (5) Incident OS 정책화 | `UI-062`, `EVT-064`, `SAFE-104`, `OPS-071` inherited scope | `verify-v400-incident-os-policy`, `verify-v320-unified-ops-events-workspace`, `verify-v320-resolution-search-metrics`, `verify-v310-replay-timeline-ui`, `verify-ops-event-review-inbox`, `verify-script-inventory`, `verify-project-inventory` | Ops 기본 메뉴·이벤트 workspace·Event POST 기존 선언과 검사 명령 연결을 확인합니다. 과거 v4.1.0 이월 표기를 현재 제품 금지 정책으로 적용하지 않습니다. 정적 검사이며 제품/UI/30분/120분/원격 공개 PASS가 아닙니다. |
| v4.0.0 (6) Evidence 운영 정책화 | `OPS-052`, `SAFE-082` inherited scope | `verify-v400-evidence-ops-policy`, `verify-v300-event-evidence-contract`, `verify-v300-feature-only-retention`, `verify-v300-retention-pin-cleanup`, `verify-script-inventory`, `verify-project-inventory` | 이벤트 이미지 sidecar의 실제 계약·저장 선언과 pin·dry-run·개인정보 fixture를 검사합니다. 별도 관리 녹화의 상시/이벤트 녹화·재생 지원을 금지하지 않습니다. 정적 검사이며 제품/UI/30분/120분/원격 공개 PASS가 아닙니다. |
| v4.0.0 (7) 로컬 운영 안정화 | `OPS-166`, `SAFE-199` inherited scope | `verify-v400-local-ops-stabilization`, `verify-v400-verification-layer-reduction`, `verify-v390-entry-baseline`, `verify-script-inventory`, `verify-project-inventory` | 이벤트 workspace 화면 소유·기존 bundle 검사 연결과 로컬 운영 명령 dispatch를 확인합니다. 과거 파일 개수·제목·수정 금지 상태를 고정하지 않습니다. 정적 검사이며 제품/UI/30분/120분/원격 공개 PASS가 아닙니다. |
| v4.0.0 (8) stabilization and release readiness | `OPS-163`, `SAFE-196` inherited scope | `verify-v400-release-readiness`, `verify-release-closeout-helper`, `verify-release-metadata`, `verify-script-inventory`, `verify-project-inventory` | 구명령은 현행 로컬 릴리즈 문서만 검사합니다. 당시 30분/UI PASS를 현재 결과로 출력하거나 현재 문서의 필수 문구로 요구하지 않습니다. 실제 테스트 판정·증거 승계·승인된 외부 작업은 별도이며 이 명령은 출시 가능 판정이 아닙니다. |
| V390-REVIEW4-65 bootstrap/action document redirect lifecycle 분리 | `OPS-169`, `SAFE-202`, canonical exact 424개·initial document hop 425개·request completion 391개·document form 11개와 latest runner-start RED | `verify-v390-ui-page-owned-request-lifecycle-contract`, `verify-v390-ui-action-request-background-ledger-contract`, `verify-v390-ui-document-form-response-binding-contract`, `verify-v390-ui-browser-callback-free-identifier-contract`, `verify-v390-ui-native-adapter-contract`, `verify-v390-ui-native-exact-cases-contract`, `verify-v390-ui-completion-oracle-contract`, `verify-v390-ui-native-diagnostic-trace-replay-contract`, `verify-v390-ui-remaining-actual-trace-replay-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-v390-test-acceptance-bundle-contract`, `verify-v390-final-evidence-integrity-contract`, `verify-script-inventory` | 시작 SHA `6c5c2f61...` latest actual은 canonical 실행 전 `424/0`, UI-001 `GET / → 302 → GET /login` bootstrap redirect에서 `bootstrap/redirect lifecycle mixing is forbidden`으로 중단됐습니다. Initial census는 redirect `1`·no redirect `423`, document form은 redirect `9`·same-route rejection `2`입니다. 분류기는 settling state, exact initial/form navigation invocation, action invocation/phase, request kind/resource type, redirectedFrom object chain을 함께 검증합니다. Bootstrap 두 hop은 `page/page/bootstrap/initial-page-load`, primary POST는 `action/explicit-action-registration/primary-action/primary-action`, action destination GET은 `page/document-navigation-ledger/document-navigation-chain/document-navigation-chain`이며 서로의 cardinality/ledger에 포함되지 않습니다. Missing/duplicate/cross-chain/stale/wrong invocation·object·status·Location·action correlation은 fail-closed이고 actual browser/diagnostic actual/`test_ui.sh`는 별도입니다 |
| v3.9.0 (1) v3.9.0 baseline 정렬 | `OPS-163`, `SAFE-196` | `verify-v390-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | source `3.9.0`, latest published `v3.8.0`, current roadmap `v3.9.0 Feature Completion, Structure Stabilization, and Test Model Preparation` 정렬 기준. v3.9 feature discovery/dev, UI 풀테스트, 30분/120분, published metadata, PR/main/tag/GitHub Release evidence와는 별도 gate입니다 |
| v3.9.0 (2) Feature Completion Inventory/Discovery Gate | `OPS-164`, `SAFE-197` | `verify-v390-feature-completion-inventory`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | v3.9 feature completion inventory scaffold, discovery source groups, disposition/test-area vocabulary, user review gate 경계 기준. 실제 feature discovery 완료, 기능 구현, 구조 안정화 구현, 테스트 방식 전환 구현, UI 풀테스트, 30분/120분, published metadata, PR/main/tag/GitHub Release evidence와는 별도 gate입니다 |
| v3.9.0 (3) User Review Gate / 개발 순서 확정 | `OPS-165`, `SAFE-198` | `verify-v390-user-review-gate`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | 출처 있는 역사 fixture의 승인 전 `pending-user-approval`/`blocked-before-user-approval`와 기록된 후속 `approved-through-recorded-user-goals`/`closed-with-evidence`를 구분합니다. 현행 정의·dispatch 연결과 과거 회귀 결과는 별개이며 현재 승인·개발 완료는 `not-assessed`입니다. |
| v3.9.0 (7) UI wrapper/result schema 오판 방지 | `OPS-166`, `SAFE-199` | `verify-v390-evidence-test-gate-prep`, `verify-ui-fulltest-one-shot`, `verify-feature-inventory-coverage`, `verify-script-inventory` | UI wrapper `wrapperResult`, `resultScope`, `uiFulltestEvidenceStatus`, `manualResultStatus`, `longrunStatus` schema와 문서 경계를 확인합니다. wrapper PASS를 UI 풀테스트 직접 조작, 30분/120분, manual result, published metadata evidence로 승격하지 않습니다 |
| v3.9.0 (8) feature inventory coverage wording 오판 방지 | `OPS-167`, `SAFE-200` | `verify-v390-evidence-test-gate-prep`, `verify-feature-inventory-coverage`, `verify-project-inventory`, `verify-script-inventory` | feature inventory coverage report가 `coverageStatus: covered/missing`와 `executionEvidenceStatus: not-execution-evidence`를 사용해 mapping coverage와 실행 PASS를 분리합니다 |
| v3.9.0 R1 / V390-ADD1-10 / V390-REVIEW2-31 AI-minimized server longrun first-fail runner | `OPS-168`, `SAFE-201` | `verify-v390-server-longrun`, `verify-v390-server-longrun-runner-contract`, `verify-v390-evidence-test-gate-prep`, `verify-runtime-media-longrun-trigger-matrix`, `verify-longrun-separation`, `verify-rc-release-gate` | 30분/120분 runner의 one command, fixed phase/case order, first failure 즉시 중단, later phase/case `not-run`, delegated predev first failure, context, 분리 stderr tail, reproduction command, cleanup/artifact policy를 `media-server.v390-server-longrun.v1` summary/report와 실행 fixture contract로 확인합니다. V390-REVIEW2-31은 `server-start-queue-256`/`integrated-smoke`/soak case/`main-runtime-idle`의 실제 delegated 결과를 parent `start-server`/`integrated-smoke`/`soak-case-loop`/`runtime-idle` ledger에 투영하고 실행 전 synthetic PASS가 없음을 start·smoke·runtime failure negative fixture로 검증합니다. fixture output은 `fixture-only-not-real-duration`이며 실제 30분/120분 longrun 실행 evidence가 아닙니다 |
| v3.9.0 R2 / V390-ADD1-07~09 native visible DOM UI automation exact case runner | `OPS-169`, `SAFE-202`, `UI-108`, `UI-109`, `UI-110`, `UI-111`, `UI-112`, `UI-113`, `UI-114`, `UI-115` | `verify-v390-ui-automation`, `verify-v390-ui-automation-report`, `verify-v390-ui-automation-runner-contract`, `verify-v390-ui-native-adapter`, `verify-v390-ui-native-adapter-contract`, `verify-v390-evidence-test-gate-prep`, `verify-ui-fulltest-one-shot`, `verify-manual-ui-evidence`, `verify-script-inventory` | case schema v3가 implementation manifest와 exact ordered 8개 ID/route를 대조합니다. bundled Playwright `playwright-native` adapter가 wait/click/fill/type/select/screenshot을 제공하며 fallback=false와 module/browser provenance를 기록합니다. runner는 trusted setup/primary action 뒤 exact-selector computed visibility/visible innerText만 `visible-dom-user-action-v1`으로 판정하고 source/script/outerHTML/whole-page marker를 배제합니다. failure/artifact/cleanup과 first-fail later `not-run`을 기록하며 `automationResult is not manual UI fulltest` 경계를 유지합니다 |
| v3.9.0 (25) / V390-ADD1-11 full-feature exact-ID UI automation coverage matrix | UI 테스트 영역 exact `manualUiCaseId` 424개 (`UI`/`AUTH`/`SRC`/`RULE`/`EVT`/`CLIENT`/`MEDIA`/`SAFE`) | `verify-v390-ui-automation-coverage`, `verify-v390-ui-automation-coverage-contract`, `verify-v390-ui-automation-report`, `verify-feature-implementation-evidence`, `verify-script-inventory` | exact ID 424개와 REVIEW4-58 correction 반영 workflow 분류 287/15/35/40/45/2, REVIEW4-57 canonical requested/runtime observed schema, REVIEW4-58 primary action completion oracle, REVIEW4-59 exact 80-probe visual matrix, REVIEW4-60 producer/qualifier 독립성을 보존합니다. Current status는 `exact-native-ready-current-not-run`이며 actual browser 실행 또는 UI PASS가 아닙니다 |
| V390-ADD1-12 Policy v4 UI evidence transition | `OPS-169`, `SAFE-202`, UI 테스트 영역 exact `manualUiCaseId` 424개 | `verify-ui-fulltest-evidence-policy-v4`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-v390-ui-policy-v4-independence-contract`, `verify-v390-ui-automation-report`, `verify-v390-ui-automation-coverage`, `verify-script-inventory` | Producer는 raw v2 action/network/readback/visual capture만 만들고 qualifier는 primary action, exact selector, request/response, semantic readback, visual measurement를 별도 구현으로 재계산합니다. REVIEW4-56~60 source readiness는 닫혔지만 actual 실행은 pass 0/not-run 424이며 UI PASS가 아닙니다 |
| V390-REVIEW2-22 Policy v4 canonical 424 exact-ID binding | `OPS-169`, `SAFE-202`, reviewed implementation evidence의 exact `manualUiCaseId` 424개 | `verify-ui-fulltest-evidence-policy-v4`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-feature-implementation-evidence`, `verify-v390-ui-automation-coverage-contract` | Policy v4 evaluator가 hash 대상 canonical/native manifest를 실제 파싱하고 reviewed implementation evidence와 test ID/feature ID/route/control-action을 대조합니다. Requested는 canonical API ownership route를 보존하고 observed는 product `screenRoute`와 runtime role·viewport·theme·DOM control state를 독립 기록해야 하며, 임의 424개 합성 ID·순서 drift·manifest 내용 drift는 full-suite PASS가 아닙니다 |
| V390-REVIEW2-23 Policy v4 evidence attestation | `OPS-169`, `SAFE-202`, canonical UI evidence case와 cross-cutting obligation | `verify-ui-fulltest-evidence-policy-v4`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-script-inventory`, `verify-release-evidence-index` | completion/visual/cross-cutting/redaction evidenceRef를 artifact root 안 실파일·bytes·SHA-256·content type·case/correlation ID에 연결합니다. Screenshot은 PNG chunk/CRC/IDAT decode, trace는 interaction trace schema와 trusted action/completion event, redaction은 실제 artifact scan과 scan output correlation을 검증하며 summary의 PASS boolean만으로 적격 판정하지 않습니다 |
| V390-REVIEW2-24 exact 424 native execution cases | `OPS-169`, `SAFE-202`, reviewed canonical exact `manualUiCaseId` 424개 | `verify-v390-ui-native-exact-cases`, `verify-v390-ui-native-exact-cases-contract`, `verify-feature-implementation-evidence`, `verify-script-inventory` | Policy v4 canonical ordered 424개를 prefix/range 없이 exact ID로 소비하고 product-screen route, native action plan, role/viewport/theme, state-oracle seed, screenshot/trace/console/server-log artifact plan을 개별 case에 고정합니다. API/raw JSON route는 product UI screen으로 정규화하고 `UI-018`은 negative route로 별도 판정합니다. Contract/fixture PASS는 actual 424 UI 실행 또는 Step 26 full-suite eligibility PASS가 아닙니다 |
| V390-REVIEW2-25 no-op action completion oracle | `OPS-169`, `SAFE-202`, exact native 424개와 legacy `UI-108`~`UI-115` | `verify-v390-ui-completion-oracle-contract`, `verify-v390-ui-native-exact-cases-contract`, `verify-v390-ui-automation-runner-contract`, `verify-script-inventory` | click/select/fill/type 같은 trusted action은 before/after DOM digest 변화 또는 action window의 network+DOM, persisted readback, EventRecord, server-log correlation 중 하나가 있어야 completion PASS입니다. 동작 전부터 있던 visible text와 동일 digest, unrelated network/log/readback, action 미실행은 FAIL입니다. Navigation/negative route는 response status+DOM 또는 explicit negative status oracle을 사용합니다. Contract fixture는 actual UI 실행 evidence가 아닙니다 |
| V390-REVIEW3-41 historical exact 424 case-native workflow | `OPS-169`, `SAFE-202`, exact `manualUiCaseId` 424개 | `verify-v390-ui-native-exact-cases`, `verify-v390-ui-native-exact-cases-contract`, `run-v390-ui-native-exact-cases --plan-only`, `verify-script-inventory` | 당시 workflow source claim을 보존합니다. REVIEW4-56이 actionable/form/persisted/read-only/hidden/negative 유형별 input/control/action/state/readback/cleanup을 다시 닫기 전 current readiness가 아닙니다 |
| V390-REVIEW3-42 historical semantic completion oracle | `OPS-169`, `SAFE-202`, exact native 424개/848 action plan | `verify-v390-ui-completion-oracle-contract`, `verify-v390-ui-native-exact-cases-contract`, `verify-v390-ui-native-adapter`, `verify-v390-ui-native-adapter-contract`, `verify-script-inventory` | 당시 request/readback contract를 보존합니다. REVIEW4-58이 실제 primary action과 독립 readback을 다시 결속하기 전 current oracle 완료가 아니며 contract/adapter 단기는 UI PASS가 아닙니다 |
| V390-REVIEW3-43 historical Policy v4 evidence producer | `OPS-169`, `SAFE-202`, exact native 424 case result와 case/suite artifact | `verify-v390-ui-policy-v4-producer-contract`, `verify-v390-ui-native-exact-cases-contract`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-script-inventory` | 당시 self-qualified producer source claim은 historical로 보존합니다. Current REVIEW4-60은 raw producer와 독립 qualifier로 대체됐으며 이 historical claim은 current UI PASS가 아닙니다 |
| V390-REVIEW3-44 historical responsive/theme/visual 판정 | `OPS-169`, `SAFE-202`, 320/390/760/1180×light/dark cross-cutting, video/overlay/clipping/contrast/focus | `verify-v390-ui-visual-evidence-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-script-inventory` | 당시 visual contract를 보존합니다. REVIEW4-59 대표 route와 `/client/live` ready video/overlay/crop/control matrix actual 실행 전 current visual readiness가 아닙니다 |
| V390-REVIEW3-45 historical canonical one-command acceptance | `OPS-168`, `SAFE-201`, `OPS-169`, `SAFE-202`, exact 424 v4 summary | `verify-v390-test-acceptance-bundle-contract`, `verify-v390-full-suite-eligibility-contract`, `verify-v390-final-evidence-integrity-contract`, `verify-script-inventory` | 당시 외부 runtime 입력 bundle contract를 historical source claim으로 보존합니다. Current REVIEW4-62 self-contained environment와 case lifecycle로 대체됐으며 이 행은 actual execution PASS가 아닙니다 |
| V390-REVIEW4-62 self-contained one-command acceptance | `OPS-179`, `SAFE-212`, exact 424 v4 summary | `verify-v390-user-test-launchers-contract`, `verify-v390-test-acceptance-bundle-contract`, `verify-v390-server-longrun-runner-contract`, `verify-v390-final-evidence-integrity-contract`, native UI contracts, `verify-script-inventory` | 네 root launcher가 인자 거부, contract preflight, server OS temp/UI repository-local transient/release canonical output, ephemeral port, direct 120 승인과 conditional release 120을 소유합니다. UI/release는 throwaway HTTP/RTSP server, all-role account/0600 state, Playwright/browser provenance, exact-only memory secret와 cleanup을 소유합니다. Raw `CAPTURED`와 Policy v4 `uiFulltestPass`는 분리되고 bootstrap/producer 실패도 exact ledger를 남기며 final integrity는 canonical report/child evidence hash를 직접 확인합니다. Launcher 15/15·acceptance 17/17·final-integrity 12/12 fixture는 actual PASS가 아닙니다 |
| V390-REVIEW3-46 current HEAD/artifact containment | `OPS-179`, `SAFE-212`, canonical acceptance child summaries/artifact root | `verify-v390-final-evidence-integrity-contract`, `verify-v390-test-acceptance-bundle-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-script-inventory` | Final integrity가 실행 시작/종료/current HEAD·branch·source-clean state, canonical command set/hash, child summary와 Policy source/artifact의 approved run-root realpath containment를 독립 검증해야 합니다. Summary 안 형식값과 path 문자열만 신뢰하지 않습니다 |
| V390-REVIEW3-47 historical exact readiness/historical isolation | `OPS-169`, `SAFE-202`, native exact 424 manifest, Policy v4 source binding | `verify-v390-current-ui-evidence-contract`, `verify-v390-ui-automation-coverage-contract`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-v390-final-evidence-integrity-contract` | 당시 positive 423+negative route 1/unsupported 0과 executed 0/not-run 424 분리를 기록한 historical source claim입니다. REVIEW4-56 workflow 설계는 닫혔고 57~60 readiness는 대기이며 audit-only historical root 거부 경계는 유지합니다 |
| V390-REVIEW2-26 Policy v4 full-suite eligibility integration | `OPS-169`, `SAFE-202`, canonical exact `manualUiCaseId` 424개 | `verify-v390-full-suite-eligibility-contract`, `verify-v390-test-acceptance-bundle-contract`, `verify-v390-final-evidence-integrity-contract`, `verify-ui-fulltest-evidence-policy-v4` | acceptance와 final integrity는 실행 bundle PASS와 UI full-suite 자격을 분리합니다. Exact 424 qualified case, fail/not-run/unsupported 0, actual Policy v4 `uiFulltestPass=true`가 모두 독립 evidence로 연결된 경우에만 automated/full evidence eligibility를 허용하며 legacy UI-108~115 8-case, plan-only, fixture, policy validator PASS만으로 승격하지 않습니다. 안정화 test mapping이며 실제 UI 풀테스트 실행 자체는 별도 UI 영역입니다 |
| V390-REVIEW2-27 current UI evidence hygiene | `OPS-169`, `SAFE-202`, canonical exact `manualUiCaseId` 424개 | `verify-v390-current-ui-evidence-contract`, `verify-v390-ui-automation-coverage`, `verify-v390-ui-automation-coverage-contract`, `verify-v390-final-evidence-integrity` | tracked placeholder video와 stale/duplicate/source-unbound summary를 historical manifest에 격리합니다. V390-REVIEW3-47 기준 current state는 native positive 423+negative route 1/unsupported 0 readiness와 pass 0/not-run 424 execution을 분리하며 audit-only historical PASS를 current evidence로 재사용하지 않습니다 |
| v3.9.0 R3 / V390-ADD1-06 actual test acceptance bundle | `OPS-179`, `SAFE-212`, `OPS-168`, `SAFE-201`, `OPS-169`, `SAFE-202` | 네 root launcher, launcher/acceptance/longrun contracts, exact/Policy/final integrity lower runner | Historical non-dry mode는 8-case UI/replay였습니다. Current individual launchers는 30분·120분·exact UI를 분리하고 release launcher는 build/feature→30분→exact 424 Policy v4→AGENTS 7.6.2 trigger-only 120분→cleanup/final integrity를 실행합니다. Trigger가 없으면 120은 `not-required`; direct 120 launcher는 호출 승인입니다. 외부 option/runtime/summary 주입은 허용하지 않습니다 |
| v3.9.0 (17) Evidence 13~14 final evidence integrity and independent rerun | `OPS-179`, `SAFE-212`, `OPS-168`, `SAFE-201`, `OPS-169`, `SAFE-202` | `verify-v390-final-evidence-integrity`, `verify-v390-test-acceptance-bundle-contract`, `verify-v390-ui-automation-runner-contract`, `verify-v390-server-longrun-runner-contract`, `verify-script-inventory` | canonical final bundle의 screenshot content dedupe, video placeholder 부재, child/filesystem/port 실측 cleanup, source commit SHA/branch/worktree, 실행 command 전수, first-failure stage/command/context를 검증합니다. 실패 후 재시도는 최초 진단 log hash/tail과 child failure/cleanup을 `first-failure.json`/`.md`에 보존합니다. source `8fe583d8` final은 30분 118/0·soak 22회·UI-108~115 8/8·replay 7/0·integrity 7/0·duplicate/placeholder 0입니다. exact 424개 UI 풀테스트, 조건 미충족 120분, published metadata, release action PASS가 아닙니다 |
| v3.9.0 (17) Development 15 VLM incident-to-rule provenance | `UI-110`, `RULE-112`, `LAB-126`, `SAFE-213`, `OPS-180` | `verify-v390-vlm-incident-rule-provenance`, `verify-v390-vlm-rule-suggestion-draft-bridge`, `verify-vlm-rule-suggestion-draft-workflow`, `verify-rule-ui` | sidecar 후보의 event/observation/source, candidate/kind, provider/model/prompt/privacy 출처를 optional `vlmProvenance`로 `/ops/rules` 수동 draft와 `/lab/analysis/rules/{id}` PUT 저장까지 전달하고 서버가 generated rule ID/save route 일치를 검증합니다. auto-save/apply, provider/runtime call, EventRecord/Event POST/WebRTC/SSE/WS/media contract 변경, UI 풀테스트, 30분/120분 PASS가 아닙니다 |
| v3.9.0 (17) Development 16 / REVIEW4-63 accountable deferred product owner sign-off | `SAFE-214`, `OPS-181` | `verify-v390-deferred-product-owner-signoff`, `verify-v390-deferred-product-owner-source-region-contract`, `verify-v390-truthfulness-status-vocabulary`, `verify-v390-action-execution-deferral-decision`, `verify-v390-backup-recovery-handoff-validation`, `verify-v390-conditional-field-ai-decisions`, `verify-v390-reid-readiness-consistency` | `.github/CODEOWNERS` effective rule의 실제 owner `@dhseo90`와 기능 역할을 분리합니다. Exact 5개는 action execution, persistent credential store, production restore, external VLM provider call, model-backed Re-ID이며 field smoke는 별도 조건부입니다. External VLM/Re-ID UI source evidence는 고유 locator, bounded-region SHA-256, region-local required token으로 결속하고 unrelated UI 변경에는 안정적이며 bounded semantic 변경에는 fail-closed입니다. Production/staging, product/field harness, Re-ID experimental source/supported release 경계를 보존하고 `post-v3.9-unassigned`, scheduled=false dependency를 검증합니다 |
| v3.9.0 (17) / V390-REVIEW2-33~35 Development 17 structure stabilization readiness | `SAFE-215`, `OPS-182` | `verify-v390-structure-stabilization-readiness`, `verify-v390-truthfulness-status-vocabulary`, `verify-v390-structure-stabilization-handoff`, `verify-v390-test-acceptance-bundle-contract` | Historical REVIEW4-51 readiness/decision은 승인 당시 record로 보존합니다. REVIEW4-64 Slice 32 completion graph는 SHA `215ce928...`/최대 mixed owner 10,156, 이후 current generated graph는 최대 10,173이며 둘 다 production 215·C++103·owner10·target2, violation0/SCC0/internal separation true입니다. Completion/current graph를 교환하거나 historical metric을 current 값으로 바꾸면 FAIL하며 REVIEW4-65 actual acceptance는 pending입니다. |
| V390-REVIEW3-48 actual 9-owner dependency graph | `SAFE-215`, `OPS-182`, actual C++ 148개/CMake cpp declared 74·default active 73 | `verify-v390-structure-stabilization-readiness`, `verify-v390-truthfulness-status-vocabulary`, `verify-project-inventory`, `verify-script-inventory` | 9개 declared owner를 actual file에 ordered exact mapping하고 단일 `media_server` target, external link, 32 include direction/witness hash, target 위반 25 direction, legacy core 역의존 3 edge, 8-owner SCC와 6 slice entry/exit binding을 검증합니다. 이 baseline은 target architecture conformant/refactor complete evidence가 아닙니다 |
| V390-REVIEW3-49 superseded historical structure execution scope decision | `SAFE-215`, `OPS-182`, V390-REVIEW3-48 actual graph metrics | `verify-v390-structure-stabilization-readiness`, `verify-v390-truthfulness-status-vocabulary`, `verify-v390-structure-stabilization-handoff` | 당시 v4.0.0 이관 결정을 보존한 historical record입니다. REVIEW4-51이 이를 supersede해 50~63 뒤 current v3.9.0에서 64를 실행하며, 어느 decision도 refactor complete evidence가 아닙니다 |
| V390-REVIEW4-50 current truth reset | `SAFE-218`, `OPS-185`, 통합 순번 1~35 source 판정과 REVIEW4-50 repository snapshot | `verify-v390-review4-truth-reset`, `verify-v390-ui-automation-coverage-contract`, `verify-project-inventory`, `verify-script-inventory` | 통합 순번 1~35를 source 구현 확인 18/부분 13/미완성 4로 고정하고 runtime/UI/long-run PASS와 분리합니다. Discovery source 606은 REVIEW4-50 snapshot이고 HTTP server 42,897줄, product UI script 10,217줄을 보존합니다. REVIEW4-52 이후 exact workflow readiness는 56~60 전 false, actual execution은 false입니다 |
| V390-REVIEW4-51 v3.9 actual refactor scope decision | `SAFE-219`, `OPS-186`, REVIEW4-64 execution approval | `verify-v390-review4-structure-scope-decision`, `verify-v390-structure-stabilization-readiness`, `verify-v390-truthfulness-status-vocabulary`, `verify-script-inventory` | 64번 actual refactor를 v3.9.0 current branch에서 50~63 완료 뒤 실행하도록 승인한 사용자 결정, base commit `027678ba`, branch 비생성 경계, 9 preserved contract와 6 ordered slice를 고정합니다. Decision PASS는 refactor 실행이나 65번 acceptance PASS가 아닙니다 |
| V390-REVIEW4-64 Slice 3 registry/domain execution | `SRC-001`~`SRC-068`, `SAFE-219`, `OPS-186` | `verify-ops-source-registry-api`, `verify-ops-source-lifecycle`, `verify-v390-onvif-source-view-atomicity`, `verify-v390-backup-recovery-handoff-validation`, `verify-v390-review4-structure-stabilization-execution` | Registry read-model auth dependency를 transport-neutral authorizer로 바꾸고 role/scope 의미, write/persistence, crash/restart를 보존합니다. Target 위반 20/SCC 8이며 feature evidence 8,752 drift와 Slice 4~6/65 acceptance는 미완료입니다 |
| V390-REVIEW4-64 Slice 4 UI workspace execution | `UI-102`, `SAFE-189`, `OPS-156`, `SAFE-219`, `OPS-186` | `verify-v390-action-execution-deferral-decision`, `verify-v380-ops-action-control-workspace-ui`, `verify-ops-client-ui`, `verify-v390-ui-native-exact-cases`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-v390-review4-structure-stabilization-execution` | Action Execution Deferral HTML/renderer를 focused UI owner로 이동하고 exact bytes, shared CSS SHA, DOM/test-ID/route/read-only 의미를 보존합니다. Static UI 28/0과 exact/Policy contract PASS는 실제 browser 424 실행이 아니며 feature evidence 8,752 drift와 Slice 5~6/65 acceptance는 미완료입니다 |
| V390-REVIEW4-64 Slice 5 VLM parser execution | `RULE-112`, `LAB-126`, `SAFE-213`, `OPS-180`, `SAFE-219`, `OPS-186` | `verify-v390-vlm-incident-rule-provenance`, `verify-v390-vlm-promotion-trust-boundary`, `verify-v390-vlm-evaluation-promotion-guard`, `verify-vlm-profile-storage`, `verify-v390-review4-structure-stabilization-execution` | Generic strict JSON을 core utility로, VLM provenance validator를 application service로 이동하고 duplicate/nested/no-write, record readback, generated ID/PUT route, restart quarantine, profile/promotion 의미를 보존합니다. SAFE-025 evidence binding과 8,752 current evidence drift는 Slice 6 blocker이며 provider/runtime/UI/longrun 실행 PASS가 아닙니다 |
| V390-REVIEW4-52 semantic document/source audit | `SAFE-220`, `OPS-187`, tracked Markdown 176개와 incomplete marker 전수 | `verify-v390-review4-semantic-discovery-ledger`, `verify-v390-review3-discovery-ledger`, `verify-project-inventory`, `verify-script-inventory` | SHA/byte/status marker만으로 review 완료를 판정하지 않습니다. AGENTS 별도, tracked Markdown 176개와 source marker 각각에 exact semantic role, actual owner, current/historical alignment, decision, source-backed evidence anchor를 저장하며 scripts/internal 일괄 분류, 미분류, stale current claim, 상충 수치를 거부합니다 |
| V390-REVIEW4-53 independent 986 semantic source audit | `SAFE-221`, `OPS-188`, feature inventory 986개 | `verify-v390-review4-feature-semantic-source-audit`, `verify-feature-implementation-evidence`, `verify-feature-semantic-closure-contract`, `verify-project-inventory` | 기존 review reason/digest/edge 선언을 입력 근거로 사용하지 않고 실제 source symbol span, dispatch/call reference, state mutation/read-model, verifier readback의 공통 contract token을 독립 추출합니다. File-scope/generic/shared owner, 무관 anchor, source proof 없는 invented edge, same-DOM expected/observed 자기 비교, generator가 locator·edge·reason·approval을 함께 만드는 경로를 거부합니다 |
| V390-REVIEW4-54 Analysis Registry failure atomicity | `SAFE-217`, `OPS-184` | `verify-v390-analysis-registry-durable-write`, `verify-analysis-state` | 신규 target `0640`과 기존 mode exact 보존, same-directory rollback snapshot, durable prepared/committed marker, parent-directory fsync commit point를 사용합니다. 12 mutation의 success 12, 9-stage HTTP 500 이전 상태 108, fault-cleared single retry 108, 4-point crash/restart 48, temp/transaction artifact 0을 actual HTTP/file/restart readback으로 검증합니다. Auth 전용 verifier는 operator secret 부재로 미실행이며 UI 풀테스트, 30분/120분, release action evidence가 아닙니다 |
| V390-REVIEW4-56 exact 424 product workflow design | `OPS-169`, `SAFE-202`, canonical exact `manualUiCaseId` 424개 | `verify-v390-ui-native-exact-cases`, `verify-v390-ui-native-exact-cases-contract`, `run-v390-ui-native-exact-cases --plan-only`, `verify-feature-implementation-evidence`, `verify-script-inventory` | REVIEW4-56 최초 분류 뒤 REVIEW4-58 handler 전수 대조로 RULE-016/073/075를 persisted transaction으로 교정해 current exact 424는 read-only 287/form-submit 15/persisted-mutation 35/actionable 40/hidden-disabled 45/negative-route 2입니다. 실제 input/seed, tracked exact control anchor+file digest 또는 explicit not-applicable proof, exclusive endpoint/local action, independent state/readback와 runtime-required readback step, inverse/no-op cleanup, AUTH cross-route action role을 요구합니다. 일반 div/list/link를 class 이름만으로 disabled 처리하지 않고 literal secret, mixed form status, `body`/route-root, selector-null generic, generic `interact`, `submit:false`, self-compare를 거부합니다. Contract·plan-only 424는 actual browser full-suite, Policy v4 eligibility, 30분/120분 evidence가 아닙니다 |
| V390-REVIEW4-57 canonical requested/observed schema | `OPS-169`, `SAFE-202`, canonical/native exact `manualUiCaseId` 424개 | `verify-v390-ui-native-exact-cases-contract`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-v390-ui-automation-coverage-contract`, `verify-script-inventory` | Canonical requested(`route/accountRole/viewport/theme/controlAction`)와 runtime observed(`screenRoute/accountRole/viewport/theme/controlAction/provenance`)를 서로 다른 exact typed projection으로 고정합니다. API ownership route를 browser product screen route로 혼용하거나 `role`/observed `route` 별칭, requested control 복사, 누락·추가 field, adapter tool/engine drift가 있으면 거부합니다. 58 completion oracle·59 visual matrix·60 Policy 독립성 및 actual browser 실행 PASS는 별도입니다 |
| V390-REVIEW4-58 primary action completion oracle | `OPS-169`, `SAFE-202`, canonical/native exact `manualUiCaseId` 424개 | `verify-v390-ui-completion-oracle-contract`, `verify-v390-ui-native-exact-cases-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-script-inventory` | 최초 navigation GET을 primary action 완료로 재사용하지 않고, action ID/correlation ID/exact control selector에 결속한 unique exact request ID·method·concrete path·status 또는 handler별 local postcondition과 별도 fresh runtime DOM/persisted/EventRecord/server-log readback을 함께 요구합니다. V2 raw observation을 evaluator가 판정하며 manifest expected/observed 자기 비교, wrong fixture/selector/request, duplicate request, initial navigation 선택은 FAIL입니다. Contract/plan-only는 actual 424 UI PASS가 아닙니다 |
| V390-REVIEW4-59 representative visual matrix | `OPS-169`, `SAFE-202`, `UI-009`~`UI-017`, `UI-022`, `CLIENT-019`~`CLIENT-021` | `verify-v390-ui-visual-evidence-contract`, `verify-v390-ui-native-adapter-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-v390-current-ui-evidence-contract` | 독립 plan이 10 route×4 viewport×2 theme=80을 요구합니다. Screenshot pixel 정보량과 실제 product theme/geometry/contrast/focus/overflow를 재계산하고 `/client/live` 모든 8 variant에 동일 tile VA session/answer, live frame progress, contain content rect, placeholder/control containment를 요구합니다. Contract PASS는 actual 80 browser capture나 exact 424 UI, 30분/120분 PASS가 아닙니다 |
| V390-REVIEW4-65 post-action visual owner lifecycle | `OPS-169`, `SAFE-202`, canonical exact `manualUiCaseId` 424개와 latest actual `UI-109` RED | `verify-v390-ui-post-action-visual-owner-contract`, `verify-v390-ui-native-adapter-contract`, `verify-v390-ui-native-diagnostic-trace-replay-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-script-inventory` | Primary completion mode request/local/navigation `391/28/5`와 document redirect 9, local route transition 2, navigation 5를 canonical-derived census로 고정합니다. Action 후 source가 visible이면 exact source owner를 유지하고 hidden/detached면 같은 navigation epoch의 visible document owner를 사용하며, 선언된 route change는 visible destination owner만 허용합니다. Missing/duplicate/wrong selector·route·epoch/hidden destination은 fail-closed이고 latest `107 PASS / UI-109 FAIL / 316 not-run`은 replay-only RED입니다. Contract/replay는 새 actual browser나 Policy v4 qualification PASS가 아닙니다 |
| V390-REVIEW4-65 request-action ownership scope correction | `OPS-169`, `SAFE-202`, canonical exact `manualUiCaseId` 424개와 latest actual `UI-009` RED | `verify-v390-ui-request-action-ownership-scope-contract`, `verify-v390-ui-exact-oracle-runtime-contract`, `verify-v390-ui-native-adapter-contract`, `verify-v390-ui-native-exact-cases-contract`, `verify-v390-ui-completion-oracle-contract`, `verify-v390-ui-native-diagnostic-trace-replay-contract`, `verify-v390-ui-remaining-actual-trace-replay-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-v390-ui-policy-v4-independence-contract`, `verify-v390-test-acceptance-bundle-contract`, `verify-v390-final-evidence-integrity-contract`, `verify-script-inventory` | 최신 SHA-bound actual `424/8/7/1/416`, first failure `UI-009`의 `nested request action ownership is forbidden`을 RED로 보존합니다. Canonical census는 primary request/local/navigation `391/28/5`, independent readback `421`, readback 비대상 negative route `3`입니다. 모든 행은 `bootstrap-settling → source-before-frozen → primary-action → independent-readback → post-action-observation`을 사용하며 같은 action helper는 explicit context를 받고 다른 action은 이전 scope 종료·attestation 뒤 시작합니다. Missing/duplicate/nested/stale/wrong action·case·phase/cleanup은 fail-closed이고 case-ID 예외·nesting·stack·silent auto-close가 없습니다. Contract/replay PASS는 actual browser/`test_ui.sh` 또는 release PASS가 아닙니다 |
| V390-REVIEW4-65 action request/page background ledger separation | `OPS-169`, `SAFE-202`, canonical request completion 391개와 latest actual `UI-010` RED | `verify-v390-ui-action-request-background-ledger-contract`, `verify-v390-ui-request-action-ownership-scope-contract`, `verify-v390-ui-native-adapter-contract`, `verify-v390-ui-exact-oracle-runtime-contract`, `verify-v390-ui-native-exact-cases-contract`, `verify-v390-ui-completion-oracle-contract`, `verify-v390-ui-native-diagnostic-trace-replay-contract`, `verify-v390-ui-remaining-actual-trace-replay-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-v390-test-acceptance-bundle-contract`, `verify-v390-final-evidence-integrity-contract`, `verify-script-inventory` | SHA `a470638e...` actual `424/9/8/1/415`에서 declared `GET /ops/dashboard` 자체는 1/1 correlation PASS였지만 동시 refresh 7/7이 primary action/correlation을 상속한 결함을 RED로 보존합니다. 391 census는 GET/POST/PUT/DELETE `268/25/92/6`, literal/template-materialized `281/110`, document-form/exact-api-fetch `11/380`입니다. Route interceptor는 manifest envelope와 explicit initiating request object/sequence만 action-owned로 claim하고 bootstrap/polling/SSE/WS/background refresh는 source owner/phase를 가진 page ledger에 남깁니다. Same endpoint도 first explicit registration/object identity로 분리하며 missing/duplicate/leak/wrong method·path·status·object·phase/cardinality는 fail-closed입니다. EVT-004 inner correlation은 byte-identical preserve하고 actual browser/`test_ui.sh`는 별도입니다 |
| V390-REVIEW4-65 document-form initiating response binding | `OPS-169`, `SAFE-202`, canonical document-form 11개와 latest actual `UI-002` RED | `verify-v390-ui-document-form-response-binding-contract`, `verify-v390-ui-action-request-background-ledger-contract`, `verify-v390-ui-post-action-visual-owner-contract`, `verify-v390-ui-native-adapter-contract`, `verify-v390-ui-native-exact-cases-contract`, `verify-v390-ui-completion-oracle-contract`, `verify-v390-ui-native-diagnostic-trace-replay-contract`, `verify-v390-ui-remaining-actual-trace-replay-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-v390-test-acceptance-bundle-contract`, `verify-v390-final-evidence-integrity-contract`, `verify-script-inventory` | SHA `81d3ec3d...` actual `424/2/1/1/422`의 UI-002 `action response cardinality mismatch: 0/1`을 RED로 보존합니다. Canonical 11 census는 POST initiating response 1/1, redirect 9·same-route rejection 2이며 method/path/status/Location/final route를 고정합니다. Envelope는 submit 전에 설치되고 `page.on("request")`에서 exact Playwright Request를 claim하며, `page.on("response")`의 `response.request()` 동일 객체만 primary response로 결속한 뒤 bounded promise barrier가 완료되어야 finalize합니다. Redirect destination GET은 page-owned document-navigation-chain ledger만 소유합니다. Missing/duplicate/reordered/wrong object·status·path·Location·destination/late response와 pending waiter/timer는 fail-closed이며 case-ID 예외, path-only match, sleep/retry/timeout 증가는 없습니다. Actual browser/`test_ui.sh`는 별도입니다 |
| V390-REVIEW4-65 browser callback free-identifier boundary | `OPS-169`, `SAFE-202`, canonical exact 424개와 request branch 391개, latest actual `UI-002` RED | `verify-v390-ui-browser-callback-free-identifier-contract`, `verify-v390-ui-action-request-background-ledger-contract`, `verify-v390-ui-request-action-ownership-scope-contract`, `verify-v390-ui-native-adapter-contract`, `verify-v390-ui-exact-oracle-runtime-contract`, `verify-v390-ui-native-exact-cases-contract`, `verify-v390-ui-completion-oracle-contract`, `verify-v390-ui-native-diagnostic-trace-replay-contract`, `verify-v390-ui-remaining-actual-trace-replay-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-v390-ui-policy-v4-independence-contract`, `verify-v390-test-acceptance-bundle-contract`, `verify-v390-final-evidence-integrity-contract`, `verify-script-inventory` | Source `f8f819c0...` actual `424/2/1/1/422`의 UI-002 `assert is not defined`를 immutable SHA-bound RED로 보존합니다. `scripts/internal` 130 callsite/28 file 전수 census와 browser-evaluated callback 14개는 serialized argument/result schema와 Web API만 사용하고 Node-side validation은 callback 밖에서 수행합니다. 격리 VM mock-browser가 source serialization 뒤 모든 callback과 canonical 424/request 391 branch를 실행하며 missing argument, wrong schema/result, `ReferenceError`를 거부합니다. `window.assert`, case-ID 예외, catch-pass가 없고 UI-001 action/page/background ledger와 correlation leak zero를 보존합니다. Actual browser/`test_ui.sh`는 별도입니다 |
| V390-REVIEW4-60 Policy v4 producer/qualifier independence | `OPS-169`, `SAFE-202`, exact `manualUiCaseId` 424개와 80-probe visual plan | `verify-v390-ui-policy-v4-independence-contract`, `verify-v390-ui-policy-v4-producer-contract`, `verify-ui-fulltest-evidence-policy-v4-contract`, `verify-v390-ui-automation-coverage-contract`, `verify-script-inventory` | Producer의 trust/completion/visual/current-source 자기선언을 제거하고 raw v2 ledger만 보존합니다. 별도 qualifier가 exact action/selector/correlation, unique request/response, fresh semantic readback, requested/observed, visual measurement를 재계산하며 56~59 결함 fixture를 거부합니다. Source readiness는 actual exact 424 browser·80-probe capture·30분/120분 PASS가 아닙니다 |
| V390-REVIEW4-64 continuation Slice 2 principal view boundary | `SAFE-219`, `OPS-186`, Auth/UI renderer 경계 | `verify-v390-product-ui-principal-view-boundary`, `verify-auth-bootstrap`, `verify-auth-users`, `verify-auth-routes`, `verify-v390-ops-product-ui-renderer-owner`, `verify-v230-ui-renderer-module-decomposition`, `verify-ops-client-ui`, `verify-v390-review4-structure-stabilization-execution` | Stable-contract DTO가 display/role/scopes/capability만 소유하고 transport adapter가 기존 principal 판정을 보존합니다. HTML 15개 byte baseline, Auth 19/0·72/0·146/0, static UI 28/0, target 위반 20을 확인하지만 exact 424 actual UI·30분·120분·REVIEW4-65 PASS는 아닙니다 |
| V390-REVIEW4-64 continuation Slice 3 source request parser owner | `SAFE-219`, `OPS-186`, source/media parser 경계 | `verify-v390-source-request-parser-owner`, `verify-codecs`, `verify-route-profiles`, `verify-analysis-state`, `verify-v290-final-contract-freeze`, `verify-event-post --mode schema`, `verify-webrtc-va-metadata`, `verify-sse-metadata`, `verify-ws-metadata`, `verify-v390-review4-structure-stabilization-execution` | Shared parser를 ingress transport에서 core utility로 byte-equivalent 이동하고 create/attach/RTSP 세 consumer, route/file-root/source-kind/WHEP/YouTube/error 의미를 고정합니다. Focused 5/0, codec 67/0/3, route 8/0, analysis 181/0, metadata 9/0·8/0·5/0·9/0과 target 위반 19/SCC 6을 확인하지만 external disabled 3건, exact 424 actual UI, 장시간, parked evidence, REVIEW4-65 PASS는 아닙니다 |
| V390-REVIEW4-64 continuation Slice 4 CMake internal target separation | `SAFE-219`, `OPS-186`, build/runtime topology | `verify-v390-cmake-internal-target-separation`, `build`, `verify-server-start-modes`, `verify-codecs`, `verify-route-profiles`, `verify-analysis-state`, `verify-v390-review4-structure-stabilization-execution` | Composition executable 2 source와 runtime STATIC library 77 source(기본 76)를 중복·누락 없이 분리하고 optional source/compile definition/external link를 runtime에 보존합니다. Focused 5/0, build 100%, start 10/0, codec 67/0/3, route 8/0, analysis 181/0과 CMake target 2/internal separation true를 확인하지만 source dependency/SCC/server debt, parked evidence, exact 424 actual UI, 장시간, REVIEW4-65 PASS는 아닙니다 |
| V390-REVIEW4-64 continuation Slice 5 stable contract leaf | `SAFE-219`, `OPS-186`, Event/metadata contract | `verify-v390-stable-contract-leaf-boundary`, `build`, `verify-analysis-state`, `verify-event-post --mode schema`, `verify-webrtc-va-metadata`, `verify-sse-metadata`, `verify-ws-metadata`, `verify-v390-review4-structure-stabilization-execution` | Stable DTO의 stdafx/service 역참조를 제거하고 `AnalysisEvent` 23개 field/order/default를 contract owner에 보존합니다. Focused 5/0, build 100%, analysis 181/0, Event/WebRTC/SSE/WS 9/0·8/0·5/0·9/0과 위반 17/SCC 3을 확인하지만 남은 dependency/server debt, parked evidence, exact 424 actual UI, 장시간, REVIEW4-65 PASS는 아닙니다 |
| V390-REVIEW4-64 continuation Slice 6 analysis query owner | `SAFE-219`, `OPS-186`, rule/profile/overlay query contract | `verify-v390-analysis-query-owner-boundary`, `build`, `verify-analysis-state`, `verify-route-profiles`, `verify-rtsp-va-overlay-policy`, `verify-webrtc-va-metadata`, tracker research, discovery, structure verifier | `analysis_query` header/source를 rollback-equivalent bytes와 `ingress` public namespace 그대로 analysis owner로 이동하고 SessionManager/RTSP/WebRTC exact 세 consumer와 current verifier source path를 결속했습니다. Focused 5/0, build 100%, analysis 181/0, route 8/0, overlay/metadata 6/0·8/0, tracker 12/0·10/0, discovery 7/0, structure 15/0이며 위반 15/SCC 2는 중간 결과입니다. core↔analysis, 40,832줄 server, parked evidence, exact 424/장시간/REVIEW4-65는 미완료입니다 |
| V390-REVIEW4-64 continuation Slice 7 core-media analysis port inversion | `SAFE-219`, `OPS-186`, tap/runtime/media/metadata lifecycle | `verify-v390-core-media-analysis-port-inversion`, build/start/source parser/LAB core/source lifecycle/codec/route/analysis/Event POST/RTSP overlay/WebRTC/SSE/WS/CMake/structure verifier | Core→analysis 10개 witness를 제거하고 attach limit, 통합 media/auxiliary lease, reused ref drain, provider close-and-wait, final-lease-only file cleanup을 결속했습니다. Focused 11/0과 실제 source mutation 24건 rejection, build 100%, start 10/0, LAB/source lifecycle, codec 67/0, route 8/0, analysis 181/0, Event/RTSP/WebRTC/SSE/WS 9/0·6/0·8/0·5/0·9/0을 통과했습니다. production 162/C++ 80, 위반 14/SCC 0은 cycle closure이며 남은 direction/server/evidence 때문에 REVIEW4-64/65 완료는 아닙니다 |
| V390-REVIEW4-64 continuation Slice 8 stable contract owner realignment | `SAFE-219`, `OPS-186`, analysis/media/RTSP byte-stable contracts | `verify-v390-stable-contract-owner-realignment`, `verify-v390-stable-contract-leaf-boundary`, `verify-v390-core-media-analysis-port-inversion`, build/analysis/final-contract/Event POST/RTSP/WebRTC/SSE/WS/structure verifier | Stable owner를 dependency-free presentation leaf 하나로 축소하고 analysis/media/RTSP contract를 실제 owner로 정렬했습니다. Media facade를 추가하되 public bytes/schema는 보존했습니다. Focused 6/0, predecessor 5/0·11/0, build 100%, analysis 181/0, metadata 9/0·6/0·8/0·5/0·9/0이며 production 163/C++ 80, 위반 10/SCC 0입니다. 남은 direction/server/evidence 때문에 REVIEW4-64/65 완료는 아닙니다 |
| V390-REVIEW4-64 continuation Slice 9 public contract/interface owner realignment | `SAFE-219`, `OPS-186`, product UI/ONVIF/Ops/VLM public contracts, strict JSON domain path | `verify-v390-public-contract-interface-owner`, build, stable/analysis predecessor, VLM promotion/profile/provenance, ONVIF/action/S06/UI/freeze/structure verifier | Public presentation/application contract surface를 implementation owner와 분리 분류하고 strict JSON을 domain 경로로 물리 이동했습니다. Focused 6/0과 mutation 7건, build 100%, actual VLM HTTP/reload/no-write를 통과했습니다. Graph 163/C++80, edge20, 위반6/SCC0입니다. 10→6은 physical path 1개와 classifier 정렬의 합이며 broad source dependency 감소 또는 REVIEW4-64/65 완료 evidence가 아닙니다 |
| V390-REVIEW4-64 continuation Slice 10 core-media registry/rule port | `SAFE-219`, `OPS-186`, WebRTC published source/RTSP vaRule 경계 | `verify-v390-core-media-registry-rule-port`, `verify-v390-core-media-analysis-port-inversion`, `verify-v390-public-contract-interface-owner`, build, codec/route/analysis/overlay/WebRTC/freeze/structure verifier | WebRTC registry를 core-media 경로로 물리 이동하고 RTSP vaRule lookup을 injected port로 역전했습니다. Focused 5/0과 조기 return·순서·숨은 edge mutation, build 100%, codec 67/0/3, route 8/0, analysis 181/0, overlay 6/0, WebRTC 8/0을 통과했습니다. Graph 163/C++80, edge19, 위반5/SCC0이며 server/evidence debt 때문에 REVIEW4-64/65 완료 evidence가 아닙니다 |
| V390-REVIEW4-64 continuation Slice 11 split-safe server source bundle | `SAFE-219`, `OPS-186`, verifier/source-owner 결속 | `verify-v390-webrtc-http-server-source-bundle`, 170 consumer syntax, build, public/core/action/Ops/live/VLM/structure verifier | Rollback-bound 170파일/188 direct read를 ordered bundle로 이관하고 single-file SHA/bytes/lines, fixture callback, duplicate/missing/ambiguous fail-closed를 고정했습니다. Focused 6/0과 격리 mutation, syntax 170/0, build 100%, registered regression을 통과했습니다. 비프로덕션 Slice이라 graph 163/C++80, edge19, 위반5/SCC0, server40,840은 불변이며 physical split/evidence/REVIEW4-65를 대체하지 않습니다 |
| V390-REVIEW4-64 continuation Slice 12 physical server split | `SAFE-219`, `OPS-186`, transport mixed-owner line threshold | `verify-v390-webrtc-http-server-physical-split`, `verify-v390-webrtc-http-server-source-bundle`, build, public/core/action/UI/VLM/analysis/codec/route/overlay/metadata/freeze/structure verifier | 40,840줄 monolith를 implementation 5개와 private detail header로 분리하고 type/enum/function/default/constexpr/ODR/CMake target·graph 결속을 변이 검증합니다. Original-line logical bundle로 170 consumer 의미를 보존하고 one-shot generator는 제거했습니다. Focused/bundle 6/0·6/0, build, analysis 181/0을 통과했습니다. Stale listener evidence 폐기 후 fresh current binary에서 authenticated codec 67/0/3, route/VA/RTSP overlay/metadata 8/0·4/0·6/0·8/0을 재확인하고 2.1 MiB run artifact와 listener를 정리했습니다. Graph 168/C++84, edge19, 위반5/SCC0, target2, mixed max10,156이며 남은 위반/evidence/REVIEW4-65는 open입니다 |
| V390-REVIEW4-64 continuation Slice 13 analysis runtime port | `SAFE-219`, analysis/core dependency boundary | `verify-v390-analysis-runtime-port-boundary`, build, core-media/public-owner, analysis-state, ReID readiness/advanced tracking, VA replay/events, freeze, structure | 148개 config/default의 exact manifest와 AppConfig 무-shadow 상속, 모든 config/command/debug delegation, analysis owner의 `app_config::`/utility 직접 의존 0을 변이 검증합니다. 독립 리뷰 P0에서 드러난 transitive `stdafx` false PASS를 dependency-free defaults owner로 수정했습니다. Focused 5/0, build, core/public 11/0·6/0, analysis181, ReID12와 actual HTTP10, replay15, VA event31, freeze10을 통과했습니다. Graph 172/C++85, edge18, 위반4/SCC0이며 남은 transport/evidence/REVIEW4-65는 open입니다 |
| V390-REVIEW4-64 continuation Slice 14 transport runtime config | `SAFE-220`, transport/core-utility boundary | `verify-v390-transport-runtime-config-boundary`, build, source-bundle, physical-split, auth-routes, ReID readiness/advanced tracking, analysis-state, freeze, structure | Dependency-free exact 68-field snapshot, composition 1:1 mapping/DI, debug/stream-key callback, fourteen-field readiness normalization과 direct/transitive/alias/relabel/policy mutation을 검증합니다. Focused5, bundle/physical6/6, Auth146, ReID12/actual10, analysis181, freeze10 통과입니다. Graph 173/C++85, edge17, 위반3/SCC0이며 transport→analysis/core-media/domain과 parked evidence/REVIEW4-65는 open입니다 |
| V390-REVIEW4-64 continuation Slice 15 VLM profile JSON document boundary | `SAFE-023`~`SAFE-025`, transport/domain strict parser 경계 | `verify-v390-strict-json-service-boundary`, `verify-vlm-profile-storage`, `verify-vlm-privacy-transfer-guard`, `verify-vlm-runtime-opt-in-contract`, build, structure | Opaque application-service document가 strict duplicate/nested/trailing/type/null 의미를 보존하고 transport direct `StrictJson*`를 제거합니다. Focused5, profile6, privacy6, build/structure를 통과했으며 graph 175/C++86, edge17, 위반3/SCC0, transport→domain witness3→2입니다. Runtime 제품 4/4 뒤 SAFE-025 parked evidence binding 1건은 final evidence blocker로 남아 REVIEW4-64/65 완료 evidence가 아닙니다 |
| V390-REVIEW4-64 continuation Slice 16 Source/View application boundary | `SRC-001`~`SRC-068`, `MEDIA-025`, `MEDIA-026`, `SAFE-219`, `OPS-186` | `verify-v390-source-view-application-boundary`, `verify-ops-source-registry-api`, `verify-v390-onvif-source-view-atomicity`, `verify-ops-source-lifecycle`, `verify-webrtc-va-metadata --help`, public/transport/bundle/physical/structure gates | Exact Source 16·PublishedView 12필드와 15 operation, success-only output overwrite, null/failure 보존을 compiled fake-domain harness로 확인합니다. WebRTC는 GStreamer 1.28+ close reply, external signaling 직렬화, weak callback/active drain, strong ref를 결속합니다. Non-REPLIED 객체의 process-lifetime quarantine과 이후 restart-required Start 차단은 detached retry/unsafe unref/신규 누적을 금지합니다. MEDIA-026 4×8 accepted ICE/DELETE race와 전체 actual source registry 5회로 SIGABRT·late-callback 경계를 확인합니다. Graph 178/C++87, edge17, 위반3/SCC0, transport→domain witness2→1이며 남은 방향/parked evidence/REVIEW4-65는 open입니다 |
| V390-REVIEW4-64 continuation Slice 17 Appearance readiness application boundary | `LAB-125`, `SAFE-214`, `OPS-181`, `SAFE-219`, `OPS-186` | `verify-v390-appearance-readiness-application-boundary`, `verify-v390-reid-readiness-consistency`, `verify-v390-conditional-field-ai-decisions`, `verify-reid-advanced-tracking`, `verify-analysis-state`, transport/bundle/physical/contract/structure gates | Dependency-free raw 14-input/redacted 14-output DTO, exact lower/trim/min normalization, canonical analysis delegation을 확인합니다. Compiled OpenSSL/ONNX 2개와 actual HTTP 10-case가 application service를 통과하고 raw path/SHA/provenance/embedding/crop 비노출과 session/execution false 경계를 유지합니다. Graph 180/C++88, edge17, 위반3/SCC0, transport→analysis witness18→17이며 방향/parked evidence/REVIEW4-65는 open입니다 |
| V390-REVIEW4-64 continuation Slice 18 Category catalog application boundary | `LAB-001`, `RULE-017` | `verify-v390-category-catalog-application-boundary`, `verify-v390-review4-lab-core-api`, predecessor appearance, analysis/transport/bundle/physical/structure gates | Dependency-free 7-field DTO, canonical 10-entry order, final compact JSON의 7-key order와 UTF-8 SHA를 compiled/actual HTTP 양쪽에서 결속합니다. Transport 10파일 direct analysis 재도입과 graph count/allowed/witness hash mutation을 거부합니다. Graph 182/C++89, edge17, 위반3/SCC0, transport→analysis witness17→16이며 나머지 방향/parked evidence/REVIEW4-65는 open입니다 |
| V390-REVIEW4-64 continuation Slice 19 VLM observation application boundary | `LAB-036`, `LAB-043`, `RULE-048`, `LAB-061`, `LAB-070` | `verify-v390-vlm-observation-application-boundary`, actual LAB/provenance/analysis, sidecar/Ops review/draft/v260 review, predecessor/bundle/physical/structure gates | Dependency-free query/result/summary/rule DTO, canonical default store path, 전필드 mapping과 raw observation/candidate body를 결속합니다. Transport 10파일 direct store 결속은 0입니다. Graph184/C++90, edge17, 위반3/SCC0, transport→analysis16→15이며 parked manifest와 나머지 방향은 open입니다 |
| V390-REVIEW4-64 continuation Slice 20 Incident memory application boundary | `UI-039`, `UI-042`, `UI-045`, `EVT-041`, `LAB-067`, `LAB-069`, `SAFE-045`, `SAFE-048`, `SAFE-052` | `verify-v390-incident-memory-application-boundary`, v250 projection/index/semantic/similar/owner, v260 productization, predecessor/bundle/physical/structure gates | Dependency-free projection/search/hit DTO와 canonical event/audit projection→privacy 차단→forced local fallback index→search/highlight use-case를 결속합니다. Transport 10파일 raw incident-memory 결속은 0입니다. Graph186/C++91, edge17, 위반3/SCC0, transport→analysis15→14이며 parked evidence와 나머지 방향은 open입니다 |
| V390-REVIEW4-64 continuation Slice 21 Event POST application boundary | `SAFE-001`, `EVT-001`, `OPS-170`, `LAB-005`, `MEDIA-001`, `MEDIA-006` | `verify-v390-event-post-application-boundary`, actual `verify-event-post` disabled/schema/queue/recovery, core-port, WebRTC metadata, RTSP overlay, final contract, predecessor/bundle/physical/structure gates | Dependency-free source/event/action/bbox/status DTO, exact dispatcher read-set, status JSON bytes와 Record→Post→Ops alert/metadata order를 결속합니다. Canonical dispatcher bytes는 불변이고 transport raw dispatcher 결속은 0입니다. Graph188/C++92, edge17, 위반3/SCC0, transport→analysis14→13이며 parked evidence와 나머지 방향은 open입니다 |
| V390-REVIEW4-64 continuation Slice 22 image codec application boundary | `LAB-026`, `LAB-027`, `MEDIA-001`, `MEDIA-006` | `verify-v390-image-codec-application-boundary`, `verify-image-analysis`, `verify-v390-review4-lab-core-api`, `verify-redaction`, analysis/final-contract/predecessor/bundle/physical/structure gates | Dependency-free frame/JPEG DTO의 pixel format·metadata·binary byte 양방향 mapping과 decode1/encode4 call을 결속합니다. Path 승인 및 HTTP 응답 policy는 rollback-equivalent입니다. Graph190/C++93, edge17, 위반3/SCC0, transport→analysis13→11이며 parked evidence와 나머지 방향은 open입니다 |
| V390-REVIEW4-64 continuation Slice 23 Analysis Rule domain port boundary | `RULE-001`~`RULE-123`, transport/application/domain port 경계 | `verify-v390-analysis-rule-private-declaration-boundary`, `verify-v390-analysis-registry-durable-write`, analysis/public/source-view/final-contract/image/Event POST/bundle/physical/structure gates | Canonical 네 함수는 domain source에만 정의하고 application callback adapter가 transport backend를 one-time port로 결속합니다. Compiled harness가 incomplete/same/different configure, 선행 bind 충돌 no-change, callback 순서, public/application 양쪽 mapping, null과 기존 exception 전파를 검증하고 실제 transport backend body swap mutation, transport canonical definition, analysis→transport link를 거부합니다. Graph194/C++95, edge16, 위반2/SCC0이며 transport→domain direction은 제거됐고 transport→analysis/core-media 및 parked evidence는 open입니다 |
| V390-REVIEW4-64 continuation Slice 24 Analysis frame application boundary | detector/tracker/close-object/static·live overlay | `verify-v390-analysis-frame-application-boundary`, `verify-image-analysis`, `verify-redaction`, `verify-tracker-stability`, analysis/build/structure gates | Application source가 detector lifecycle, tracker 14필드·kind/class, close-object projection, overlay debug/timing/render를 소유합니다. Transport concrete include/call 3개는 0이고 actual image20/redaction4/tracker3/analysis181을 통과했습니다. Close-object matrix의 기존 default-on 미승격/외부 fixture 부재는 non-gate로 분리했습니다. Graph196/C++96, edge16, 위반2/SCC0, transport→analysis11→8/core-media4 불변이며 전체64/65와 parked evidence는 open입니다 |
| V390-REVIEW4-64 continuation Slice 25 VA metadata application boundary | SSE/WS/WebRTC filter·runtime/present/missing metadata | `verify-v390-va-metadata-application-boundary`, `verify-sse-metadata`, `verify-va-metadata-sidechannel`, `verify-ws-metadata`, `verify-webrtc-va-metadata`, analysis/build/structure gates | Application source가 filter9/sync11/build mapping, canonical schema, runtime 최대16회 events-first byte-budget, WebRTC 고정 옵션과 missing PTS/timestamp/zero sync를 소유합니다. Actual SSE5/side-channel5/WS9/WebRTC8/analysis181을 통과했습니다. Graph198/C++97, edge16, 위반2/SCC0, transport→analysis8→6/core-media4 불변이며 전체64/65와 parked evidence는 open입니다 |
| V390-REVIEW4-64 continuation Slice 26 Analysis query·overlay application boundary | profile/query resolve·overlay request/options/timing/attachment | `verify-v390-analysis-frame-application-boundary`, `verify-v390-analysis-query-owner-boundary`, `verify-v390-core-media-analysis-port-inversion`, `verify-v390-analysis-runtime-port-boundary`, `verify-webrtc-va-metadata`, `verify-rtsp-va-overlay-policy`, analysis/build/bundle/physical/structure gates | Application source가 canonical query/profile과 concrete overlay attachment를 소유하고 empty provider attach fail-closed를 보존합니다. Transport matched→snapshot→missing, Record→Post→metadata 순서를 mutation-oracle로 고정했습니다. Actual WebRTC8/RTSP6/analysis181을 통과했습니다. Graph198/C++97, edge16, 위반2/SCC0, transport→analysis6→4/core-media4 불변이며 전체64/65와 parked evidence는 open입니다 |
| V390-REVIEW4-64 continuation Slice 27 Event Feature Search application boundary | EventRecord/FeatureSet/Evidence/Review index·Search DSL·Ops/Integrator query | `verify-v390-event-feature-search-application-boundary`, `verify-v300-feature-search-index`, `verify-v300-search-dsl-query-convert`, `verify-v310-scoped-integrator-search-api`, analysis/build/bundle/physical/structure gates | Dependency-neutral application service가 canonical rebuild/DSL/query/search/result를 소유합니다. Exact transport wiring과 전체 two-record DTO/ordered feature/evidence matrix, URL/structured query 및 privacy RED mutation 10종을 결속했습니다. Focused6, index7, DSL7, Integrator8, analysis181 PASS입니다. Graph200/C++98, edge16, 위반2/SCC0, transport→analysis4→3/core-media4 불변이며 전체64/65와 parked evidence는 open입니다 |
| V390-REVIEW4-64 continuation Slice 28 Event Storage application boundary | Event record query·snapshot·compaction·compacted-file lifecycle·dispatch | `verify-v390-event-storage-application-boundary`, `verify-ops-event-records-scope`, `verify-v300-event-evidence-contract`, `verify-v310-event-clip-contract`, `verify-v310-scoped-integrator-search-api`, analysis/build 및 closure gates | Dependency-neutral application DTO/service가 canonical query, snapshot, compaction, compacted-file list/resolve/delete/cleanup과 dispatch mapping을 소유합니다. Transport는 query parsing/Auth/HTTP/JSON과 Record→POST→metadata 순서를 유지하고 canonical Stop은 composition root에 둡니다. Default `source_kind`/`route` `*`와 resolve failure overwrite를 compiled RED로 결속해 focused6, evidence9, clip10, Integrator8, analysis181, actual Ops HTTP/compaction/browser, bundle6, physical6, structure15, script11, docs0 PASS입니다. Graph202/C++99, edge16, 위반2/SCC0, transport→analysis3→2/core-media4 불변이며 전체64/65와 parked evidence는 open입니다 |
| V390-REVIEW4-64 continuation Slice 29 Event Rule application boundary | stored rule snapshot·evaluation·keyed/ephemeral runtime lifecycle·result accessors | `verify-v390-event-rule-application-boundary`, build, analysis/SSE/side-channel/WS/WebRTC/RTSP/structure 및 closure gates | Standard-only forward-declared PIMPL application이 canonical snapshot→evaluation, keyed map/mutex와 acquire/release, SSE/WS ephemeral runtime, annotated result/events/counts/metrics/tracking accessors를 소유합니다. Transport flags/JSON/Record→POST→alert·metadata/overlay/detach 5-key 순서는 유지하며 direct engine/runtime/apply/map은 0입니다. 문맥별 friend/public manifest와 omission RED 보강 후 focused6, build100, standalone header, analysis181, SSE5, side-channel5, WS9, WebRTC8, RTSP6, predecessor85, bundle6, physical6, structure15, script11, docs0 PASS입니다. Graph204/C++100, application37/16, edge16, 위반2/SCC0, transport→analysis2→1/core-media4 불변이며 Slice29는 완료됐지만 전체64/65와 parked evidence는 open입니다 |
| V390-REVIEW4-64 continuation Slice 30A Analysis Session read application boundary | Analysis Session snapshot/result/frame/active read DTO·port·adapter·mapping | `verify-v390-analysis-session-read-application-boundary`, build, analysis/SSE/side-channel/WS/WebRTC/RTSP/LAB core/source health/structure/diff/listener gates | Standard-only read port/service, canonical adapter와 internal mapping을 추가해 transport canonical read 71→0을 달성했습니다. 호출은 Snapshot11/Snapshots54/Wait2/LatestFrame1/LatestFrameAndResult1/ActiveTapCount2이고 Event Rule/VA/overlay/JSON/Ops/SSE/WS/WebRTC가 DTO를 소비합니다. Parser/exact binding transient verifier 실패를 수정한 뒤 focused6/0, structure15/0, build100%, analysis181/0, SSE5/0, side-channel5/0, WS9/0, WebRTC8/0, RTSP6/0, LAB core PASS, source health6/0, diff PASS, listener0입니다. Graph208/C++101, application41/C++17, edge17, 위반2/SCC0, transport→analysis1/core-media4, graph SHA `7b589b4df78580e71edbf7e49a5d5953e454a475c50c98a5e1a33db23ebd1f8c`, policy SHA `808cf2395f6d8f8871bc33ae1691d3ed615a5907b23a782bbcacfedd80a315d2`입니다. Attach/Detach/create/provider open은 Slice30B에 남아 64는 진행 중이고 65는 미착수입니다 |
| V390-REVIEW4-64 continuation Slice 30B Analysis Session lifecycle application boundary | Attach/Detach lifecycle DTO·port·canonical adapter·legacy types facade | `verify-v390-analysis-session-lifecycle-application-boundary`, build, analysis/SSE/side-channel/WS/WebRTC/RTSP/Ops lifecycle/LAB core/structure/cleanup/diff/listener gates | Standard lifecycle port와 data-only legacy application types facade가 Attach4/Detach1/helper15를 소유합니다. Request4/attach8/detach5 explicit mapping, `removed=true` exact5 runtime release와 RTSP/read/lifecycle/provider shared canonical identity를 검증합니다. Hidden value-type completeness build 실패는 facade로 수정해 build100%, focused anchor/transitive adapter blocker는 수정 후6/0입니다. Analysis181/SSE5/side5/WS9/WebRTC8/RTSP6, Ops lifecycle/LAB core/structure15 PASS, cleanup/diff PASS/listener0입니다. Graph212/C++102, application45/C++18, edge16, 위반1/SCC0, transport→analysis0/core-media4, graph SHA `dc68a9bacd49888a89f5689eff85fff8a48a3244596a2aafbd765a3e812017e9`, policy SHA `808cf2395f6d8f8871bc33ae1691d3ed615a5907b23a782bbcacfedd80a315d2`입니다. Core-media4가 남아 64는 진행 중이고 65는 미착수입니다 |
| V390-REVIEW4-64 continuation Slice 32 WebRTC media application boundary | WebRTC media deep DTO·opaque egress/source session port·canonical adapter | `verify-v390-webrtc-media-application-boundary`, `verify-v390-review4-structure-stabilization-execution`, source bundle, physical split, build, analysis-state 및 predecessor/runtime follow-up gates | Standard-only deep DTO와 opaque session port, canonical adapter가 SessionManager·WebRTC egress/source session·source registry 결속을 transport 밖으로 옮깁니다. Transport→core-media 4→0, application→core-media4, graph215/C++103, 위반0/SCC0, SHA `215ce9282593945dc820171348eabc2f06814ce2be4b2abe1dbd632919dd820a`입니다. Focused8/8, predecessor40/40, structure15/15, bundle6/6, physical6/6, build100%, analysis181/181, ICE8/8, codec67/67(외부3 제외), SSE5/5, side5/5, WS9/9, WebRTC metadata8/8, RTSP6/6, Ops lifecycle/source health와 LAB core PASS입니다. 최종 semantic review의 verifier false-PASS P1 1건은 exact mapping과 paired-swap·descriptor omission RED로 수정했습니다. Auth-off codec의 Bash 3.2 empty-array nounset 후속을 수정·RED 결속했고 cleanup 파일30개/32,763바이트 및 listener0을 확인했습니다. Slice32/64 구조 개발 완료 evidence이며 parked evidence를 확정하는 65 독립 acceptance PASS는 아닙니다 |
| V390-REVIEW4-61 duration·120분·cleanup 실측 | `OPS-168`, `OPS-179`, `SAFE-201`, `SAFE-212` | measurement/longrun/launcher/acceptance/final integrity contracts | Longrun v2가 monotonic duration/exact iteration과 runner-owned ephemeral port를 결속합니다. AGENTS 7.6.2 classifier는 media path, source worker, shared stream, metadata fanout, cleanup/port lifecycle 및 upstream signal을 분리하고 release auto-run은 trigger가 있을 때만 선택합니다. Unit/fixture PASS는 실제 30분/120분/UI evidence가 아닙니다 |
| v3.9.0 (17) Development 18 external field smoke no-device closure | `SAFE-216`, `OPS-183` | `verify-v390-external-field-smoke-no-device-closure`, `verify-v390-truthfulness-status-vocabulary`, `verify-v390-conditional-field-ai-decisions`, `verify-v380-field-connector-evidence-package` | TURN/WHEP, ONVIF 실기기, 외부 VLM/provider가 환경 부재로 `conditional-not-run`이며 external network/endpoint/credential/device/provider 접촉과 artifact 생성이 없고 field/release PASS를 주장하지 않음을 검증합니다 |
| v3.9.0 R4 longrun runner role alignment | `OPS-168`, `SAFE-201` | `verify-v390-longrun-runner-role-alignment`, `verify-runtime-media-longrun-trigger-matrix`, `verify-longrun-separation`, `verify-rc-release-gate`, `verify-v390-server-longrun-runner-contract` | `verify-predev`를 legacy/compatibility runner로 보존하고 `verify-v390-server-longrun`을 release-grade first-fail runner로 채택합니다. Runtime/media trigger matrix row의 30분/120분 server longrun trigger는 `verify-v390-server-longrun --duration-minutes 30/120`을 가리키며, R1 30분 runner actual final과 historical `verify-predev` evidence를 서로 대체하지 않습니다 |
| v3.9.0 R5 / V390-ADD1-07~09 UI automation report replay guard | `OPS-169`, `SAFE-202`, `UI-108`, `UI-109`, `UI-110`, `UI-111`, `UI-112`, `UI-113`, `UI-114`, `UI-115` | `verify-v390-ui-automation-report`, `verify-v390-ui-automation-report-replay-guard`, `verify-v390-ui-automation-runner-contract`, `verify-script-inventory` | v3 replay는 exact 8개 ID/route, trusted interaction executed, visible target, exact-selector assertion pass/visibility/source boundary, failure evidence, artifact files, console 허용 사유, first-fail 이후 `not-run`을 검증합니다. R5에서는 `artifactPreservationReason`을 누락 artifact 대체 evidence로 인정하지 않으며 replay PASS는 UI 풀테스트 직접 조작 PASS가 아닙니다 |
| v3.9.0 (10) AI-minimized UI automation adapter 기준 | `OPS-169`, `SAFE-202` | `verify-v390-evidence-test-gate-prep`, `verify-ui-fulltest-one-shot`, `verify-manual-ui-evidence`, `verify-script-inventory` | 무료 UI automation adapter 후보와 failure report 필드 기준을 문서/test-source로 고정합니다. Playwright/Selenium/SikuliX 후보 검토 기준이며 실제 UI 풀테스트 직접 조작 PASS가 아닙니다 |
| v3.9.0 (11) ONVIF credential/provider status summary | `UI-108`, `SRC-065`, `SAFE-203`, `OPS-170` | `verify-v390-onvif-credential-provider-status`, `verify-ops-client-ui` | `/ops/api/onvif/credential-provider-status`와 `/ops/sources`가 primary provider `none`, fallback `in-memory-fixture`, persistent/external secret store defer, secret/reference value 비노출 상태를 Ops-only read-only summary로 표시합니다. ONVIF 실기기 credential success, persistent secret store, source/view write, UI 풀테스트 직접 조작, 30분/120분, field smoke PASS가 아닙니다 |
| v3.9.0 (12) / V390-ADD1-05 + V390-REVIEW4-55 ONVIF source/view paired save | `UI-109`, `SRC-066`, `SAFE-204`, `OPS-171` | `verify-v390-onvif-source-view-atomicity`, `verify-v390-onvif-live-import-persist-decision`, `verify-ops-client-ui` | import draft `notSaved:true`와 one-shot=false는 유지하고, 명시적 operator save만 `/ops/api/onvif/channels/{channelId}`에서 양쪽 선검증·single lock·durable prepared/committed marker·private rollback snapshot으로 처리합니다. actual HTTP/file 19개 case가 first/second failure와 4 crash point의 bytes/existence/mode exact recovery, restart/retry, transaction artifact 0을 확인합니다. ONVIF 실기기, UI 풀테스트 직접 조작, 30분/120분, field smoke PASS가 아닙니다 |
| v3.9.0 (13) VLM rule suggestion draft bridge | `UI-110`, `RULE-111`, `SAFE-205`, `OPS-172` | `verify-v390-vlm-rule-suggestion-draft-bridge`, `verify-vlm-rule-suggestion-draft-workflow`, `verify-rule-ui` | `/ops/api/vlm/rule-suggestion-draft-bridge`와 `/ops/rules`가 incident review provenance를 기존 VLM rule suggestion draft-only/manual-save workflow로 연결합니다. rule/profile registry write, auto-apply, runtime/provider call, client/viewer exposure, EventRecord/Event POST/WebRTC/SSE/WS/media schema 변경, UI 풀테스트 직접 조작, 30분/120분 PASS가 아닙니다 |
| v3.9.0 (14) / V390-ADD1-03 VLM evaluation promotion trust boundary | `UI-111`, `LAB-123`, `SAFE-206`, `OPS-173` | `verify-v390-vlm-promotion-trust-boundary`, `verify-v390-vlm-evaluation-promotion-guard`, `verify-vlm-evaluation-result-workflow`, `verify-vlm-profile-storage` | `/ops/api/vlm/evaluation-results`와 `/ops/api/vlm/profiles`가 동일한 서버 소유 catalog revision/digest를 사용합니다. 클라이언트는 candidate reference만 제출하고 서버가 status/result/provenance를 생성하며 option/model/prompt binding과 active 조건을 검증합니다. runtime/provider/sidecar 호출, client/viewer 노출, EventRecord/Event POST/WebRTC/SSE/WS/media schema 변경, UI 풀테스트 직접 조작, 30분/120분 PASS가 아닙니다 |
| V390-REVIEW3-39 VLM structural profile quarantine | `UI-111`, `LAB-038`, `LAB-051`, `SAFE-206`, `OPS-173` | `verify-v390-vlm-promotion-trust-boundary`, `verify-v390-vlm-evaluation-promotion-guard`, `verify-vlm-profile-storage`, `verify-vlm-privacy-transfer-guard`, `verify-vlm-runtime-opt-in-contract` | Save와 reload가 strict structural JSON 및 canonical VLM profile envelope validator를 공유합니다. 모든 object scope decoded duplicate key, malformed/trailing JSON, nested top-level shadow를 거부하고 exact schema/ID, provider/model/runtime/privacy, privacyGuard, activation, runtimeContract side effects, invariants, forbidden key를 재검증합니다. 기존 14 HTTP+structural save 7+reload quarantine 13이며 runtime/provider call이나 schema/media 변경은 없습니다 |
| V390-REVIEW3-39 VLM incident provenance reload canonicalization | `UI-110`, `RULE-112`, `LAB-126`, `SAFE-213`, `OPS-180` | `verify-v390-vlm-incident-rule-provenance`, `verify-v390-vlm-rule-suggestion-draft-bridge`, `verify-vlm-rule-suggestion-draft-workflow`, `verify-rule-ui` | Rule PUT의 top-level optional `vlmProvenance`를 strict parse하고 active/archive EventRecord와 VLM observation sidecar의 actual record에 대조합니다. Forged·duplicate·nested-only·stale·deleted provenance는 persist 전 no-write로 거부하며 restart도 server record를 재조회해 invalid persisted rule을 quarantine합니다. Auto-save/apply, provider/runtime call, event/media/API schema 변경은 없습니다 |
| V390-REVIEW3-40 delegated exact phase ledger | `OPS-168`, `SAFE-201` | `verify-v390-server-longrun-runner-contract`, `verify-v390-server-longrun`, `verify-predev` | Parent runner가 delegated predev summary의 fixed start/smoke/runtime ID, 각 soak iteration의 5-case exact order, global uniqueness, summary count/status와 누락·중복·순서·unknown ID를 검증합니다. Contract fixture는 실제 30분/120분 duration evidence가 아닙니다 |
| V390-REVIEW2-30 ONVIF byte-exact transaction rollback | `UI-109`, `SRC-066`, `SAFE-204`, `OPS-171` | `verify-v390-onvif-source-view-atomicity`, `verify-v390-onvif-live-import-persist-decision`, `verify-onvif-live-import-contract` | Paired save 전에 source/view 파일의 존재·raw bytes·mode를 캡처하고 source/view write failure에서 교체된 대상만 atomic snapshot restore합니다. Unknown extension/whitespace, create/update, source-only/view-only, first/second replace failure와 rollback failure를 분리 검증하며 API/schema/media 경계는 유지합니다 |
| v3.9.0 (15) backup/recovery handoff validation | `UI-112`, `SRC-067`, `SAFE-207`, `OPS-174` | `verify-v390-backup-recovery-handoff-validation`, `verify-v340-staging-restore-validation-harness`, `verify-v330-ops-backup-recovery-source-handoff` | `/ops/api/source-registry/staging-restore-validation-handoff`와 `/ops/sources`가 source registry, PublishedView, source health, viewer scope staging restore checklist/result artifact contract를 표시합니다. production restore cutover, SourceRegistry/PublishedView write, automatic recovery, client exposure, UI 풀테스트 직접 조작, 30분/120분 PASS가 아닙니다 |
| v3.9.0 (16) action execution deferral decision | `UI-113`, `EVT-087`, `SAFE-208`, `OPS-175` | `verify-v390-action-execution-deferral-decision`, `verify-v380-ops-action-control-workspace-ui`, `verify-v380-default-off-action-explanation` | `/ops/api/actions/execution-deferral-decision`와 `/ops` Action Control Workspace가 `defer-all-action-writes`, source recheck/client notice/rule apply deferred, approval-gated execution disabled를 표시합니다. action execution, source recheck, client notice send, rule apply, request/approval/readiness/outcome/receipt persist, external delivery, UI 풀테스트 직접 조작, 30분/120분 PASS가 아닙니다 |
| v3.9.0 (17) field evidence bridge | `UI-114`, `SRC-068`, `MEDIA-027`, `LAB-124`, `SAFE-209`, `OPS-176` | `verify-v390-conditional-field-ai-decisions`, `verify-v380-field-connector-evidence-package`, `verify-v350-field-evidence-intake` | `/ops/api/field-evidence/bridge-decision`와 `/ops` dashboard가 external endpoint/credential/provider field evidence를 approval-only minimal evidence bridge로 분리합니다. field smoke, endpoint/credential probe, provider call, source/view/EventRecord/Ops audit write, raw endpoint/credential/provider material, media/schema 변경, UI 풀테스트 직접 조작, 30분/120분 PASS가 아닙니다 |
| v3.9.0 (18) / V390-ADD1-04 / V390-REVIEW2-32 Re-ID readiness consistency | `UI-115`, `LAB-125`, `SAFE-210`, `OPS-177` | `verify-v390-reid-readiness-consistency`, `verify-v390-conditional-field-ai-decisions`, `verify-reid-advanced-tracking`, `verify-analysis-state` | `/ops/api/analysis/reid-assist-decision`와 extractor factory가 `InspectAppearanceModelReadiness`를 공유하여 regular file, SHA 형식·읽기·일치, trim provenance, OpenSSL·ONNX Runtime을 판정합니다. NoOp fallback은 `Enabled=false`, stats disabled, request/queued/completed/drop 0이며 TrackStateManager의 Enabled guard가 worker start, crop build, async enqueue를 차단합니다. Ops UI는 preflight와 session load/execution을 분리하고 raw path/SHA/provenance를 노출하지 않습니다. 실제 model session 성공, identity search, UI 풀테스트 직접 조작, 30분/120분 PASS가 아닙니다 |
| v3.9.0 (19) structure stabilization handoff 상세계획 | `SAFE-211`, `OPS-178` | `verify-v390-structure-stabilization-handoff` | `V390-STRUCT-001`~`V390-STRUCT-005`를 behavior-preserving 구조 안정화 계획으로 이관합니다. 실제 route/API/UI extraction 구현, manual UI archive split 구현, VLM contract index 구현, UI 풀테스트 직접 조작, 30분/120분, published metadata, release action PASS가 아닙니다 |
| v3.9.0 (20) stabilization and release readiness | `SAFE-212`, `OPS-179` | `verify-v390-stabilization-release-readiness`, `verify-release-metadata`, `verify-release-evidence-index`, `verify-release-closeout-helper --dry-run` | AGENTS 네 테스트 영역 판정, local stabilization companion gate, release close-out dry-run, evidence/not-run boundary를 정리합니다. UI 풀테스트 직접 조작, 30분/120분 longrun 실행, published metadata, PR/main/tag/GitHub Release, field smoke PASS가 아닙니다 |
| v3.9.0 (21) / V390-REVIEW3-38 Analysis Registry crash durability | `SAFE-217`, `OPS-184` | `verify-v390-analysis-registry-durable-write`, `verify-analysis-state`, `verify-auth-routes` | profile/rule/VA rule/VLM profile create·update·delete가 기존 mode를 보존한 same-directory temp를 file fsync/close하고 rename 뒤 parent directory fsync까지 완료해야 성공합니다. 12개 정상 성공, 12 mutation×9 fault 108개와 12×3 crash/restart 36개가 pre-rename no-change, post-rename candidate consistency, stale-temp recovery, mode `0640`, temp 0을 actual HTTP로 확인합니다. UI 풀테스트, 30분/120분, published metadata, release action PASS가 아닙니다 |

## v3.8.0 Operator-Gated Action Pilot & Outcome Loop Coverage Mapping

이 절은 현재 active target의 계획/구현 단계 연결만 남깁니다. 아래 행은 실행 evidence가
아니며, 기능 구현 전에는 실제 기능 ID, route/control/action, verifier command를
추가해야 합니다. 신규 기능 ID가 예약되어 있어도 안정화/UI 테스트를 PASS로 보고하지
않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| v3.8.0 (1) v3.8.0 baseline 정렬 | `OPS-147`, `SAFE-180` | `verify-v380-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `3.8.0`, latest published `v3.8.0`, current roadmap `v3.8.0 Operator-Gated Action Pilot & Outcome Loop` 정렬 기준. v3.8 기능 구현, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (2) Ops Action Route Boundary | `LAB-111`, `SAFE-181`, `OPS-148` | `verify-v380-ops-action-route-boundary`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/route-boundary` read-only route boundary와 v3.8 action namespace 분리 기준. action execution, action request persist, approval/readiness execution, source recheck, notice send, rule/source/view/runbook/EventRecord/Ops audit write, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (3) Action Capability Contract | `LAB-112`, `SAFE-182`, `OPS-149` | `verify-v380-action-capability-contract`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/capability-contract` read-only capability contract와 허용/금지 action catalog, role/scope, idempotency, immutable schema boundary 기준. action execution, action request persist, approval/readiness execution, source recheck, notice send, rule/source/view/runbook/EventRecord/Ops audit write, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (4) Action Request Ledger Contract | `LAB-113`, `SAFE-183`, `OPS-150` | `verify-v380-action-request-ledger-contract`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/request-ledger` read-only action request ledger contract와 actionRequestId/siteId/runbookId/requestedBy/status/createdAt/idempotencyKey, append-only/read-only policy 기준. request write, action execution, action request persist, approval/readiness execution, source recheck, notice send, rule/source/view/runbook/EventRecord/Ops audit write, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (5) Approval Decision Gate | `LAB-114`, `SAFE-184`, `OPS-151` | `verify-v380-approval-decision-gate`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/approval-decision-gate` read-only approval decision gate와 approve/hold/reject/field-needed, reviewer, reason, auditRef, stale decision guard 기준. decision write, action execution, action request persist, approval/readiness execution, source recheck, notice send, rule/source/view/runbook/EventRecord/Ops audit write, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (6) Action Readiness Preflight | `LAB-115`, `SAFE-185`, `OPS-152` | `verify-v380-action-readiness-preflight`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/readiness-preflight` read-only readiness preflight contract와 capability/approval/field evidence/source health/client impact/duplicate request blocker, readiness state 기준. readiness execution/result persist, action execution, action request persist, approval persist, source recheck, notice send, rule/source/view/runbook/EventRecord/Ops audit write, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (7) Source Recheck Action Pilot | `LAB-116`, `SAFE-186`, `OPS-153` | `verify-v380-source-recheck-action-pilot`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/source-recheck-pilot` read-only source recheck action pilot contract와 source health recheck request, dry execution result envelope, readiness refs, pilot blocker state 기준. source recheck execution, source health write, action result persist, request/approval/readiness persist, notice send, rule/source/view/runbook/EventRecord/Ops audit write, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (8) Client Notice Draft Queue | `LAB-117`, `SAFE-187`, `OPS-154` | `verify-v380-client-notice-draft-queue`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/client-notice-draft-queue` read-only client notice draft queue contract와 viewer-safe notice draft, queue preview, delivery blocker, redaction boundary, readiness/pilot refs 기준. client notice delivery, notice draft persist, notice queue write, operator-only blocker client exposure, source/rule/view/runbook/EventRecord/Ops audit write, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (9) Rule Draft Action Package | `LAB-118`, `SAFE-188`, `OPS-155` | `verify-v380-rule-draft-action-package`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/rule-draft-package` read-only rule draft action package contract와 rule threshold/scenario 후보, draft package, review checklist, apply blocker, readiness/notice refs 기준. rule/scenario apply, rule draft persist, rule/profile registry write, source/view/runbook/EventRecord/Ops audit write, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (10) Ops Action Control Workspace UI | `UI-102`, `SAFE-189`, `OPS-156` | `verify-v380-ops-action-control-workspace-ui`, `verify-ops-client-ui`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops` action control workspace UI와 기존 `/ops/api/actions/*` read-only contracts를 request/approval/readiness/pilot/receipt 흐름으로 연결하는 기준. action execution, action request persist, approval/readiness persist, source recheck, notice send, rule apply, client/media/schema mutation, UI 풀테스트 직접 조작, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (11) Client-safe Action Notice Preview | `UI-103`, `CLIENT-040`, `SAFE-190`, `OPS-157` | `verify-v380-client-safe-action-notice-preview`, `verify-ops-client-ui`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/client/api/views/{id}/events`와 client dashboard/events/live dock의 viewer-safe action notice preview 기준. maintenance/degraded/recovering/available status와 timeline만 노출하며 internal blocker, approval/readiness detail, source locator, credential, raw diagnostic, Ops-only action material, client notice send/persist/queue write, action execution, source recheck, rule apply, media/event schema mutation, UI 풀테스트 직접 조작, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (12) Outcome Observer and Reconciliation | `UI-104`, `EVT-084`, `CLIENT-041`, `LAB-119`, `SAFE-191`, `OPS-158` | `verify-v380-outcome-observer-reconciliation`, `verify-ops-client-ui`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/outcome-reconciliation`와 `/ops` action control workspace가 readiness/candidate/observed outcome ref를 source/EventRecord/client/rule diff로 비교하는 기준. action execution, source recheck execution, client notice send/queue write, rule apply, EventRecord/source/view/Ops audit write, viewer client payload/schema/media mutation, UI 풀테스트 직접 조작, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (13) Action Receipt Bundle | `UI-105`, `EVT-085`, `CLIENT-042`, `LAB-120`, `SAFE-192`, `OPS-159` | `verify-v380-action-receipt-bundle`, `verify-ops-client-ui`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/receipt-bundle`와 `/ops` action control workspace가 approval/request/readiness/candidate/outcome diff를 redacted release-safe receipt bundle과 handoff map으로 조합하는 기준. artifact/file/handoff write, action execution, source recheck execution, client notice send/queue write, rule apply, EventRecord/source/view/Ops audit write, viewer client payload/schema/media mutation, raw locator/credential/raw diagnostic inclusion, UI 풀테스트 직접 조작, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (14) Field Connector Evidence Package | `UI-106`, `SRC-063`, `MEDIA-026`, `LAB-121`, `SAFE-193`, `OPS-160` | `verify-v380-field-connector-evidence-package`, `verify-ops-client-ui`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/field-connector-evidence-package`와 `/ops` action control workspace가 ONVIF, external WHEP/TURN, cloud provider 조건을 credential/endpoint 승인 기반 field evidence package로 분리하는 기준. field smoke, endpoint/credential probe, provider/cloud call, ONVIF 실기기 contact, WHEP/TURN credential 사용, action execution, source/view/EventRecord/Ops audit write, viewer client payload/schema/media mutation, raw endpoint/locator/credential/provider/debug material inclusion, UI 풀테스트 직접 조작, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (15) Default-off Action Explanation | `UI-107`, `SRC-064`, `EVT-086`, `LAB-122`, `SAFE-194`, `OPS-161` | `verify-v380-default-off-action-explanation`, `verify-ops-client-ui`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory` | `/ops/api/actions/default-off-explanation`와 `/ops` action control workspace가 approval blocker, readiness reason, outcome hint를 default-off VLM/runtime explanation hint로 요약하는 기준. VLM/provider/runtime call, raw prompt/provider response, credential/locator/debug material, action execution, source/view/EventRecord/Ops audit write, viewer client payload/schema/media mutation, UI 풀테스트 직접 조작, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.8.0 (16) Stabilization and Release Readiness | `SAFE-195`, `OPS-162` | `verify-v380-stabilization-release-readiness`, `verify-release-metadata`, `verify-release-evidence-index`, `verify-release-closeout-helper --dry-run` | v3.8 Step 1~15 local gates, release policy/evidence index/test records, docs links/assets, feature/script inventory, close-out dry-run, `git diff --check`를 같은 local readiness gate로 묶음. UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release, field smoke 실행 PASS를 대체하지 않음 |

## previous published baseline v3.7.0 Site-Aware Operations and Safe Runbook Control Plane Coverage Mapping

이 절은 최신 published baseline의 기능 ID 연결입니다. 아래 행은 실행 evidence가
아니며, 후속 v3.8 기능 완료 근거로 승격하지 않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| v3.7.0 (1) v3.7.0 baseline 정렬 | `OPS-129`, `SAFE-162` | `verify-v370-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `3.7.0`, latest published `v3.7.0`, current roadmap `v3.7.0 Site-Aware Operations and Safe Runbook Control Plane` 정렬 기준. v3.7 기능 구현, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.7.0 (2) Site / Source Group Contract | `SRC-054`, `SAFE-163`, `OPS-130` | `verify-v370-site-source-group-contract` | `/ops/api/site-operations/source-group-contract`가 site, sourceGroup, zone, viewGroup read model과 no-auto-write boundary를 정의합니다. SourceRegistry/PublishedView write, viewer/client 노출, EventRecord/Event POST/WebRTC/SSE/WS/media schema 변경, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (3) Site-Aware Source Registry Projection | `SRC-055`, `SAFE-164`, `OPS-131` | `verify-v370-site-aware-source-registry-projection` | `/ops/api/site-operations/source-registry-projection`이 기존 SourceRegistry/PublishedView snapshot을 site/source group 관점의 Ops-only projection으로 노출합니다. source/view write, raw locator/credential 노출, viewer/client 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (4) Site Health Rollup | `SRC-056`, `SAFE-165`, `OPS-132` | `verify-v370-site-health-rollup` | `/ops/api/site-operations/health-rollup`이 source health를 site/group 단위 offline/degraded/recovering/field-needed 상태로 집계합니다. source health persistence, automatic recovery, field smoke, source/view write, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (5) Site Impact Graph | `SRC-057`, `EVT-080`, `CLIENT-035`, `SAFE-166`, `OPS-133` | `verify-v370-site-impact-graph` | `/ops/api/site-operations/impact-graph`가 EventRecord, source health, PublishedView, client impact를 site/source group graph로 연결합니다. source/view/EventRecord/Ops audit/client/media mutation, viewer/client 노출, raw locator/credential/debug material, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (6) Site Simulation Input Pack | `SRC-058`, `EVT-081`, `LAB-101`, `SAFE-167`, `OPS-134` | `verify-v370-site-simulation-input-pack` | `/ops/api/site-operations/simulation-input-pack`이 v3.6 simulation input/result envelope와 v3.7 site projection/impact graph를 site/source group 단위 read-only input pack으로 확장합니다. simulation input persist/run/result persist, source/view/rule/EventRecord/Ops audit/client/media mutation, viewer/client 노출, raw locator/credential material, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (7) Cross-Site Safe Apply Readiness | `SRC-059`, `CLIENT-036`, `LAB-102`, `SAFE-168`, `OPS-135` | `verify-v370-cross-site-safe-apply-readiness` | `/ops/api/site-operations/cross-site-safe-apply-readiness`가 v3.6 safe apply readiness와 v3.7 site simulation input pack을 연결해 affected clients, blocker, approval-needed, field-needed 상태를 산출합니다. automatic/safe apply, field smoke, client notice send, source/view/rule/EventRecord/Ops audit/client/media mutation, viewer/client 노출, raw locator/credential material, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (8) Runbook Template Contract | `LAB-103`, `SAFE-169`, `OPS-136` | `verify-v370-runbook-template-contract` | `/ops/api/site-operations/runbook-template-contract`가 source recheck, maintenance, rule draft, client notice 후보를 반복 가능한 read-only runbook template contract로 정의합니다. runbook instance persist, approval ticket write, source/view/rule/EventRecord/Ops audit/client/media mutation, client notice send, field smoke, viewer/client 노출, raw locator/credential material, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (9) Runbook Instance Ledger | `LAB-104`, `SAFE-170`, `OPS-137` | `verify-v370-runbook-instance-ledger` | `/ops/api/site-operations/runbook-instance-ledger`가 runbookId, siteId, status, operator note, previous run comparison을 append-only/read-only ledger projection으로 누적합니다. runbook instance persist, operator note write, approval ticket write, result diff persist, source/view/rule/EventRecord/Ops audit/client/media mutation, viewer/client 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (10) Approval Ticket Workflow | `LAB-105`, `SAFE-171`, `OPS-138` | `verify-v370-approval-ticket-workflow` | `/ops/api/site-operations/approval-ticket-workflow`가 approval, hold, reject, field-needed 상태와 reviewer/reason/audit link를 read-only workflow projection으로 관리합니다. approval ticket write, reviewer assignment write, approval decision persist, runbook instance persist, operator note write, source/view/rule/EventRecord/Ops audit/client/media mutation, viewer/client 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (11) Site Operations Workspace UI | `UI-095`, `SAFE-172`, `OPS-139` | `verify-v370-site-operations-workspace-ui`, `verify-ops-client-ui` | `/ops` dashboard가 `media-server.ops.v370-site-operations-workspace-ui.v1` 기반 site list, health rollup, runbook queue, impact detail을 read-only로 표시합니다. source/view/runbook/approval write, client notice send, raw locator/credential/debug material, viewer/client 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (12) Client Notice by Site/View Group | `UI-096`, `CLIENT-037`, `SAFE-173`, `OPS-140` | `verify-v370-client-notice-by-site-view-group`, `verify-ops-client-ui` | `/ops/api/site-operations/client-notice-by-site-view-group`와 `/ops` dashboard가 site/view group 기준 viewer-safe notice preview와 delivery queue를 preview-only로 표시합니다. client notice send/persist, viewer client payload 변경, source/view/rule/EventRecord/Ops audit/client/media mutation, raw locator/credential/operator material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (13) Rule/VA What-if by Site | `UI-097`, `RULE-110`, `EVT-082`, `LAB-106`, `SAFE-174`, `OPS-141` | `verify-v370-rule-va-what-if-by-site`, `verify-ops-client-ui` | `/ops/api/site-operations/rule-va-what-if-by-site`와 `/ops` dashboard가 site 영향과 EventRecord/VA fixture 기반 rule threshold/scenario 후보를 rule apply 없이 비교합니다. rule/profile registry write, EventRecord/Ops audit/source/view/client/media mutation, raw locator/credential/debug material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (14) Field Evidence Attachment | `UI-098`, `SRC-060`, `MEDIA-025`, `LAB-107`, `SAFE-175`, `OPS-142` | `verify-v370-field-evidence-attachment`, `verify-ops-client-ui` | `/ops/api/site-operations/field-evidence-attachment`와 `/ops` dashboard가 ONVIF, external WHEP/TURN, cloud/VLM 조건부 evidence를 site/runbook에 not-run/conditional로 첨부합니다. field smoke, endpoint/credential probe, provider/VLM call, runbook/approval write, source/view/EventRecord/Ops audit/client/media mutation, raw endpoint/locator/credential/provider material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (15) Limited Safe Execution Pilot | `UI-099`, `SRC-061`, `CLIENT-038`, `LAB-108`, `SAFE-176`, `OPS-143` | `verify-v370-limited-safe-execution-pilot`, `verify-ops-client-ui` | `/ops/api/site-operations/limited-safe-execution-pilot`와 `/ops` dashboard가 가장 낮은 위험의 source recheck 또는 notice queue action 후보만 approval-gated execution preview로 분리합니다. source recheck 실행, notice queue write/send, runbook/approval write, source/view/EventRecord/Ops audit/client/media mutation, raw locator/credential/operator material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (16) Outcome Reconciliation | `UI-100`, `SRC-062`, `EVT-083`, `CLIENT-039`, `LAB-109`, `SAFE-177`, `OPS-144` | `verify-v370-outcome-reconciliation`, `verify-ops-client-ui` | `/ops/api/site-operations/outcome-reconciliation`와 `/ops` dashboard가 pre-simulation ref와 post-execution not-run ref를 source/event/client impact diff로 비교합니다. pilot execution, source recheck 실행, notice queue write/send, source/view/EventRecord/Ops audit/client/media mutation, raw locator/credential/operator material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (17) Export / Handoff Bundle | `UI-101`, `LAB-110`, `SAFE-178`, `OPS-145` | `verify-v370-export-handoff-bundle`, `verify-ops-client-ui` | `/ops/api/site-operations/export-handoff-bundle`와 `/ops` dashboard가 site/runbook/evidence/approval/outcome refs를 redacted release-safe handoff bundle로 조합합니다. artifact export/file write/handoff write, pilot/source recheck/notice queue write/send, source/view/runbook/approval/EventRecord/Ops audit/client/media mutation, raw locator/endpoint/credential/provider/diagnostic/client raw material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.7.0 (18) Stabilization and Release Readiness | `SAFE-179`, `OPS-146` | `verify-v370-stabilization-release-readiness`, `verify-release-metadata`, `verify-release-evidence-index`, `verify-release-closeout-helper --dry-run` | v3.7 Step 1~17 local gates, release policy/evidence index/test records, docs links/assets, feature/script inventory, close-out dry-run, `git diff --check`를 같은 local readiness gate로 묶음. UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release, field smoke 실행 PASS를 대체하지 않음 |

## 직전 published baseline v3.6.0 Operations Simulation and Safe Apply Readiness Coverage Mapping

이 절은 직전 published baseline의 기능 ID 연결입니다. 아래 행은 실행 evidence가
아니며, 기능 구현 전에는 실제 기능 ID, route/control/action, verifier command를
추가해야 합니다. 신규 기능 ID가 예약되어 있어도 안정화/UI 테스트를 PASS로 보고하지
않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| v3.6.0 (1) v3.6.0 baseline 정렬 | `OPS-115`, `SAFE-148` | `verify-v360-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `3.6.0`, latest published `v3.6.0`, current roadmap `v3.6.0 Operations Simulation and Safe Apply Readiness` 정렬 기준. v3.6 기능 구현, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.6.0 (2) Simulation Input Contract | `SRC-049`, `EVT-077`, `SAFE-149`, `OPS-116` | `verify-v360-simulation-input-contract` | `/ops/api/live-operations/simulation/input-pack`가 EventRecord, SourceRegistry, PublishedView, command plan, staged plan을 read-only simulation input pack으로 묶습니다. source/view/rule/EventRecord/Ops audit/client/media mutation, simulation execution, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (3) Operations Simulation Run Contract | `LAB-095`, `SAFE-150`, `OPS-117` | `verify-v360-operations-simulation-run-contract` | `/ops/api/live-operations/simulation/run-contract`가 simulation route family, run schema, result envelope, not-run 상태를 정의합니다. simulation run persist/execute, result persist, source/view/rule/EventRecord/Ops audit/client/media mutation, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (4) Command Plan Dry-run Simulator | `SRC-050`, `RULE-107`, `SAFE-151`, `OPS-118` | `verify-v360-command-plan-dry-run-simulator` | `/ops/api/live-operations/simulation/command-plan-dry-run`이 source recheck, recovery, maintenance, client notice, rule follow-up 후보를 실제 write 없이 dry-run 결과로 계산합니다. command execution, source/view/rule/EventRecord/Ops audit/client/media mutation, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (5) Source/Rule Impact Diff | `SRC-051`, `RULE-108`, `CLIENT-033`, `SAFE-152`, `OPS-119` | `verify-v360-source-rule-impact-diff` | `/ops/api/live-operations/simulation/impact-diff`가 source/view/rule 변경 전후의 source health, event risk, client 영향 차이를 read-only diff로 표시합니다. source/rule apply, client notice send, source/view/rule/EventRecord/Ops audit/client/media mutation, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (6) Safe Apply Readiness Gate | `SAFE-153`, `OPS-120` | `verify-v360-safe-apply-readiness-gate` | `/ops/api/live-operations/simulation/safe-apply-readiness`가 ready, blocked, approval-needed, field-needed, not-run 상태와 blocker를 산출합니다. automatic apply, safe apply, client notice, field smoke, source/view/rule/EventRecord/Ops audit/client/media mutation, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (7) Ops Simulation Workspace UI | `UI-088`, `SAFE-154`, `OPS-121` | `verify-v360-ops-simulation-workspace-ui`, `verify-ops-client-ui` | `/ops` dashboard가 simulation input, run, impact diff, readiness blocker를 read-only command workspace 화면으로 표시합니다. source URL/raw locator/raw JSON/debug/credential material, command execution, source/view/rule/EventRecord/Ops audit/client/media mutation, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (8) Simulation Run Ledger and Comparison | `UI-089`, `LAB-096`, `SAFE-155`, `OPS-122` | `verify-v360-simulation-run-ledger-comparison`, `verify-ops-client-ui` | `/ops/api/live-operations/simulation/run-ledger`와 `/ops` simulation workspace가 simulation run id, 입력 ref, 결과 diff, operator note, 이전 run 대비 변화를 append-only/read-only projection으로 누적 표시합니다. simulation run persist/execute, operator note write, client notice 발송, source/view/rule/EventRecord/Ops audit/client/media mutation, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (9) Client Notice Preview | `UI-090`, `CLIENT-034`, `SAFE-156`, `OPS-123` | `verify-v360-client-notice-preview`, `verify-ops-client-ui` | `/ops/api/live-operations/simulation/client-notice-preview`와 `/ops` simulation workspace가 실제 발송 없이 viewer-safe maintenance/degraded/recovering notice preview를 표시합니다. client notice send/persist, viewer client payload 변경, source/view/rule/EventRecord/Ops audit/client/media mutation, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (10) Rule/VA What-if Replay Pack | `UI-091`, `RULE-109`, `EVT-078`, `LAB-097`, `SAFE-157`, `OPS-124` | `verify-v360-rule-va-what-if-replay-pack`, `verify-ops-client-ui` | `/ops/api/live-operations/simulation/rule-va-what-if-replay-pack`와 `/ops` simulation workspace가 EventRecord/VA fixture 기반 rule threshold, preset, scenario 후보의 what-if 결과를 비교합니다. rule apply, EventRecord write, Event POST/schema/media/client mutation, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (11) Simulation Export Bundle | `UI-092`, `LAB-098`, `SAFE-158`, `OPS-125` | `verify-v360-simulation-export-bundle`, `verify-ops-client-ui` | `/ops/api/live-operations/simulation/export-bundle`와 `/ops` simulation workspace가 simulation input/output, blocker, handoff map을 redacted release-safe export bundle로 조합합니다. artifact export/file write/handoff write, simulation run persist/execute, source/view/rule/EventRecord/Ops audit/client/media mutation, raw locator/credential/provider/client viewer material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (12) Field Evidence Simulation Adapter | `UI-093`, `SRC-052`, `MEDIA-024`, `LAB-099`, `SAFE-159`, `OPS-126` | `verify-v360-field-evidence-simulation-adapter`, `verify-ops-client-ui` | `/ops/api/live-operations/simulation/field-evidence-adapter`와 `/ops` simulation workspace가 ONVIF, external WHEP/TURN, cloud/VLM provider 조건을 field 실행 없이 조건부/not-run evidence로 simulation에 연결합니다. field smoke/endpoint probe/credential probe/provider call, source/view/EventRecord/Ops audit/client/media mutation, raw endpoint/credential/provider/VLM/client material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (13) VLM-assisted Simulation Explanation | `UI-094`, `SRC-053`, `EVT-079`, `LAB-100`, `SAFE-160`, `OPS-127` | `verify-v360-vlm-assisted-simulation-explanation`, `verify-ops-client-ui` | `/ops/api/live-operations/simulation/vlm-assisted-explanation`와 `/ops` simulation workspace가 default-off VLM 보조 설명으로 blocker, impact diff, operator review hint를 요약합니다. provider/runtime call은 opt-in 전 미수행이며 raw prompt/provider response/credential material, simulation run, field smoke, source/view/EventRecord/Ops audit/client/media mutation, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.6.0 (14) Stabilization and Release Readiness | `SAFE-161`, `OPS-128` | `verify-v360-stabilization-release-readiness`, `verify-release-metadata`, `verify-release-evidence-index`, `verify-release-closeout-helper --dry-run` | v3.6 Step 1~13 local gates, release policy/evidence index/test records, docs links/assets, feature/script inventory, close-out dry-run, `git diff --check`를 같은 local readiness gate로 묶음. UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release, field smoke 실행 PASS를 대체하지 않음 |

## historical published baseline v3.5.0 Live Operations Control Plane Coverage Mapping

이 절은 historical published baseline의 기능 ID 연결입니다. 아래 행은 실행 evidence가
아니며, 기능 구현 전에는 실제 기능 ID, route/control/action, verifier command를
추가해야 합니다. 신규 기능 ID가 예약되어 있어도 안정화/UI 테스트를 PASS로 보고하지
않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| v3.5.0 (1) v3.5.0 baseline 정렬 | `OPS-102`, `SAFE-135` | `verify-v350-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `3.5.0`, latest published `v3.4.0`, current roadmap `v3.5.0 Live Operations Control Plane` 정렬 기준. v3.5 기능 구현, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.5.0 (2) Live Operations Graph Contract | `SRC-044`, `EVT-074`, `CLIENT-030`, `SAFE-136`, `OPS-103` | `verify-v350-live-operations-graph-contract` | `/ops/api/live-operations/graph`가 EventRecord, SourceRegistry, PublishedView, source health, continuity drill, client impact를 Ops-only graph read model로 연결합니다. source locator/credential/raw diagnostic JSON/media path 노출, source registry/PublishedView/EventRecord/Ops audit/command write, viewer/client exposure, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (3) Operations Command Plan Contract | `SRC-045`, `RULE-105`, `SAFE-137`, `OPS-104` | `verify-v350-operations-command-plan-contract` | `/ops/api/live-operations/command-plan`이 source recheck, recovery, maintenance, client notice, rule follow-up 후보를 draft-only command plan으로 정의합니다. source/view/rule/client/EventRecord/Ops audit/media mutation, actual execution, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (4) Incident-to-Command Handoff | `UI-080`, `EVT-075`, `SAFE-138`, `OPS-105` | `verify-v350-incident-to-command-handoff`, `verify-ops-client-ui` | `/ops/api/events/reviews`와 `/ops/events`가 source 원인, continuity drill 후보, command plan 초안 selected detail handoff를 read-only로 표시합니다. staged change apply, source/view/rule/EventRecord/Ops audit/client/media mutation, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (5) Staged Change Plan and Impact Preview | `SRC-046`, `RULE-106`, `LAB-092`, `SAFE-139`, `OPS-106` | `verify-v350-staged-change-plan-impact-preview` | `/ops/api/live-operations/staged-change-plan-impact-preview`가 source/view/rule follow-up 변경 후보를 before-apply impact preview와 blocker로 표시합니다. source/view/rule write, client notice 발송, command execution, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (6) Ops Command Workspace UI | `UI-081`, `SAFE-140`, `OPS-107` | `verify-v350-ops-command-workspace-ui`, `verify-ops-client-ui` | `/ops` dashboard가 incident, source, continuity drill, staged plan, client impact를 한 command workspace 흐름으로 read-only 표시합니다. command execution, source/view/rule/EventRecord/Ops audit/client/media mutation, source URL/raw locator/raw JSON/debug/credential material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (7) Drill Run Ledger and Plan Comparison | `UI-082`, `SAFE-141`, `OPS-108` | `verify-v350-drill-run-ledger-plan-comparison`, `verify-ops-client-ui` | `/ops/api/live-operations/drill-run-ledger`와 `/ops` dashboard가 drill run id, operator note, blocker, evidence refs, 이전 run 대비 차이를 append-only/read-only projection으로 누적 표시합니다. drill run write/operator note write/command execution, source/view/rule/EventRecord/Ops audit/client/media mutation, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (8) Client Impact Forecast | `UI-083`, `CLIENT-031`, `SAFE-142`, `OPS-109` | `verify-v350-client-impact-forecast`, `verify-ops-client-ui` | `/client/api/views/{id}/events`와 client live/dashboard/events가 source/view/command plan이 client live/dashboard/event digest에 주는 영향을 `clientImpactForecast` viewer-safe summary로 표시합니다. source URL/raw locator/raw JSON/debug/credential/operator material, command plan detail 노출, command execution, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (9) Client-safe Operations Notice | `UI-084`, `CLIENT-032`, `SAFE-143`, `OPS-110` | `verify-v350-client-safe-operations-notice`, `verify-ops-client-ui` | `/client/api/views/{id}/events`와 client live/dashboard/events가 `clientOperationsNotice`로 maintenance/degraded/recovering/available 상태와 timeline hint만 표시합니다. source URL/raw locator/raw JSON/debug/credential/operator material, command plan detail, incident detail 노출, command execution, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (10) Operations Export Bundle and Handoff Map | `UI-085`, `SAFE-144`, `OPS-111` | `verify-v350-operations-export-bundle-handoff-map`, `verify-ops-client-ui` | `/ops/api/live-operations/export-bundle-handoff-map`와 `/ops` dashboard가 command plan, drill ledger, field evidence, client impact forecast refs를 release-safe export bundle과 handoff map으로 조합합니다. artifact export/write/field smoke/provider call/command execution, source/view/EventRecord/Ops audit/client/media mutation, raw locator/credential/provider/VLM/client viewer material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (11) Field Evidence Intake | `UI-086`, `SRC-047`, `MEDIA-023`, `LAB-093`, `SAFE-145`, `OPS-112` | `verify-v350-field-evidence-intake`, `verify-ops-client-ui` | `/ops/api/live-operations/field-evidence-intake`와 `/ops` dashboard가 ONVIF, external WHEP/TURN, cloud/VLM provider 결과를 redacted field evidence와 execution conditions/not-run 상태로 분리합니다. field smoke/provider call/endpoint probe/credential probe, source/view/EventRecord/Ops audit/client/media mutation, raw endpoint/credential/provider/VLM/client material 노출, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (12) VLM-assisted Ops Explanation | `UI-087`, `SRC-048`, `EVT-076`, `LAB-094`, `SAFE-146`, `OPS-113` | `verify-v350-vlm-assisted-ops-explanation`, `verify-ops-client-ui` | `/ops/api/live-operations/vlm-assisted-explanation`와 `/ops` dashboard가 default-off VLM 보조 설명으로 command plan blocker, incident/source relation, operator review hint를 요약합니다. VLM/provider/runtime call, raw prompt/provider response/credential material, command execution, operator review write, source/view/EventRecord/Ops audit/client/media mutation, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.5.0 (13) Stabilization and Release Readiness | `SAFE-147`, `OPS-114` | `verify-v350-stabilization-release-readiness`, `verify-release-metadata`, `verify-release-evidence-index`, `verify-release-closeout-helper --dry-run` | v3.5 Step 1~12 local gates, release policy/evidence index/test records, docs links/assets, feature/script inventory, close-out dry-run, `git diff --check`를 같은 local readiness gate로 묶음. UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release, field smoke 실행 PASS를 대체하지 않음 |

## 직전 published baseline v3.4.0 Operations Continuity Drill Workspace Coverage Mapping

이 절은 직전 published baseline의 기능 ID 연결입니다. 아래 행은 실행 evidence가
아니며, v3.5.0 완료 근거 또는 UI 풀테스트/30분/120분 PASS로 대체하지 않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| v3.4.0 (1) v3.4.0 baseline 정렬 | `OPS-091`, `SAFE-124` | `verify-v340-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `3.4.0`, latest published `v3.4.0`, current roadmap `v3.4.0 Operations Continuity Drill Workspace` 정렬 기준. v3.4 기능 구현, UI 풀테스트, 30분/120분, GitHub Release publish evidence와는 별도 gate입니다 |
| v3.4.0 (2) Continuity Drill Contract | `SAFE-125`, `OPS-092` | `verify-v340-continuity-drill-contract` | `/ops/api/source-registry/continuity-drill/contract`가 recovery drill schema와 v3.3 handoff 입력을 Ops-only read-only contract로 노출하는지 확인합니다. source registry write, PublishedView write, EventRecord write, Ops audit write, secret/client exposure, media path/schema 변경, Recovery Candidate Package, Staging Restore Validation Harness, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.4.0 (3) Recovery Candidate Package Read Model | `SRC-041`, `EVT-073`, `SAFE-126`, `OPS-093` | `verify-v340-recovery-candidate-package` | `/ops/api/source-registry/recovery-candidate-package`가 SourceRegistry snapshot, PublishedView, source health, EventRecord/audit context를 redacted recovery candidate package로 조합하는지 확인합니다. source locator/credential/raw audit body/media path/client material 노출, production restore, write path, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.4.0 (4) Staging Restore Validation Harness | `LAB-090`, `SAFE-127`, `OPS-094` | `verify-v340-staging-restore-validation-harness` | temporary staging runtime에서 JSON parse, duplicate sourceId, missing sourceId reference, auth store `0600`, checksum, viewer scope를 production write 없이 검증합니다. source health replay/diff, Ops UI, approval-gated checklist, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| v3.4.0 (5) Source Health Replay and Drift Diff | `SRC-042`, `SAFE-128`, `OPS-095` | `verify-v340-source-health-replay-drift-diff` | `/ops/api/source-registry/source-health-replay-drift-diff`가 handoff source health와 fresh source health를 비교해 stale/offline/reconnect/warning drift를 요약합니다. source registry write, PublishedView write, Ops audit write, source health persistence, automatic recovery, Ops UI, client digest, evidence export, field smoke, 30분/120분, published metadata evidence가 아님 |
| v3.4.0 (6) Ops Continuity Drill Workspace UI | `UI-075`, `SAFE-129`, `OPS-096` | `verify-v340-ops-continuity-drill-workspace-ui`, `verify-ops-client-ui` | `/ops/sources`가 drill package, validation status, blocked/ready 상태, source health drift를 read-only로 표시합니다. source URL/raw locator/raw JSON/debug/credential material 노출, source registry write, PublishedView write, Ops audit write, automatic recovery, approval-gated checklist, client digest, evidence export, field smoke, 30분/120분, published metadata evidence가 아님 |
| v3.4.0 (7) Approval-Gated Recovery Checklist and Audit | `UI-076`, `SAFE-130`, `OPS-097` | `verify-v340-approval-gated-recovery-checklist-audit`, `verify-ops-client-ui` | `/ops/sources`가 operator note, ready/blocked/field-smoke-needed/not-run 상태, dry-run result, Ops audit 연결을 read-only checklist로 표시합니다. automatic recovery, source registry write, PublishedView write, Ops audit write, source URL/raw locator/raw JSON/debug/credential material 노출, client digest, evidence export, field bridge, 30분/120분, published metadata evidence가 아님 |
| v3.4.0 (8) Client-safe Maintenance Digest | `UI-077`, `CLIENT-029`, `SAFE-131`, `OPS-098` | `verify-v340-client-safe-maintenance-digest`, `verify-ops-client-ui` | `/client/api/views/{id}/events`와 client live/dashboard/events가 maintenance/recovering/unavailable viewer-safe digest만 표시합니다. source URL/raw locator/raw JSON/debug/credential material, operator note/Ops audit/dry-run/recovery action 노출, source registry write, PublishedView write, EventRecord/Event POST/API/schema/media 변경, evidence export, field bridge, 30분/120분, published metadata evidence가 아님 |
| v3.4.0 (9) Drill Evidence Export and Cleanup Manifest | `UI-078`, `SAFE-132`, `OPS-099` | `verify-v340-drill-evidence-export-cleanup-manifest`, `verify-ops-client-ui` | `/ops/api/source-registry/drill-evidence-export-cleanup-manifest`와 `/ops/sources`가 redacted drill artifact manifest, minimum retained evidence, /tmp cleanup manifest, sensitive material scan boundary를 read-only로 표시합니다. cleanupExecutionPerformed=false, artifact export 실행, source URL/raw locator/raw JSON/debug/credential material/raw audit body 노출, field bridge, 30분/120분, published metadata evidence가 아님 |
| v3.4.0 (10) Field Bridge Condition Gates | `UI-079`, `SRC-043`, `MEDIA-022`, `LAB-091`, `SAFE-133`, `OPS-100` | `verify-v340-field-bridge-condition-gates`, `verify-ops-client-ui` | `/ops/api/source-registry/field-bridge-condition-gates`와 `/ops/sources`가 ONVIF 실기기, external WHEP/TURN, real cloud/VLM provider를 endpoint/credential/approval 조건부 field smoke로 분리합니다. source-only PASS는 field bridge PASS로 대체하지 않고 fieldSmokeExecuted=false, endpoint probe/provider call/media path 변경, source URL/raw locator/raw JSON/debug/credential/provider material 노출, 30분/120분, published metadata evidence가 아님 |
| v3.4.0 (11) Stabilization and Release Readiness | `SAFE-134`, `OPS-101` | `verify-v340-stabilization-release-readiness`, `verify-release-metadata`, `verify-release-evidence-index`, `verify-release-closeout-helper --dry-run` | v3.4 Step 1~10 local gates, release policy/evidence index/test records, docs links/assets, feature/script inventory, close-out dry-run, `git diff --check`를 같은 local readiness gate로 묶습니다. UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release, field smoke 실행 PASS를 대체하지 않음 |

## v3.3.0 Live Source Reliability Workspace Coverage Mapping

이 절은 현재 active target의 계획 단계 연결만 남깁니다. 아래 행은 실행 evidence가
아니며, 기능 구현 전에는 실제 기능 ID, route/control/action, verifier command를
추가해야 합니다. 신규 기능 ID가 예약되어 있어도 안정화/UI 테스트를 PASS로 보고하지
않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| v3.3.0 (1) v3.3.0 roadmap/source baseline 정렬 | `OPS-080`, `SAFE-113` | `verify-v330-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `3.3.0`, latest published `v3.3.0`, current roadmap `v3.3.0 Live Source Reliability Workspace` 정렬 기준. v3.3 기능 구현, UI 풀테스트, 30분/120분, GitHub Release publish evidence가 아님 |
| v3.3.0 (2) Source Registry Snapshot and Identity | `SRC-033`, `SAFE-114`, `OPS-081` | `verify-v330-source-registry-snapshot-identity` | `/ops/api/source-registry/snapshot`의 Ops-only read model이 sourceId, source kind, PublishedView 연결, canonical source key, owner/site/group context를 조합하는지 확인합니다. source registry write, PublishedView write, viewer/client 노출, onboarding quality, reliability timeline, incident correlation, recovery queue, client digest, search/metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.3.0 (3) Source Onboarding Quality Summary | `SRC-034`, `SAFE-115`, `OPS-082` | `verify-v330-source-onboarding-quality-summary` | `/ops/api/source-registry/onboarding-quality`과 `/ops/sources`가 채널 저장 전 validation, 중복/충돌/누락/ready 상태, ONVIF/WHEP/RTSP 입력 품질 요약을 Ops-only로 표시하는지 확인합니다. source registry write, PublishedView write, viewer/client 노출, reliability timeline, incident correlation, recovery queue, client digest, search/metrics, 30분/120분, published metadata evidence가 아님 |
| v3.3.0 (4) Reliability Timeline and Health History | `SRC-035`, `SAFE-116`, `OPS-083` | `verify-v330-reliability-timeline-health-history` | `/ops/api/source-registry/reliability-timeline`과 `/ops/sources`가 live/stale/offline/reconnect/source warning 변화 이력과 Ops audit 연결을 Ops-only로 표시하는지 확인합니다. source registry write, PublishedView write, viewer/client 노출, API/schema/media 변경, 30분/120분, published metadata evidence가 아님 |
| v3.3.0 (5) Incident-to-Source Correlation Layer | `UI-070`, `SRC-036`, `EVT-071`, `SAFE-117`, `OPS-084` | `verify-v330-incident-source-correlation-layer`, `verify-ops-client-ui` | `/ops/api/events/reviews`와 `/ops/events`가 v3.2 resolution detail에 source reliability 원인/context, closure impact, source audit/recheck handoff를 Ops-only로 연결하는지 확인합니다. source registry write, PublishedView write, viewer/client 노출, EventRecord/Event POST/API/schema/media 변경, recovery queue, client digest, search/metrics, 30분/120분, published metadata evidence가 아님 |
| v3.3.0 (6) Operator Recheck and Recovery Queue | `UI-071`, `SRC-037`, `EVT-072`, `SAFE-118`, `OPS-085` | `verify-v330-operator-recheck-recovery-queue`, `verify-ops-client-ui` | `/ops/api/events/reviews`와 `/ops/events`가 failed-only recheck, retry candidate, recovery checklist, dry-run 결과, operator note link를 Ops-only로 연결하는지 확인합니다. source registry write, PublishedView write, viewer/client 노출, EventRecord/Event POST/API/schema/media 변경, persistent recovery queue write, client digest, search/metrics, 30분/120분, published metadata evidence가 아님 |
| v3.3.0 (7) Client-safe Source Status Digest | `UI-072`, `CLIENT-028`, `SRC-038`, `SAFE-119`, `OPS-086` | `verify-v330-client-safe-source-status-digest`, `verify-ops-client-ui` | `/client/api/views/{id}/events`와 client live/dashboard/events가 viewer-safe source status와 connection health digest를 표시하는지 확인합니다. source URL/raw locator/raw JSON/debug/credential/operator material, source registry write, PublishedView write, EventRecord/Event POST/API/schema/media 변경, search/metrics, 30분/120분, published metadata evidence가 아님 |
| v3.3.0 (8) Operator Runbook and Reliability Handoff | `SAFE-120`, `OPS-087` | `verify-v330-operator-runbook-reliability-handoff`, `verify-docs-links` | `docs/live-source-health.md`의 operator runbook source-of-truth와 docs index/UI guide/config/backup 문서 연결을 확인합니다. 제품 API/UI schema, source registry write, PublishedView write, real backup/restore, search/metrics, 30분/120분, published metadata evidence가 아님 |
| v3.3.0 (9) Source Reliability Search and Metrics | `UI-073`, `SRC-039`, `SAFE-121`, `OPS-088` | `verify-v330-source-reliability-search-metrics`, `verify-ops-client-ui` | `/ops/api/source-registry/reliability-search-metrics`와 `/ops/sources`가 source health filters, saved reliability view presets, reconnect/stale/offline metric summary를 Ops-only로 표시하는지 확인합니다. source registry write, PublishedView write, saved view write, viewer/client 노출, API/schema/media 변경, 30분/120분, published metadata evidence가 아님 |
| v3.3.0 (10) Ops Backup and Recovery Source Handoff | `UI-074`, `SRC-040`, `SAFE-122`, `OPS-089` | `verify-v330-ops-backup-recovery-source-handoff`, `verify-ops-client-ui` | `/ops/api/source-registry/backup-recovery-handoff`와 `/ops/sources`가 source registry snapshot, PublishedView registry, source health snapshot, recovery validation plan을 Ops-only handoff 입력으로 연결하는지 확인합니다. source registry write, PublishedView write, backup artifact persistence, automatic recovery, viewer/client 노출, API/schema/media 변경, 30분/120분, published metadata evidence가 아님 |
| v3.3.0 (11) Stabilization and Release Readiness | `SAFE-123`, `OPS-090` | `verify-v330-stabilization-release-readiness`, `verify-release-metadata`, `verify-release-evidence-index`, `verify-release-closeout-helper --dry-run` | v3.3 local stabilization gate, release evidence/not-run boundary, close-out dry-run 기록을 확인합니다. UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release 실행 evidence가 아님 |

## v3.2.0 Operations Resolution Workspace Coverage Mapping

이 절은 최신 published baseline의 기능 ID 연결입니다. 아래 행은 실행 evidence가
아니며, v3.3.0 완료 근거 또는 UI 풀테스트/30분/120분 PASS로 대체하지 않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| v3.2.0 (1) v3.2.0 baseline 정렬 | `OPS-069`, `SAFE-102` | `verify-v320-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `3.2.0`, latest published `v3.2.0`, current roadmap `v3.2.0 Operations Resolution Workspace` 정렬 기준. v3.2 기능 구현, UI 풀테스트, 30분/120분, GitHub Release publish evidence가 아님 |
| v3.2.0 (2) Resolution State Contract | `EVT-063`, `SAFE-103`, `OPS-070` | `verify-v320-resolution-state-contract` | 사건 상태, 판정 reason, close/reopen lifecycle contract를 `/ops/api/events/reviews`의 `media-server.ops.resolution-state.v1` Ops-only state/API/verifier와 연결합니다. Unified Ops Events Workspace, UI 풀테스트 직접 조작, 30분/120분, operator assignment flow, client digest, search/metrics, published metadata evidence가 아님 |
| v3.2.0 (3) Unified Ops Events Workspace | `UI-062`, `EVT-064`, `SAFE-104`, `OPS-071` | `verify-v320-unified-ops-events-workspace`, `verify-ops-client-ui` | `/ops/events` resolution queue/detail/timeline workspace를 실제 UI/verifier와 연결합니다. Evidence Quality Layer, Source Reliability Context, AI Review Quality Context, Operator Resolution Flow, Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.2.0 (4) Evidence Quality Layer | `UI-063`, `EVT-065`, `SAFE-105`, `OPS-072` | `verify-v320-evidence-quality-layer`, `verify-ops-client-ui` | evidence completeness/confidence/replay coverage hint를 `/ops/events` UI와 `/ops/api/events/reviews` `unifiedResolutionWorkspace.evidenceQuality` payload/verifier에 연결합니다. Source Reliability Context, AI Review Quality Context, Operator Resolution Flow, Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.2.0 (5) Source Reliability Context | `UI-064`, `EVT-066`, `SAFE-106`, `OPS-073` | `verify-v320-source-reliability-context`, `verify-v320-source-reliability-runtime-sample`, `verify-ops-client-ui` | source health와 recent failure context를 `/ops/events` UI와 `/ops/api/events/reviews` `unifiedResolutionWorkspace.sourceReliability` payload/verifier에 연결합니다. runtime sample은 fixture EventRecord item을 사용해 개별 item `sourceReliability`를 확인합니다. AI Review Quality Context, Operator Resolution Flow, Action Readiness Checklist, Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.2.0 (6) AI Review Quality Context | `UI-065`, `EVT-067`, `SAFE-107`, `OPS-074` | `verify-v320-ai-review-quality-context`, `verify-ops-client-ui` | correction/review signal, uncertainty reason, quality badge를 `/ops/events` UI와 `/ops/api/events/reviews` `unifiedResolutionWorkspace.aiReviewQuality` payload/verifier에 연결합니다. Operator Resolution Flow, Action Readiness Checklist, Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.2.0 (7) Operator Resolution Flow | `UI-066`, `EVT-068`, `SAFE-108`, `OPS-075` | `verify-v320-operator-resolution-flow`, `verify-ops-client-ui` | assign, note, close, reopen, audit trail을 `/ops/events` UI와 `/ops/api/events/reviews` write path/verifier에 연결합니다. Action Readiness Checklist, Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.2.0 (8) Action Readiness Checklist | `UI-067`, `EVT-069`, `SAFE-109`, `OPS-076` | `verify-v320-action-readiness-checklist`, `verify-ops-client-ui` | rule draft/evidence bundle/notification readiness checklist를 `/ops/events` UI와 `/ops/api/events/reviews` `unifiedResolutionWorkspace.actionReadinessChecklist` payload/verifier에 연결합니다. Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.2.0 (9) Client-safe Resolution Digest | `UI-068`, `CLIENT-027`, `SAFE-110`, `OPS-077` | `verify-v320-client-safe-resolution-digest`, `verify-ops-client-ui` | viewer-safe status summary와 redaction boundary를 `/client/api/views/{id}/events` `resolutionDigest`, client live/dashboard/events UI, 정적 verifier에 연결합니다. Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.2.0 (10) Resolution Search & Metrics | `UI-069`, `EVT-070`, `SAFE-111`, `OPS-078` | `verify-v320-resolution-search-metrics`, `verify-ops-client-ui` | active resolution filters, saved view presets, 운영 metric summary를 `/ops/events` UI와 `/ops/api/events/reviews` `unifiedResolutionWorkspace.resolutionSearchMetrics` payload/verifier에 연결합니다. Stabilization and Release Readiness, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| v3.2.0 (11) Stabilization and Release Readiness | `SAFE-112`, `OPS-079` | `verify-v320-stabilization-release-readiness`, `verify-release-metadata`, `verify-release-evidence-index`, `verify-release-closeout-helper --dry-run` | v3.2 local stabilization gate, release evidence/not-run boundary, close-out dry-run 기록을 확인합니다. UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release 실행 evidence가 아님 |

## v3.1.0 Encoded Event Clip and Safe Sharing Expansion Coverage Mapping

이 절은 현재 active target의 계획 단계 연결만 남깁니다. 아래 행은 실행 evidence가
아니며, 기능 구현 전에는 실제 기능 ID, route/control/action, verifier command를
추가해야 합니다. 신규 기능 ID가 예약되어 있어도 안정화/UI 테스트를 PASS로 보고하지
않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| V310-S00 Baseline/source-of-truth | `OPS-061`, `SAFE-093` | `verify-v310-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `3.1.0`, latest published `v3.1.0`, current roadmap `v3.1.0 Encoded Event Clip and Safe Sharing Expansion` 정렬 기준. v3.1 기능 구현, UI 풀테스트, 30분/120분, GitHub Release publish evidence가 아님 |
| V310-S01 Encoded Event Clip Contract | `OPS-062`, `SAFE-094` | `verify-v310-event-clip-contract` | EncodedClipManifest, MP4/WebM format, FrameRef/PTS mapping, evidence links, retention/privacy/non-VMS boundary, fixture, docs/inventory/release records 연결 기준. encoder generation, replay UI, cleanup execution, client digest, scoped API, UI 풀테스트, 30분/120분, GitHub Release publish evidence가 아님 |
| V310-S02 Event Clip Encoder Pipeline | `EVT-059`, `SAFE-083` | `verify-analysis-state`, `./server.sh build`, `git diff --check` | 기존 frame-bundle hook에서 bounded WebM/VP8 encoded clip artifact, FrameRef-PTS mapping, queue/status manifest, partial cleanup, non-VMS boundary를 확인합니다. replay UI, client digest, VMS/NVR archive API, 24/7 recording, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| V310-S03 Replay Timeline UI | `UI-060`, `OPS-063`, `SAFE-095` | `verify-v310-replay-timeline-ui`, `verify-ops-client-ui` | `/ops/events` Ops-only replay timeline UI가 event frame, representative image, frame bundle, encoded clip timeline, FrameRef/PTS mapping을 표시하는지 확인합니다. UI 풀테스트 직접 조작, 30분/120분, client digest, scoped API, cleanup execution, published metadata evidence가 아님 |
| V310-S04 Client-safe Event Digest | `CLIENT-025`, `SAFE-096` | `verify-v310-client-safe-event-digest`, `verify-ops-client-ui` | `/client/api/views/{id}/events`와 client live/dashboard/events가 `media-server.client.event-digest.v1` viewer-safe digest를 표시하고 source/raw/debug/provider/feature provenance/encoded clip path/rule action material을 노출하지 않는지 확인합니다. UI 풀테스트 직접 조작, 30분/120분, scoped API, cleanup execution, published metadata evidence가 아님 |
| V310-S05 Scoped Integrator Search API | `CLIENT-026`, `SAFE-097`, `OPS-064` | `verify-v310-scoped-integrator-search-api`, `verify-auth-routes` | `/client/api/views/{id}/events/search`가 integrator-only PublishedView-scoped event search API로 `event:read:{viewId}`를 요구하고 `media-server.integrator.scoped-event-search.v1` digest만 반환하는지 확인합니다. UI 풀테스트 직접 조작, 30분/120분, cleanup execution, vector search, published metadata evidence가 아님 |
| V310-S06 Operator Feature Correction | `UI-061`, `EVT-061`, `SAFE-098`, `OPS-065` | `verify-v310-operator-feature-correction`, `verify-ops-client-ui` | `/ops/events`가 operator-only correctedFeatureLabel/featureAliases/reanalysisRequested 상태를 기존 review state에 저장하고 `media-server.ops.operator-feature-correction.v1` view model로 표시합니다. UI 풀테스트 직접 조작, 30분/120분, vector search, cleanup execution, published metadata evidence가 아님 |
| V310-S07 Optional Vector Search | `LAB-089`, `SAFE-100`, `OPS-067` | `verify-v310-optional-vector-search`, `verify-analysis-state` | default-off optional embedding index가 명시 opt-in일 때만 non-identifying embedding을 quality gate와 dimension gate로 인덱싱하고 rebuild stale vector entry를 제거하는지 확인합니다. provider embedding calls, UI 풀테스트 직접 조작, 30분/120분, client/viewer 노출, published metadata evidence가 아님 |
| V310-S08 Retention/Export Hardening | `EVT-062`, `SAFE-099`, `OPS-066` | `verify-v310-retention-export-hardening`, `verify-analysis-state` | encoded clip lifecycle cleanup이 EventRecord/EvidenceManifest/FeatureSet/SearchIndex cleanup 계획에 묶이고 release-safe export bundle이 encoded media/path/material을 제외하며 `export-bundle` audit coverage를 남기는지 확인합니다. UI 풀테스트 직접 조작, 30분/120분, vector search, destructive operational cleanup, published metadata evidence가 아님 |
| V310-S09 Stabilization and Release Readiness | `SAFE-101`, `OPS-068` | `verify-v310-stabilization-release-readiness`, `verify-release-metadata`, `verify-release-evidence-index`, `verify-release-closeout-helper --dry-run` | v3.1 local stabilization gate, release evidence/not-run boundary, close-out dry-run 기록을 확인합니다. UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release 실행 evidence가 아님 |

## v3.0.0 Event Evidence Search MVP Coverage Mapping

이 절은 직전 published baseline의 계획 단계 연결입니다. 아래 행은 실행 evidence가
아니며, 기능 구현 전에는 실제 기능 ID, route/control/action, verifier command를
추가해야 합니다. 신규 기능 ID가 예약되어 있어도 안정화/UI 테스트를 PASS로 보고하지
않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| V300-S00 Baseline/source-of-truth | `OPS-051`, `SAFE-081` | `verify-v300-entry-baseline`, `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `3.0.0`, latest published `v3.0.0`, current roadmap `v3.0.0 Event Evidence Search MVP` 정렬 기준. v3.0 기능 구현, UI 풀테스트, 30분/120분, GitHub Release publish evidence가 아님 |
| V300-S01 Event Evidence Contract | `OPS-052`, `SAFE-082` | `verify-v300-event-evidence-contract` | EvidenceManifest, FrameRef, retention lifecycle, privacy/non-VMS boundary, fixture, docs/inventory/release records 연결 기준. frame extraction, encoded clip/playback, Search DSL, `/ops/events` UI, UI 풀테스트, 30분/120분, GitHub Release publish evidence가 아님 |
| V300-S02 Frame Bundle Extraction | `EVT-060`, `SAFE-084` | `verify-analysis-state`, `./server.sh build`, `git diff --check` | EventRecord recorder가 eventFrame, representativeImage selection, bboxCrop, pre/event/post frameBundle manifest, EvidenceManifest sidecar를 생성하는지 확인합니다. encoded clip/playback, Search DSL, `/ops/events` UI, VMS/NVR archive API, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| V300-S03 Feature Schema and Privacy Policy | `LAB-083`, `SAFE-085`, `OPS-053` | `verify-v300-feature-schema-privacy` | FeatureSet envelope, namespace allowed/disallowed matrix, raw prompt/response non-retention, identity feature prohibition, privacy guard fixture와 문서 연결 기준. VLM queue/runtime/provider success, Search DSL, `/ops/events` UI, 얼굴 인식/신원 식별/model 품질 PASS, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| V300-S04 VLM Feature Queue | `LAB-084`, `SAFE-086`, `OPS-054` | `verify-v300-vlm-feature-queue`, `verify-analysis-state` | Background queue, lazy trigger, missing-runtime/queue-timeout/invalid-output VLM-only failure, structured FeatureSet revision 경계를 확인합니다. real provider success, Search DSL, `/ops/events` UI, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| V300-S05 Feature-only Retention | `LAB-085`, `SAFE-087`, `OPS-055` | `verify-v300-feature-only-retention`, `verify-analysis-state` | Feature-only durable retention, raw prompt/response rejection, FeatureSet revision store, reanalysis revision policy를 확인합니다. Search DSL, Retention/Pin/Cleanup, `/ops/events` UI, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| V300-S06 Search DSL and Query Convert | `LAB-086`, `SAFE-088`, `OPS-056` | `verify-v300-search-dsl-query-convert`, `verify-analysis-state` | Natural-language query conversion to constrained Search DSL, text/tags/filter matching, strict structured output, identity-query rejection을 확인합니다. Feature/Search Index, `/ops/events` UI, vector search, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| V300-S07 Feature/Search Index | `LAB-087`, `SAFE-089`, `OPS-057` | `verify-v300-feature-search-index`, `verify-analysis-state` | EventRecord, FeatureSet, EvidenceManifest, operator review state projection과 index/rebuild/report, stale result guard를 확인합니다. `/ops/events` UI, vector search, semantic provider rerank, retention cleanup execution, UI 풀테스트, 30분/120분, published metadata evidence가 아님 |
| V300-S08 Ops Events UI | `UI-059`, `SAFE-090`, `OPS-058` | `verify-v300-ops-events-ui`, `verify-ops-client-ui` | `/ops/events` Ops-only search/detail UI가 evidence timeline, feature reasons, retry, pin, retention status를 표시하는지 확인합니다. UI 풀테스트 직접 조작, 30분/120분, Retention/Pin/Cleanup lifecycle execution, published metadata evidence가 아님 |
| V300-S09 Retention/Pin/Cleanup | `LAB-088`, `SAFE-091`, `OPS-059` | `verify-v300-retention-pin-cleanup`, `verify-analysis-state` | 기본 7일 retention, operator-configurable override, pinned event cleanup 제외, dry-run/apply lifecycle delete plan, audit trail을 확인합니다. destructive cleanup 실운영 실행, UI 풀테스트 직접 조작, 30분/120분, published metadata evidence가 아님 |
| V300-S10 Stabilization and Release Readiness | `SAFE-092`, `OPS-060` | `verify-v300-stabilization-release-readiness`, `verify-release-metadata`, `verify-release-evidence-index`, `verify-release-closeout-helper --dry-run` | v3.0 local stabilization gate, release evidence/not-run boundary, close-out dry-run 기록을 확인합니다. UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release 실행 evidence가 아님 |
## v2.9.0 Final 2.x Closure & Compatibility Baseline Coverage Mapping

이 절은 latest published baseline의 기능 ID 연결입니다. 아래 행은 실행 evidence가
아니며, v3.0.0 완료 근거 또는 UI 풀테스트/30분/120분 PASS로 대체하지 않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| V290-S00 Baseline/source-of-truth | `OPS-041`, `SAFE-071` | `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `2.9.0`, latest published `v2.8.0`, current roadmap `v2.9.0` 정렬 기준. GitHub Release publish evidence가 아님 |
| V290-S01 2.x final contract freeze | `OPS-042`, `SAFE-072` | `verify-v290-final-contract-freeze` | Event POST/WebRTC/SSE/WS metadata, RTSP/WebRTC media path, Auth/Role/Scope, Rule/Profile payload의 2.x 최종 계약 기준. 3.0 migration 구현 evidence가 아님 |
| V290-S02 v2.8 feature regression bundle | `OPS-043`, `SAFE-073` | `verify-v290-v28-regression-bundle` | v2.8 완료 evidence 재사용이 아니라 v2.9 기준 재실행 evidence |
| V290-S03 2.x compatibility gate | `OPS-044`, `SAFE-074` | `verify-v290-2x-compatibility-baseline` | v2.5~v2.8 하위 verifier가 실제 실행한 범위만 PASS |
| V290-S04 release test records enforcement | `OPS-045`, `SAFE-075` | `verify-v290-release-test-records-enforcement` | 저장소 보존형 테스트 기록 체계, pass/fail 결과표, 미실행/제외 분리, cleanup/token 기록 기준. UI/30분/120분/published metadata 실행 evidence가 아님 |
| UI fulltest criteria freeze | `OPS-046`, `SAFE-076` | `verify-v290-ui-fulltest-criteria-freeze`, `verify-manual-ui-evidence` | 현행 route/control/action/role/viewport/theme·Policy v4 정의와 실제 UI 실행 증거의 분리. 명령 이름은 기존 CLI 호환용 |
| V290-S06 release evidence hygiene | `OPS-047`, `SAFE-077` | `verify-v290-release-evidence-hygiene`, `verify-release-evidence-index`, `verify-script-inventory` | 현행 기록 정책, 기능 정의, 명령 dispatch, 실제 UI 기준 연결과 PASS/FAIL vs 미실행/제외/manual-not-run/미확인 분리. 실제 UI/30분/120분/published metadata 실행 evidence가 아님 |
| V290-S07 public docs/assets refresh | `OPS-048`, `SAFE-078` | `verify-v290-public-docs-assets-refresh`, `verify-docs-ui-assets`, `verify-docs-links` | README/README.en/docs index/UI guide/docs asset policy/release-version policy refresh. 대표 이미지 직접 재캡처, UI 풀테스트, 30분/120분, published metadata 실행 evidence가 아님 |
| V290-S08 final stabilization run | `OPS-049`, `SAFE-079` | `verify-v290-final-stabilization-run` | build/auth/Ops-Client UI/rule/event/metadata/media-schema/docs-inventory 안정화 실행 기록 기준. UI 풀테스트 직접 조작, 30분/120분, published metadata, field smoke 실행 evidence가 아님 |
| V290-S09 owner release readiness | `OPS-050`, `SAFE-080` | `verify-v290-owner-release-readiness` | v2.9.0 local owner release readiness와 release close-out dry-run 기준. UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release, field smoke 실행 evidence가 아님 |

## v2.8.0 Operator-Supervised Action Readiness Coverage Mapping

이 절은 최신 published baseline의 기능 ID 연결입니다. 아래 행은 실행 evidence가
아니며, v2.9.0 완료 근거 또는 UI 풀테스트/30분/120분 PASS로 대체하지 않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| V280-S00 Baseline/source-of-truth | `OPS-039`, `SAFE-064` | `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets` | source `2.8.0`, latest published `v2.7.0`, current roadmap `v2.8.0` 정렬 기준. GitHub Release publish evidence가 아님 |
| V280-S01 2.x runway boundary | `OPS-039`, `SAFE-064` | 문서 gate 기준 | `2.8.0`/`2.9.0`/`3.0.0` 경계 문서화 기준. 3.0 설계 완료나 migration 구현 evidence가 아님 |
| V280-S02 Incident Action Readiness Queue | `UI-055`, `EVT-055`, `LAB-079`, `SAFE-065` | `verify-v280-incident-action-readiness-queue` | Ops-only readiness queue 기준. 외부 실제 발송, 자동 action write, UI 직접 조작 PASS가 아님 |
| V280-S03 Approval-gated Rule Draft Readiness | `UI-056`, `RULE-104`, `EVT-056`, `LAB-080`, `SAFE-066` | `verify-v280-approval-gated-rule-draft` | 수동 approval/staged draft 기준. full replay, 자동 저장, 자동 적용 evidence가 아님 |
| V280-S04 Evidence Intake and Field Readiness | `UI-057`, `SRC-032`, `EVT-057`, `LAB-081`, `SAFE-067` | `verify-v280-evidence-intake-field-readiness` | redacted intake와 field precondition 기준. endpoint/credential 없는 field PASS가 아님 |
| V280-S05 Runtime Evidence Window | `UI-058`, `EVT-058`, `LAB-082`, `SAFE-068` | `verify-v280-runtime-evidence-window` | bounded runtime evidence window 기준. 30분/120분/장기 녹화 evidence가 아님 |
| V280-S06 Client-safe Follow-up Digest | `CLIENT-024`, `SAFE-069` | `verify-v280-client-safe-followup-digest` | viewer-safe follow-up digest 기준. source/raw/debug/provider/rule editor/action control 비노출은 브라우저 직접 확인 전 UI PASS가 아님 |
| V280-S07 Release readiness | `UI-055`, `UI-056`, `UI-057`, `UI-058`, `CLIENT-024`, `OPS-040`, `SAFE-070` | `verify-v280-owner-release-readiness` | v2.8.0 local release readiness gate 기준. UI 풀테스트 직접 조작, 30분/120분, published metadata, tag/push/GitHub Release evidence가 아님 |

## v2.7.0 Operational Incident Command Loop Coverage Mapping

이 절은 최신 published baseline의 기능 ID 연결입니다. 아래 행은 실행 evidence가
아니며, v2.8.0 완료 근거 또는 UI 풀테스트/30분/120분 PASS로 대체하지 않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| V270-S01 Incident Triage Board | `UI-050`, `EVT-050`, `LAB-074`, `SAFE-058` | `verify-v270-incident-triage-board` | `/ops/events` board view, lane/filter/sort UI, viewer/client 비노출 기준. 브라우저 직접 조작 전 UI PASS가 아님 |
| V270-S02 Decision scorecard | `UI-051`, `EVT-051`, `LAB-075`, `SAFE-059` | `verify-v270-incident-decision-scorecard` | deterministic scorecard 기준. provider 호출, raw JSON/source URL 노출, schema/media 변경 evidence가 아님 |
| V270-S03 Operational Action Pack | `UI-052`, `EVT-052`, `LAB-076`, `SAFE-060` | `verify-v270-operational-action-pack` | evidence bundle/rule draft/alert dry-run/source health recheck 연결 기준. 외부 실제 발송과 자동 rule write는 비범위 |
| V270-S04 Rule What-if Preview | `UI-053`, `EVT-053`, `LAB-077`, `SAFE-061` | `verify-v270-rule-what-if-preview` | selected incident/rule suggestion preview 기준. full replay engine, 자동 저장, 자동 적용 evidence가 아님 |
| V270-S05 Operator outcome memory | `UI-054`, `EVT-054`, `LAB-078`, `SAFE-062` | `verify-v270-operator-outcome-memory` | 기존 Ops review state/audit 기반 deterministic history hint 기준. EventRecord top-level 변경과 client/viewer 노출은 비범위 |
| V270-S06 Release readiness | `UI-050`, `UI-051`, `UI-052`, `UI-053`, `UI-054`, `OPS-038`, `SAFE-063` | `verify-v270-owner-release-readiness` | v2.7.0 local release readiness gate 기준. UI 풀테스트 직접 조작, 30분/120분, published metadata, tag/push/GitHub Release evidence가 아님 |

## v2.6.0 Operational Hardening Coverage Mapping

이 절은 직전 published baseline의 기능 ID 연결입니다. 아래 행은 실행 evidence가 아니며,
v2.7.0 완료 근거 또는 UI 풀테스트/30분/120분 PASS로 대체하지 않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| V260-S01 Incident memory productization | `UI-045`, `EVT-046`, `LAB-069`, `SAFE-052` | `verify-v260-incident-memory-productization` | `/ops/events` Ops-only wrapper/static smoke 기준. 브라우저 직접 조작, provider 호출, auto rule 적용, 장시간 테스트 evidence가 아님 |
| V260-S02 Rule suggestion review | `UI-046`, `EVT-047`, `LAB-070`, `SAFE-053` | `verify-v260-rule-suggestion-review` | `/ops/events` incident-to-rule review wrapper와 `/ops/rules` draft-only 링크 기준. 자동 저장, provider 호출, schema/media 변경, UI 풀테스트 evidence가 아님 |
| V260-S03 ONVIF credential gate | `UI-047`, `SRC-031`, `LAB-071`, `SAFE-054` | `verify-v260-onvif-credential-gate` | `/ops/sources` credential gate와 `/ops/api/onvif/import-draft` redaction guard 기준. persistent store, external secret manager, 실장비 credential 성공, UI 풀테스트 evidence가 아님 |
| V260-S04 Runtime dashboard trends | `UI-048`, `EVT-048`, `LAB-072`, `SAFE-055` | `verify-v260-runtime-dashboard-trends` | `/ops/dashboard` page-session-only runtime trend card와 static smoke 기준. 장기 녹화, 30분/120분, UI 풀테스트, schema/media/client 변경 evidence가 아님 |
| V260-S05 Scenario extension | `UI-049`, `RULE-103`, `EVT-049`, `LAB-073`, `SAFE-056` | `verify-v260-scenario-cross-zone-reentry` | `/ops/rules` configured-zones A→B 후보, analysis-state, va-replay fixture 기준. Event POST/WebRTC/SSE/WS schema, media path, client 노출, UI 풀테스트 evidence가 아님 |
| V260-S06 Release readiness | `UI-045`, `UI-046`, `UI-047`, `UI-048`, `UI-049`, `OPS-037`, `SAFE-057` | `verify-v260-owner-release-readiness` | v2.6.0 Operational Hardening local release readiness gate 기준. UI 풀테스트 직접 조작, 30분/120분, published metadata, tag/push/GitHub Release evidence가 아님 |

## v2.5.0 Semantic Incident Memory Coverage Mapping

이 절은 현재 active target의 기능 ID 연결만 남깁니다. 아래 행은 실행 evidence가 아니며, UI 풀테스트/30분/120분 PASS로 대체하지 않습니다.

| Roadmap scope | Feature IDs | 대표 안정화 verifier | release evidence boundary |
| --- | --- | --- | --- |
| V250-S01 Event/incident text projection | `EVT-039`, `LAB-063`, `SAFE-043` | `verify-v250-incident-text-projection` | 검색 UI/SQLite index/model provider 실행 evidence가 아님 |
| V250-S02 Local incident memory index | `EVT-040`, `LAB-064`, `SAFE-044` | `verify-v250-incident-memory-index` | `/ops/events` UI/API, similarity/timeline/brief, external embedding/provider 실행 evidence가 아님 |
| V250-S03 `/ops/events` semantic search UI | `UI-039`, `EVT-041`, `SAFE-045` | `verify-v250-ops-events-semantic-search-ui` | 브라우저 직접 조작 전 UI PASS가 아님 |
| V250-S04 Incident timeline graph | `UI-040`, `EVT-042`, `LAB-065`, `SAFE-046` | `verify-v250-incident-timeline-graph` | 브라우저 직접 조작과 운영 데이터 graph 판독 전 UI PASS가 아님 |
| V250-S05 Explainable incident brief | `UI-041`, `EVT-043`, `LAB-066`, `SAFE-047` | `verify-v250-explainable-incident-brief` | provider 호출 성공이나 VLM default-on 근거가 아님 |
| V250-S06 Similar incident lookup | `UI-042`, `EVT-044`, `LAB-067`, `SAFE-048` | `verify-v250-similar-incident-lookup` | external embedding/provider 실행 evidence가 아님 |
| V250-S07 Client-safe incident digest | `CLIENT-023`, `SAFE-049` | `verify-v250-client-safe-incident-digest` | viewer role UI 직접 확인 전 UI PASS가 아님 |
| V250-S08 Redacted incident evidence bundle | `UI-043`, `EVT-045`, `LAB-068`, `SAFE-050` | `verify-v250-redacted-incident-evidence-bundle` | 실제 다운로드 파일 육안 검수 전 UI PASS가 아님 |
| V250-S09 Owner decomposition/release readiness | `UI-044`, `OPS-036`, `SAFE-051` | `verify-v250-owner-release-readiness` | close-out gate와 UI 풀테스트 기준 정리. 실제 UI 직접 조작, 30분/120분, tag/push/GitHub Release PASS가 아님 |

## UI 작업 영역과 결과 기록 연결

Auth·Client·Ops의 정적 검사 명령과 기능 ID는 [UI 구성요소 안내](product-shell-component-examples.md)에 둔다.
실제 실행의 개별 action·권한·시각·정리 기준은 [UI 풀테스트](manual-ui-fulltest.md),
결과 구조는 [결과 템플릿](manual-ui-result-template.md)과 `verify-manual-ui-evidence`로 연결한다.
`verify-v220-ui-evidence-closeout`은 이 연결을 확인할 뿐 실제 UI 실행 PASS를 만들지 않는다.

## Owner Source Map

| ID prefix | 코드 로직 owner | 제품 UI owner | 대표 verifier family |
| --- | --- | --- | --- |
| `UI-*` | `src/ingress/product_ui_*`, `src/ingress/webrtc_http_server.cpp` | Auth/Ops/Client shell | UI/auth/ops/v250 verifier family |
| `AUTH-*` | `src/ingress/http_auth.cpp`, product auth pages/users scripts | `/setup`, `/login`, `/password/change`, `/invite/setup`, `/ops/users` | auth verifier family |
| `SRC-*` | source registry/factory/ONVIF import/ops source scripts | `/ops/sources`, `/ops/api/source-registry/snapshot`, `/client/live`, `/client/dashboard` | source/ONVIF/UI verifier family |
| `RULE-*` | analysis query/scenario/rule engine, `webrtc_http_server.cpp` AnalysisDocumentRegistry/AnalysisRegistry와 Lab analysis CRUD route | `/ops/rules` controller/actions, `/client/live` overlay | rule/VA verifier family |
| `EVT-*` | event manager/storage/webrtc HTTP server | `/ops/dashboard`, `/ops/events`, `/ops/home` | event/VLM/v250 verifier family |
| `CLIENT-*` | client UI scripts/CSS, WebRTC egress/session | `/client/live`, `/client/dashboard`, `/client/request-access` | client/UI verifier family |
| `MEDIA-*` | session manager, source factory, stream registry, RTSP/WebRTC adapters | video-visible client routes only | codec/WebRTC/longrun verifier family |
| `LAB-*` | analysis query, VLM local stores, internal scripts | 비대상 | lab/VLM fixture verifier family |
| `SAFE-*` | schema/payload/media/auth/UI boundary owners | route guard와 client 비노출 화면 | safety/boundary verifier family |
| `OPS-*` | ops backup/evidence/release readiness scripts | 비대상 | ops evidence/readiness verifier family |

## Verifier Coverage Map

| 기능 ID 범위 | 안정화 verifier 후보 | 비고 |
| --- | --- | --- |
| `UI-001`~`UI-115` | auth, Ops, Client, VLM, v250/v260/v270/v280/v300/v310/v320/v330/v340/v350/v360/v370/v380/v390 UI verifier family | route/control/action source anchor는 exact-ID manifest가 관리하며 UI 직접 조작 evidence는 별도 필요 |
| `AUTH-001`~`AUTH-042` | `verify-auth-regression-matrix`, `verify-auth-bootstrap`, `verify-auth-users`, `verify-auth-routes`, `verify-auth-ui-smoke`, `verify-auth-scope-picker` | role/scope별 브라우저 증거는 별도 |
| `SRC-001`~`SRC-068` | source/ONVIF/UI/v340/v350/v360/v370/v380/v390 verifier family | ONVIF field success는 approved environment only |
| `RULE-001`~`RULE-112` | rule/VA/v350/v360/v370/v390 verifier family | 실제 UI 이벤트 발생 전수 evidence 없음. 실제 UI 이벤트 발생 전수 evidence 없으면 FAIL |
| `EVT-001`~`EVT-087` | event/VLM/v250/v260/v270/v280/v300/v310/v320/v330/v340/v350/v360/v370/v380/v390 verifier family | event log 육안 확인은 UI 풀테스트 |
| `CLIENT-001`~`CLIENT-042` | client/UI/v350/v360/v370/v380 verifier family | viewer 비노출은 브라우저 확인 필요 |
| `MEDIA-001`~`MEDIA-027` | codec/WebRTC/external TURN/WHEP verifier family | 30분/120분은 사용자 지시 필요 |
| `LAB-001`~`LAB-126` | lab/VLM/v250/v260/v270/v280/v300/v310/v340/v350/v360/v370/v380/v390 fixture verifier family | 제품 UI 비대상 |
| `SAFE-001`~`SAFE-216` | safety/boundary verifier family | schema/media/auth/UI automation 불변 조건 |
| `OPS-035`~`OPS-184` | ops evidence/readiness verifier family | PR/main/tag/GitHub Release 실행 evidence와 분리 |

## VA Manual UI Seed Matrix

| 항목 | 기준 |
| --- | --- |
| fixture | `test/fixtures/manual_ui_fulltest_va_seed_matrix.json` |
| dry-run 준비 | 미공개 current source에서는 `./server.sh prepare-manual-ui-fulltest-seed --dry-run --published-seed-baseline`으로 latest published fixture를 명시 선택합니다. HTTP 요청 없이 numeric ID, payload 참조, media file 존재, coverage를 확인하며 UI/event evidence가 아닙니다. 상태 표기는 `dry-run 준비 가능, 서버 적용 evidence 없음`으로 남깁니다. |
| registry 파일 준비 | `./server.sh prepare-manual-ui-fulltest-seed --dry-run --published-seed-baseline --emit-registry-dir <dir>`은 throwaway registry 파일을 생성합니다. 이 결과도 UI/event evidence가 아닙니다. |
| registry preconditions file | `preconditions.json`은 throwaway registry 시작 조건 파일입니다. 파일 생성은 서버 적용, 제품 UI 조작, EventRecord 확인 evidence가 아닙니다. |
| apply 경계 | 미공개 current source의 실제 서버 적용은 사용자 지시 후 `--apply --published-seed-baseline --confirm-throwaway-data --http-base <url>`로만 수행하며, 적용 후에도 인앱 브라우저 확인 전에는 UI PASS가 아닙니다. |
| final state | profiles, event templates, VA rules가 모두 남아 있어야 하며 event log 확인 전 삭제하지 않음 |

## 30-Minute And 120-Minute Mapping

120분 조건부 대상은 memory growth, runtime drift, fanout/media path 고위험 변경,
VLM queue/backpressure 신호가 있을 때 안정화/30분/UI evidence와 분리해 기록합니다.

| 영역 | 대상 기능 | 실행 기준 |
| --- | --- | --- |
| 30분 soak | media/session/runtime, client live, selected rule/event/runtime queue rows | 사용자 장기간 테스트 지시 또는 명시 요청된 경우 `verify-predev --soak-minutes 30` 계열. 요청이 없으면 미실행으로 기록 |
| 120분 | media fanout, source worker lifecycle, non-blocking safety, runtime/cache drift high-risk rows | memory growth/runtime drift 고위험 변경 시 사용자에게 먼저 말하고 승인 후 실행 |

## Coverage Start Conditions

30분, 120분, UI 풀테스트는 실패 후 재시작 비용이 크므로 아래 항목이 먼저 `PASS` 또는 명시 제외로 정리되지 않으면 시작하지 않습니다.

| 시작 조건 | 긴 테스트 전 확인 | 실패 시 처리 |
| --- | --- | --- |
| 기능/route 목록 freeze | 현재 문서의 기능 ID 목록과 result template route/control/action 목록이 맞음 | mapping/template 수정 후 긴 테스트 시작 전 재검수 |
| side-effect 선수 gate | build/auth/Ops/Client/Rule/VA/WebRTC/SSE/WS/Event POST/media path verifier 목록이 실행 계획에 있음 | 선수 gate 실패 시 30분/120분/UI 시작 금지 |
| auth/env/fixture | auth password env, throwaway registry, output artifact 경로 기록 | 누락이면 긴 테스트 시작 전 중단 |
| UI phase order | Auth/setup, route/nav, fixture seed, VLM redaction, VA EventRecord, responsive/theme 순서로 early failure를 앞에 둠 | 앞 phase 실패 시 뒤 phase로 진행하지 않음 |

## Classification Rules

| 값 | 의미 |
| --- | --- |
| UI 필요: 필요 | 제품 화면에서 사용자가 직접 조작하거나 확인해야 합니다. |
| UI 필요: 간접 | 별도 제품 화면은 아니지만 화면 상태, redirect, nav, scope, session 결과로 확인되어야 합니다. |
| UI 필요: 비대상 | 제품 UI를 만들면 안 되거나 API/정책/backend/계약 기능입니다. |
| 테스트 필요: 필요 | 해당 기능은 하나 이상의 테스트 영역에 반드시 들어갑니다. |
| PASS 기준 | 요구 조건입니다. 실제 PASS 보고는 실행 evidence가 있을 때만 가능합니다. |

## A. Screen And Route

| ID | 기능 | UI 필요 | 테스트 필요 | 테스트 영역 | PASS 기준 |
| --- | --- | --- | --- | --- | --- |
| UI-001 | `/` 진입 후 제품 시작 route로 이동 | 필요 | 필요 | 안정화, UI | auth/setup 상태별 redirect가 실제 route와 브라우저 화면에서 일치 |
| UI-002 | `/setup` 최초 관리자 설정 화면 | 필요 | 필요 | 안정화, UI | setup form 표시, S08 `auth-form-grid`/password policy panel, weak/strong password flow 직접 확인 |
| UI-003 | `/login` 로그인 화면 | 필요 | 필요 | 안정화, UI | S08 `auth-login-form` credential 입력 후 role landing 확인 |
| UI-004 | `/password/change` 비밀번호 변경 화면 | 필요 | 필요 | 안정화, UI | S08 `auth-password-change-form`, 사용자 지정 테스트 pw -> 임시 pw 변경 성공, 임시 pw 로그인, 즉시 원래 pw 재사용 거부, history count 기준 복원 후 최종 로그인 확인 |
| UI-005 | `/logout` 세션 종료 | 간접 | 필요 | 안정화, UI | logout action 후 세션 종료와 보호 route 재접근 차단 확인 |
| UI-006 | `/auth/whoami` 현재 세션 확인 | 간접 | 필요 | 안정화 | principal/schema가 role/scope와 일치 |
| UI-007 | `/invite/setup` 초대 기반 계정 설정 | 필요 | 필요 | 안정화, UI | S08 `auth-invite-setup-form`, invite setup 전후 login/client 접근 경계 확인 |
| UI-008 | `/client/request-access` 시청자 접근 요청 | 필요 | 필요 | 안정화, UI | S08 `auth-access-request-form`, request submit, pending copy, 승인 전 접근 차단 확인 |
| UI-009 | `/ops/home` 운영 Home | 필요 | 필요 | 안정화, UI | home summary/nav/status와 S05 `ops-workspace-home` action grid가 표시되고 320/390/760/1180 overflow 없음 |
| UI-010 | `/ops/dashboard` 운영 Dashboard | 필요 | 필요 | 안정화, UI | filter/search/copy/refresh, root cause/runtime/event panel, S05 `ops-workspace-dashboard` diagnostic grid 표시 확인 |
| UI-011 | `/ops/sources` 채널 / 소스 관리 | 필요 | 필요 | 안정화, UI | source/view CRUD와 validation을 직접 조작 |
| UI-012 | `/ops/rules` VA 룰 / 프로파일 / 이벤트 템플릿 관리 | 필요 | 필요 | 안정화, UI | rule/template/profile CRUD, validation, preview, S06 `rules-workspace` readiness/assist/catalog/detail flow와 320/390/760/1180 overflow 확인 |
| UI-013 | `/ops/users` 사용자 관리 | 필요 | 필요 | 안정화, UI | user/invite/access request/role/scope flow 확인 |
| UI-014 | `/ops/events` Operator Event Review Inbox | 필요 | 필요 | 안정화, UI | operator review inbox list/detail, evidence refs, review state, operator note, false-positive/action target 저장 흐름과 primary nav 비노출 경계 확인 |
| UI-015 | `/client/live` 시청자 Live | 필요 | 필요 | 안정화, UI, 30분 | video viewport/control/status/overlay, S07 `client-live-workspace` video-first grid, viewer redaction, session 지속성 확인 |
| UI-016 | `/client/dashboard` 시청자 Dashboard | 필요 | 필요 | 안정화, UI | viewer scope 내 dashboard/filter/sort/copy와 S07 `client-viewer-dashboard` status/event summary 확인 |
| UI-017 | `/client/events` 시청자 이벤트 route | 필요 | 필요 | 안정화, UI | viewer scope 내 events 표시, S07 `client-viewer-events` direct route, 비노출 경계 확인 |
| UI-018 | `/lab`, `/lab/rules`, `/lab/import`, `/webrtc/test` 제품 UI 미제공 / 404 | 비대상 | 필요 | 안정화, UI | 이전 제품 UI route와 임의 route가 제품 UI로 열리지 않음 |
| UI-019 | light/dark theme-aware 공통 UI | 필요 | 필요 | UI | 주요 화면에서 contrast/token/상태 색상 일관성 확인 |
| UI-020 | desktop 반응형 화면 | 필요 | 필요 | UI | 1180px 이상에서 nav/table/form/video 겹침 없음 |
| UI-021 | mobile 반응형 화면 | 필요 | 필요 | UI | 320px/390px에서 text/control/video overflow 없음 |
| UI-022 | `/ops/vlm` VLM 설치/연결 준비 | 필요 | 필요 | 안정화, UI | Ops-only route에서 local/cloud dry-run 후보, cloud opt-in guard, 단일 선택 상태, 실행/저장 없음 boundary가 표시되고 viewer/client에는 노출되지 않음 |
| UI-023 | `/ops/vlm` VLM profile 저장 | 필요 | 필요 | 안정화, UI | 선택한 dry-run 후보를 profile ID, prompt profile, 평가 상태, 활성화/fallback/disable 상태와 함께 저장하고 저장 목록/삭제가 Ops-only로 동작 |
| UI-024 | `/ops/vlm` VLM Privacy/전송 guard | 필요 | 필요 | 안정화, UI | Cloud 후보에서 외부 전송 경고 확인과 provider logging/retention 검토가 profile 저장 전 guard로 표시되고, local 후보는 provider 전송 없음 상태로 표시 |
| UI-025 | `/ops/vlm` PC capability/recommendation 요약 | 필요 | 필요 | 안정화, UI | hardware class, runtime readiness, 추천/대안/비추천 사유가 Ops-only로 표시되고 자동 설치/호출/저장 action은 발생하지 않음 |
| UI-026 | `/ops/vlm` local model dry-run 후보 선택 | 필요 | 필요 | 안정화, UI | local 후보 선택 버튼이 단일 선택 상태를 반영하고 model download, runtime install, profile 저장 없이 dry-run 상태만 갱신 |
| UI-027 | `/ops/vlm` cloud connection dry-run 후보 선택 | 필요 | 필요 | 안정화, UI | cloud opt-in 전 후보가 disabled 상태이며 opt-in 확인 후에도 provider API 호출/credential 저장 없이 dry-run 선택만 반영 |
| UI-028 | `/ops/vlm` profile 활성화/fallback/disable control | 필요 | 필요 | 안정화, UI | profile row의 active/fallback/disabled 상태가 저장 목록과 상세 copy에 반영되고 VLM runtime 호출은 발생하지 않음 |
| UI-029 | `/ops/vlm` profile 삭제 action | 필요 | 필요 | 안정화, UI | 삭제 버튼이 Ops-only로 동작하고 삭제 후 목록에서 제거되며 EventRecord, sidecar, media path에는 영향 없음 |
| UI-030 | `/ops/vlm` evaluation/prompt profile 표시 | 필요 | 필요 | 안정화, UI | 평가 상태, prompt profile, language/JSON stability planning 값이 저장 profile에 표시되고 benchmark PASS로 과장하지 않음 |
| UI-031 | `/ops/vlm` raw details 접힘 영역 | 필요 | 필요 | 안정화, UI | dry-run/profile diagnostic JSON은 Ops debug details 안에만 접혀 있고 viewer/client 화면에는 노출되지 않음 |
| UI-032 | `/ops/events` VLM review detail control | 필요 | 필요 | 안정화, UI | VLM summary, explanation, false-positive hints, operator questions, evidence availability가 Ops event review 안에서만 열리고 client/viewer에는 노출되지 않음 |
| UI-033 | `/ops/vlm` VLM runtime status panel | 필요 | 필요 | 안정화, UI | provider 상태, runtime 연결 상태, 마지막 evaluation, 실패 사유, privacy mode, default-off 상태가 Ops-only panel에 표시되고 client/viewer에는 노출되지 않음 |
| UI-034 | `/ops/vlm` VLM evaluation result workflow | 필요 | 필요 | 안정화, UI | evaluation result 후보를 latency/JSON/explanation/hallucination/language 축으로 비교하고 profile draft 반영 버튼이 model/prompt/evaluation 상태만 채우며 자동 저장/활성화/runtime 호출은 하지 않음 |
| UI-035 | `/ops/events` VLM review action workflow | 필요 | 필요 | 안정화, UI | VLM review card의 action/target/note control이 `accept`, `dismiss`, `review-needed`를 Ops review state에 저장하고 EventRecord/Event POST/metadata/media path와 client/viewer 노출을 바꾸지 않음 |
| UI-036 | `/ops/rules` VLM Rule suggestion draft workflow | 필요 | 필요 | 안정화, UI | VLM rule draft 후보 refresh/kind filter/`폼에 적용`이 이벤트 템플릿 form draft만 채우고, 기존 저장 버튼 전에는 `/lab/analysis/rules`/`va-rules` write, 자동 Rule/Profile 적용, runtime/provider 호출이 발생하지 않음 |
| UI-037 | `/ops/events` Event Action and Incident Workflow | 필요 | 필요 | 안정화, UI | incident status/id/action target control이 `new`, `review-needed`, `acknowledged`, `in-progress`, `closed`, `false-positive`를 Ops review state에 저장하고 events audit trail에 `incident-action-update`로 표시되며 EventRecord/Event POST/metadata/media path와 client/viewer 노출을 바꾸지 않음 |
| UI-038 | `/ops/events` Alert Dry-run and Delivery Attempt Log | 필요 | 필요 | 안정화, UI | alert target draft의 dry-run button이 payload preview와 dry-run result를 표시하고 delivery attempt log에 `dry-run`/`externalDeliveryPerformed=false`를 남기며 endpoint secret과 Event POST payload를 노출하지 않음 |
| UI-039 | `/ops/events` Semantic Incident Search | 필요 | 필요 | 안정화, UI | 검색 입력, rule/source/incident status/time filter, `memorySearch` 결과, matched evidence highlight가 `/ops/events`에 Ops-only로 표시되고 primary nav/client/viewer에는 노출되지 않음 |
| UI-040 | `/ops/events` Incident Timeline Graph | 필요 | 필요 | 안정화, UI | source state → EventRecord → operator action → alert dry-run → close state graph가 `/ops/events`에 Ops-only로 표시되고 graph node/edge가 source URL/raw/debug/provider material 없이 연결됨 |
| UI-041 | `/ops/events` Explainable Incident Brief | 필요 | 필요 | 안정화, UI | action/object/context/environment slot 기반 brief가 `/ops/events`에 Ops-only로 표시되고 VLM enrichment는 default-off, provider call 없음, client/viewer 노출 없음으로 표시됨 |
| UI-042 | `/ops/events` Similar Incident Lookup | 필요 | 필요 | 안정화, UI | rule/scenario/source/status/action target 기반 similar incident lookup group이 `/ops/events`에 Ops-only로 표시되고 raw JSON/source URL/debug/provider material 없이 deterministic score와 explanation term만 표시됨 |
| UI-043 | `/ops/events` Redacted Incident Evidence Bundle | 필요 | 필요 | 안정화, UI | `/ops/events` evidence action이 raw signed bundle과 별도로 release-safe bundle 버튼을 제공하고 redacted manifest-only export 경계를 표시함 |
| UI-044 | `/ops/events` Semantic Incident Memory UI 풀테스트 준비 기준 | 필요 | 필요 | 안정화, UI | semantic search, timeline graph, explainable brief, similar lookup, release-safe bundle을 route/control/action 단위 UI 풀테스트 기준으로 분리하고 자동 smoke나 raw JSON/API-only 확인을 UI PASS로 쓰지 않음 |
| UI-045 | `/ops/events` VLM Summary Candidate Review | 필요 | 필요 | 안정화, UI | VLM summary candidate review panel이 `media-server.ops.vlm-summary-candidate-review.v1` wrapper, candidate count, matched terms, manual review route를 Ops-only로 표시하고 client/viewer에는 노출되지 않음 |
| UI-046 | `/ops/events` Incident-to-rule suggestion review | 필요 | 필요 | 안정화, UI | Event review row가 matching VLM rule suggestion을 `media-server.ops.incident-rule-suggestion-review.v1` 카드로 표시하고 `/ops/rules` draft-only manual save route로만 연결함 |
| UI-047 | `/ops/sources` ONVIF credential gate | 필요 | 필요 | 안정화, UI | ONVIF probe draft tool이 `media-server.onvif-credential-binding-gate.v1` gate status를 표시하고 secret input/reference echo 없이 source:write/reference-only/store-off 경계를 보여줌 |
| UI-048 | `/ops/dashboard` Runtime dashboard trend card | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 page-session-only sample로 runtime baseline/sparkline 후보, delta, longrun evidence 아님 상태를 운영 card에 표시하고 persistent trend store를 만들지 않음 |
| UI-049 | `/ops/rules` ReEntry cross-zone review control | 필요 | 필요 | 안정화, UI | ReEntry `configured-zones` 기준이 source zone A 이탈 후 `reEntryZoneIds` destination B 진입 후보임을 select/summary/review copy로 표시하고 event/schema/media/client 경계를 바꾸지 않음 |
| UI-050 | `/ops/events` Incident Triage Board | 필요 | 필요 | 안정화, UI | `/ops/events`가 priority/review state/source/rule/scenario/similar incident/VLM candidate 기준의 lane/filter/sort board를 `media-server.ops.incident-triage-board.v1`로 표시하고 client/viewer에는 노출하지 않음 |
| UI-051 | `/ops/events` Incident Decision Scorecard | 필요 | 필요 | 안정화, UI | `/ops/events`가 EventRecord/source health/similar incident/VLM summary/rule candidate/operator review age를 deterministic priority reason chip으로 표시하고 provider 호출/raw JSON/source URL 노출 없이 Ops-only로 유지함 |
| UI-052 | `/ops/events` Operational Action Pack | 필요 | 필요 | 안정화, UI | `/ops/events`가 release-safe evidence bundle, `/ops/rules` draft route, alert dry-run, source health recheck dry-run을 한 action pack card로 표시하고 외부 실제 발송/자동 rule write 없이 Ops-only로 유지함 |
| UI-053 | `/ops/events` Rule What-if Preview | 필요 | 필요 | 안정화, UI | `/ops/events`가 selected incident/EventRecord와 rule suggestion 후보를 저장 전 condition preview/draft comparison으로 표시하고 `/ops/rules` draft-only 수동 저장 경로로만 연결하며 full replay engine/자동 저장/자동 적용 없이 Ops-only로 유지함 |
| UI-054 | `/ops/events` Operator Outcome Memory | 필요 | 필요 | 안정화, UI | `/ops/events`가 accept/dismiss/review-needed outcome과 기존 Ops review/audit 상태를 deterministic history hint로 표시하고 새 저장소/자동 학습/client viewer 노출 없이 Ops-only로 유지함 |
| UI-055 | `/ops/events` Incident Action Readiness Queue | 필요 | 필요 | 안정화, UI | `/ops/events`가 operator 승인 가능한 follow-up 후보를 ready/blocked/field-smoke-needed/not-run 상태로 분리해 표시하고 외부 실제 발송, 자동 action write, EventRecord/Event POST/WebRTC/SSE/WS/media path 변경 없이 Ops-only로 유지함 |
| UI-056 | `/ops/rules` Approval-gated Rule Draft Readiness | 필요 | 필요 | 안정화, UI | `/ops/rules`가 incident/rule suggestion 후보를 approval state, validation summary, staged draft context로 표시하고 수동 저장 전 Rule/Profile registry write, 자동 저장, 자동 적용을 만들지 않음 |
| UI-057 | `/ops/events` Evidence Intake and Field Readiness | 필요 | 필요 | 안정화, UI | `/ops/events`가 redacted evidence intake, source health recheck, field smoke precondition을 passed/failed/blocked/not-run으로 구분하고 credential/source/raw/debug material을 노출하지 않음 |
| UI-058 | `/ops/events` Runtime Evidence Window | 필요 | 필요 | 안정화, UI | `/ops/events` incident detail이 bounded runtime/source/event evidence window를 Ops-only로 표시하되 장기 저장소, 30분/120분 evidence, client/viewer exposure를 만들지 않음 |
| UI-059 | `/ops/events` V300 Event Evidence Search UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 V300 Feature/Search Index 기반의 search/detail UI를 Ops-only로 표시하고 evidence timeline, feature reasons, retry action, pin status, retention status를 source URL/raw provider/debug/client exposure 없이 보여줌 |
| UI-060 | `/ops/events` V310 Replay Timeline UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 EventRecord evidence refs 기반 event frame, representative image, frame bundle, encoded clip timeline과 FrameRef/PTS mapping을 Ops-only로 표시하고 source URL/raw JSON/debug/client exposure 없이 유지함 |
| UI-061 | `/ops/events` V310 Operator Feature Correction | 필요 | 필요 | 안정화, UI | `/ops/events`가 correctedFeatureLabel, featureAliases, reanalysisRequested/reanalysisReason control과 summary card를 Ops-only로 표시하고 기존 review 저장 버튼으로 event review state에만 반영하며 client/viewer에는 노출하지 않음 |
| UI-062 | V320 Step 3 Unified Ops Events Workspace UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 `media-server.ops.v320-unified-events-workspace.v1` 기반 resolution queue, resolution detail, resolution timeline을 한 작업공간으로 표시하고 source URL/raw JSON/debug/client exposure 없이 유지함 |
| UI-063 | V320 Step 4 Evidence Quality Layer UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 `media-server.ops.v320-evidence-quality.v1` 기반 evidence completeness, deterministic confidence, replay coverage hint를 unified resolution detail 안에 표시하고 source URL/raw JSON/debug/client exposure 없이 유지함 |
| UI-064 | V320 Step 5 Source Reliability Context UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 `media-server.ops.v320-source-reliability-context.v1` 기반 source health, recent failure, operator recheck hint를 unified resolution detail 안에 표시하고 source URL/raw JSON/debug/client exposure/source registry write 없이 유지함 |
| UI-065 | V320 Step 6 AI Review Quality Context UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 `media-server.ops.v320-ai-review-quality-context.v1` 기반 correction/review signal, uncertainty reason, quality badge를 unified resolution detail 안에 표시하고 source URL/raw JSON/debug/client exposure/provider call 없이 유지함 |
| UI-066 | V320 Step 7 Operator Resolution Flow UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 `media-server.ops.v320-operator-resolution-flow.v1` 기반 assignment target, operator note, close/reopen 가능 상태, audit trail을 unified resolution detail 안에 표시하고 source URL/raw JSON/debug/client exposure 없이 유지함 |
| UI-067 | V320 Step 8 Action Readiness Checklist UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 `media-server.ops.v320-action-readiness-checklist.v1` 기반 readiness status, rule draft, evidence bundle, notification readiness checklist와 blocker chip을 unified resolution detail 안에 표시하고 자동 action write, external delivery, source URL/raw JSON/debug/client exposure 없이 유지함 |
| UI-068 | V320 Step 9 Client-safe Resolution Digest UI | 필요 | 필요 | 안정화, UI | `/client/live`, `/client/dashboard`, `/client/events`가 `media-server.client.resolution-digest.v1` 기반 resolutionStatus/resolutionLabel/summaryText/severity/timelineHint/time만 표시하고 source URL/raw JSON/debug/provider/operator note/action control을 노출하지 않음 |
| UI-069 | V320 Step 10 Resolution Search & Metrics UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 `media-server.ops.v320-resolution-search-metrics.v1` 기반 active resolution filters, saved view presets, operations metric summary를 unified resolution detail 안에 표시하고 saved view write/source URL/raw JSON/debug/client exposure 없이 유지함 |
| UI-070 | V330 Step 5 Incident-to-Source Correlation UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 `media-server.ops.v330-incident-source-correlation.v1` 기반 source cause, closure impact, source handoff를 unified resolution detail 안에 표시하고 source URL/raw JSON/debug/client exposure 없이 유지함 |
| UI-071 | V330 Step 6 Operator Recheck and Recovery Queue UI | 필요 | 필요 | 안정화, UI | `/ops/events`가 `media-server.ops.v330-operator-recheck-recovery-queue.v1` 기반 failed-only recheck, retry candidate, recovery checklist, dry-run result, operator note link를 unified resolution detail 안에 표시하고 source URL/raw JSON/debug/client exposure/자동 recovery 없이 유지함 |
| UI-072 | V330 Step 7 Client-safe Source Status Digest UI | 필요 | 필요 | 안정화, UI | `/client/live`, `/client/dashboard`, `/client/events`가 `media-server.client.source-status-digest.v1` 기반 sourceStatus/connectionStatus/videoFrameStatus/metadataStatus/summaryText/severity/timelineHint만 표시하고 source URL/raw locator/raw JSON/debug/credential/operator material/action control을 노출하지 않음 |
| UI-073 | V330 Step 9 Source Reliability Search and Metrics UI | 필요 | 필요 | 안정화, UI | `/ops/sources`가 `media-server.ops.v330-source-reliability-search-metrics.v1` 기반 source health filters, saved reliability view presets, reconnect/stale/offline metric summary와 search result list를 표시하고 saved view write/source URL/raw locator/raw JSON/debug/client exposure 없이 유지함 |
| UI-074 | V330 Step 10 Ops Backup and Recovery Source Handoff UI | 필요 | 필요 | 안정화, UI | `/ops/sources`가 `media-server.ops.v330-backup-recovery-source-handoff.v1` 기반 source registry snapshot, PublishedView registry, source health snapshot, recovery validation plan handoff를 표시하고 source URL/raw locator/raw JSON/debug/credential/client exposure 없이 유지함 |
| UI-075 | V340 Step 6 Ops Continuity Drill Workspace UI | 필요 | 필요 | 안정화, UI | `/ops/sources`가 `media-server.ops.v340-continuity-drill-workspace-ui.v1` 기반 drill package, validation status, blocked/ready 상태, source health drift를 read-only로 표시하고 source URL/raw locator/raw JSON/debug/credential material과 자동 recovery/source registry write를 노출하지 않음 |
| UI-076 | V340 Step 7 Approval-Gated Recovery Checklist and Audit UI | 필요 | 필요 | 안정화, UI | `/ops/sources`가 `media-server.ops.v340-approval-gated-recovery-checklist.v1` 기반 operator note, ready/blocked/field-smoke-needed/not-run 상태, dry-run result, Ops audit link를 read-only로 표시하고 source URL/raw locator/raw JSON/debug/credential material과 자동 recovery/source registry write를 노출하지 않음 |
| UI-077 | V340 Step 8 Client-safe Maintenance Digest UI | 필요 | 필요 | 안정화, UI | `/client/live`, `/client/dashboard`, `/client/events`가 `media-server.client.v340-maintenance-digest.v1` 기반 maintenance/recovering/unavailable viewer-safe digest를 표시하고 source URL/raw locator/raw JSON/debug/credential material/operator note/Ops audit/dry-run/recovery action을 노출하지 않음 |
| UI-078 | V340 Step 9 Drill Evidence Export and Cleanup Manifest UI | 필요 | 필요 | 안정화, UI | `/ops/sources`가 `media-server.ops.v340-drill-evidence-export-cleanup-manifest.v1` 기반 redacted drill artifact manifest, minimum retained evidence, /tmp cleanup manifest, sensitive material scan boundary를 read-only로 표시하고 source URL/raw locator/raw JSON/debug/credential material/raw audit body를 노출하지 않음 |
| UI-079 | V340 Step 10 Field Bridge Condition Gates UI | 필요 | 필요 | 안정화, UI | `/ops/sources`가 `media-server.ops.v340-field-bridge-condition-gates.v1` 기반 ONVIF 실기기, external WHEP/TURN, real cloud/VLM provider 조건 gate와 source-only PASS boundary를 read-only로 표시하고 endpoint URL/raw locator/raw JSON/debug/credential/provider material을 노출하지 않음 |
| UI-080 | V350 Step 4 incident command handoff detail | 필요 | 필요 | 안정화, UI | `/ops/events` selected detail이 `media-server.ops.v350-incident-command-handoff.v1` 기반 source 원인, continuity drill 후보, command plan 초안을 read-only로 표시하고 source/view/rule write, client notice 발송, media/schema mutation을 만들지 않음 |
| UI-081 | V350 Step 6 Ops Command Workspace UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v350-command-workspace-ui.v1` 기반 incident, source, drill, staged plan, client impact flow를 read-only로 표시하고 source URL/raw locator/raw JSON/debug/credential material과 command execution/source-view-rule write를 노출하지 않음 |
| UI-082 | V350 Step 7 Drill Run Ledger and Plan Comparison UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v350-drill-run-ledger.v1` 기반 drill run id, operator note, blocker, evidence refs, previous run diff를 read-only로 표시하고 drill run write/operator note write/command execution을 수행하지 않음 |
| UI-083 | V350 Step 8 Client Impact Forecast UI | 필요 | 필요 | 안정화, UI | `/client/live`, `/client/dashboard`, `/client/events`가 `media-server.client.v350-impact-forecast.v1` 기반 source/view/command plan 영향 forecast를 viewer-safe로 표시하고 source URL/raw locator/debug/operator/command detail을 노출하지 않음 |
| UI-084 | V350 Step 9 Client-safe Operations Notice UI | 필요 | 필요 | 안정화, UI | `/client/live`, `/client/dashboard`, `/client/events`가 `media-server.client.v350-operations-notice.v1` 기반 maintenance/degraded/recovering/available 상태와 timeline hint만 표시하고 source URL/raw locator/debug/operator/command/incident detail을 노출하지 않음 |
| UI-085 | V350 Step 10 Operations Export Bundle and Handoff Map UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v350-export-bundle-handoff-map.v1` 기반 Operations Export Bundle과 Handoff Map을 표시하고 command plan refs, drill ledger refs, field evidence refs, client impact forecast refs를 release-safe/read-only로만 노출함 |
| UI-086 | V350 Step 11 Field Evidence Intake UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v350-field-evidence-intake.v1` 기반 Field Evidence Intake를 표시하고 ONVIF, external WHEP/TURN, cloud/VLM provider의 redacted field evidence, execution conditions, not-run 상태를 raw endpoint/credential/provider/VLM material 없이 노출함 |
| UI-087 | V350 Step 12 VLM-assisted Ops Explanation UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v350-vlm-assisted-explanation.v1` 기반 VLM-assisted Ops Explanation을 default-off로 표시하고 command plan blocker, incident/source relation, operator review hint를 raw prompt/provider response/credential material 없이 노출함 |
| UI-088 | V360 Step 7 Ops Simulation Workspace UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v360-simulation-workspace-ui.v1` 기반 simulation input, run, impact diff, readiness blocker를 read-only로 표시하고 command execution/source-view-rule write/client notice 발송을 수행하지 않음 |
| UI-089 | V360 Step 8 Simulation Run Ledger and Comparison UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard` simulation workspace가 `media-server.ops.v360-simulation-run-ledger.v1` 기반 simulation run id, input ref, result diff, operator note, previous run diff를 read-only로 표시하고 simulation 실행/operator note write/client notice 발송을 수행하지 않음 |
| UI-090 | V360 Step 9 Client Notice Preview UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard` simulation workspace가 `media-server.ops.v360-client-notice-preview.v1` 기반 maintenance/degraded/recovering notice preview를 preview-only로 표시하고 client notice send/persist 또는 viewer client payload 변경을 수행하지 않음 |
| UI-091 | V360 Step 10 Rule/VA What-if Replay Pack UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard` simulation workspace가 `media-server.ops.v360-rule-va-what-if-replay-pack.v1` 기반 rule threshold, preset, scenario what-if 후보를 read-only로 표시하고 rule apply/EventRecord write/media mutation을 수행하지 않음 |
| UI-092 | V360 Step 11 Simulation Export Bundle UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard` simulation workspace가 `media-server.ops.v360-simulation-export-bundle.v1` 기반 simulation input/output, blocker, handoff map refs를 redacted release-safe bundle으로 표시하고 artifact export/file write/handoff write를 수행하지 않음 |
| UI-093 | V360 Step 12 Field Evidence Simulation Adapter UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard` simulation workspace가 `media-server.ops.v360-field-evidence-simulation-adapter.v1` 기반 ONVIF, external WHEP/TURN, cloud/VLM provider 조건부/not-run evidence와 readiness blocker ref를 raw endpoint/credential/provider material 없이 표시함 |
| UI-094 | V360 Step 13 VLM-assisted Simulation Explanation UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard` simulation workspace가 `media-server.ops.v360-vlm-assisted-simulation-explanation.v1` 기반 VLM-assisted Simulation Explanation을 default-off로 표시하고 blocker, impact diff, operator review hint를 raw prompt/provider response/credential material 없이 노출함 |
| UI-095 | V370 Step 11 Site Operations Workspace UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v370-site-operations-workspace-ui.v1` 기반 site list, health rollup, runbook queue, impact detail을 read-only로 표시하고 source URL/raw locator/raw JSON/debug/credential/operator material과 source/view/runbook/approval write를 노출하지 않음 |
| UI-096 | V370 Step 12 Client Notice by Site/View Group UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v370-client-notice-by-site-view-group.v1` 기반 site/view group viewer-safe notice preview와 delivery queue를 preview-only로 표시하고 client notice send/persist 또는 viewer client payload 변경을 수행하지 않음 |
| UI-097 | V370 Step 13 Rule/VA What-if by Site UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v370-rule-va-what-if-by-site.v1` 기반 site-scoped rule threshold/scenario what-if 후보, site impact delta, EventRecord/VA fixture refs를 read-only로 표시하고 rule apply/EventRecord write/media mutation을 수행하지 않음 |
| UI-098 | V370 Step 14 Field Evidence Attachment UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v370-field-evidence-attachment.v1` 기반 site/runbook field evidence attachment, condition refs, approval/runbook refs, not-run/conditional evidence boundary를 표시하고 field smoke, endpoint/provider 실행, source/view/runbook/approval write, raw endpoint/credential/provider material 노출을 수행하지 않음 |
| UI-099 | V370 Step 15 Limited Safe Execution Pilot UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v370-limited-safe-execution-pilot.v1` 기반 source recheck 또는 notice queue pilot 후보, approval gate state, execution preview, idempotency key를 표시하고 source recheck 실행, notice send/queue write, source/view/runbook/approval write를 수행하지 않음 |
| UI-100 | V370 Step 16 Outcome Reconciliation UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v370-outcome-reconciliation.v1` 기반 pre-simulation ref, post-execution not-run ref, source impact diff, EventRecord/client impact diff, pending reason을 표시하고 pilot execution, EventRecord write, client notice send, source/view/client/media mutation을 수행하지 않음 |
| UI-101 | V370 Step 17 Export / Handoff Bundle UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v370-export-handoff-bundle.v1` 기반 bundle item, handoff map, redaction review, release safety boundary를 표시하고 artifact/file/handoff write, client notice send, raw material 노출을 수행하지 않음 |
| UI-102 | V380 Step 10 Ops Action Control Workspace UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v380-action-control-workspace-ui.v1` 기반 request/approval/readiness/pilot/receipt flow를 read-only로 표시하고 action execution, request persist, approval persist, readiness persist, source recheck, notice send, rule apply, client/media/schema mutation을 수행하지 않음 |
| UI-103 | V380 Step 11 Client-safe Action Notice Preview UI | 필요 | 필요 | 안정화, UI | `/client/dashboard`, `/client/events`, `/client/live`가 `media-server.client.v380-action-notice-preview.v1` 기반 maintenance/degraded/recovering/available action notice preview를 status/timeline-only로 표시하고 internal blocker, approval/readiness detail, source locator, credential, raw diagnostic, Ops-only action material을 노출하지 않음 |
| UI-104 | V380 Step 12 Outcome Observer and Reconciliation UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`의 Action Control Workspace가 `media-server.ops.v380-outcome-observer-reconciliation.v1` 기반 readiness, execution candidate, observed outcome diff를 source/EventRecord/client/rule 축으로 표시하고 action execution, EventRecord write, client notice send, rule apply, media/schema mutation을 수행하지 않음 |
| UI-105 | V380 Step 13 Action Receipt Bundle UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`의 Action Control Workspace가 `media-server.ops.v380-action-receipt-bundle.v1` 기반 redacted release-safe receipt bundle, handoff map, redaction review를 표시하고 artifact/file/handoff write, action execution, raw locator/credential/raw diagnostic 노출을 수행하지 않음 |
| UI-106 | V380 Step 14 Field Connector Evidence Package UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`의 Action Control Workspace가 `media-server.ops.v380-field-connector-evidence-package.v1` 기반 ONVIF/external WHEP-TURN/cloud provider connector evidence package와 credential/endpoint approval condition을 표시하고 field smoke, endpoint/credential probe, provider call, raw endpoint/locator/credential/provider/debug material 노출을 수행하지 않음 |
| UI-107 | V380 Step 15 Default-off Action Explanation UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`의 Action Control Workspace가 `media-server.ops.v380-default-off-action-explanation.v1` 기반 approval blocker, readiness reason, outcome hint를 default-off explanation으로 표시하고 VLM/provider/runtime call, raw prompt/provider response, credential/locator/debug material, action execution을 수행하지 않음 |
| UI-108 | V390 Step 11 ONVIF credential/provider status UI | 필요 | 필요 | 안정화, UI | `/ops/sources` ONVIF 도구 영역이 `media-server.ops.v390-onvif-credential-provider-status.v1` 기반 primary provider `none`, fallback `in-memory-fixture`, persistent store deferred, `referenceValueExposed=false`, `credentialMaterialExposed=false`를 표시하고 credential reference value나 secret material을 노출하지 않음 |
| UI-109 | V390 ONVIF paired save status UI | 필요 | 필요 | 안정화, UI | `/ops/sources`의 `saveChannelSourceViewPair`와 persist decision status가 importDraftNotSaved=true, oneShotPersist=false, sourceWriteRequired=true, manual paired route, server rollback model을 표시하고 ONVIF form save/toggle에서 기존 source/view 연속 PUT을 사용하지 않음 |
| UI-110 | V390 Step 13 VLM rule suggestion draft bridge UI | 필요 | 필요 | 안정화, UI | `/ops/rules` VLM Rule draft 영역이 `media-server.ops.v390-vlm-rule-suggestion-draft-bridge.v1` 기반 `ops-review-to-rule-draft-bridge`, `provenance=incident-review-provenance`, `manualSaveRequired=true`, `autoApply=false`, `ruleRegistryWrite=false`를 표시하고 자동 저장/자동 적용 완료처럼 표시하지 않음 |
| UI-111 | V390 VLM server-verified promotion UI | 필요 | 필요 | 안정화, UI | `verify-v390-vlm-promotion-trust-boundary`가 `/ops/vlm` Evaluation을 read-only `server verified` 상태로 표시하고 payload는 `candidateId`, `expectedCatalogRevision`, `expectedProvenanceDigest`만 제출하며 editable passed option과 client result/status 선언이 없음을 확인 |
| UI-112 | V390 Step 15 staging restore validation handoff UI | 필요 | 필요 | 안정화, UI | `/ops/sources` Backup Handoff 영역이 `media-server.ops.v390-staging-restore-validation-handoff.v1` 기반 staging restore checklist와 result artifact contract, `resultArtifactPersistedByRoute=false`, `productionRestorePerformed=false`, `automaticRecoveryPerformed=false`를 표시하고 restore/cutover 완료처럼 표시하지 않음 |
| UI-113 | V390 Step 16 action execution deferral decision UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard` Action Control Workspace 인근이 `media-server.ops.v390-action-execution-deferral-decision.v1` 기반 `defer-all-action-writes`, `approvalGatedExecutionEnabled=false`, `sourceRecheckExecuted=false`, `clientNoticeSent=false`, `ruleApplyPerformed=false`를 표시하고 action 실행 버튼이나 완료처럼 표시하지 않음 |
| UI-114 | V390 Step 17 field evidence bridge decision UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `media-server.ops.v390-field-evidence-bridge-decision.v1` 기반 `approval-only-minimal-field-evidence-bridge`, `fieldSmokeExecuted=false`, `endpointProbePerformed=false`, `credentialProbePerformed=false`, `fieldPassClaimed=false`, `releasePassClaimed=false`를 표시하고 field 실행 버튼이나 release PASS처럼 표시하지 않음 |
| UI-115 | V390 Re-ID server readiness evidence UI | 필요 | 필요 | 안정화, UI | `/ops/dashboard`의 `renderV390ReidAssistDecision`이 regular file, SHA format/read/match, trim provenance, OpenSSL·ONNX availability, safe reason code, preflight/session-load 분리와 no-op fallback을 표시하고 raw model material 또는 Re-ID 실행 완료처럼 표시하지 않음 |

## B. Auth, Account, Role, Scope

| ID | 기능 | UI 필요 | 테스트 필요 | 테스트 영역 | PASS 기준 |
| --- | --- | --- | --- | --- | --- |
| AUTH-001 | auth mode `auto` | 간접 | 필요 | 안정화 | users/admin 상태별 setup/login/role gate 결정 일치 |
| AUTH-002 | auth mode `off` 개발/검증 모드 | 비대상 | 필요 | 안정화 | dev principal만 허용되고 제품 기본값으로 문서화되지 않음 |
| AUTH-003 | auth mode `token` | 비대상 | 필요 | 안정화 | bearer principal과 scope guard가 계약대로 동작 |
| AUTH-004 | auth mode `session` | 간접 | 필요 | 안정화, UI | login cookie 기반 보호 route 접근/차단 확인 |
| AUTH-005 | users file 없음 또는 admin passwordHash 없음 시 setup 유도 | 필요 | 필요 | 안정화, UI | `/setup` redirect와 bootstrap 후 `/login` redirect 확인 |
| AUTH-006 | 기본 admin username `admin` | 필요 | 필요 | 안정화, UI | setup/login/user 화면에서 기본 admin 정책 일치 |
| AUTH-007 | passwordless admin login 금지 | 필요 | 필요 | 안정화, UI | 빈 password 또는 hash 없는 admin으로 login 불가 |
| AUTH-008 | password hash 저장 | 비대상 | 필요 | 안정화 | 평문/단순 hash 저장 없음 |
| AUTH-009 | password history 저장 | 비대상 | 필요 | 안정화 | reuse rejection에 필요한 history가 저장/검증됨 |
| AUTH-010 | token hash 저장 | 비대상 | 필요 | 안정화 | token 원문이 저장/API 응답에 노출되지 않음 |
| AUTH-011 | invite token hash 저장 | 비대상 | 필요 | 안정화 | invite token 원문 저장/API 노출 없음 |
| AUTH-012 | passwordHash API/UI 비노출 | 비대상 | 필요 | 안정화, UI | API 응답과 admin/user UI에 hash가 보이지 않음 |
| AUTH-013 | passwordHistory API/UI 비노출 | 비대상 | 필요 | 안정화, UI | API 응답과 admin/user UI에 history가 보이지 않음 |
| AUTH-014 | tokenHash API/UI 비노출 | 비대상 | 필요 | 안정화, UI | API 응답과 UI에 tokenHash가 보이지 않음 |
| AUTH-015 | invite tokenHash API/UI 비노출 | 비대상 | 필요 | 안정화, UI | invite list/detail에 hash가 보이지 않음 |
| AUTH-016 | session cookie 로그인 | 간접 | 필요 | 안정화, UI | cookie 세션으로 role landing과 logout이 동작 |
| AUTH-017 | 현재 사용자 whoami 조회 | 간접 | 필요 | 안정화 | username/role/scopes/view scope가 세션과 일치 |
| AUTH-018 | 사용자 생성 | 필요 | 필요 | 안정화, UI | `/ops/users`에서 create 성공과 validation 확인 |
| AUTH-019 | 사용자 수정 | 필요 | 필요 | 안정화, UI | role/scope/status 수정 후 목록/detail 반영 |
| AUTH-020 | 사용자 삭제 또는 비활성화 | 필요 | 필요 | 안정화, UI | disable/delete action 후 login/access 차단 |
| AUTH-021 | 사용자 활성화 | 필요 | 필요 | 안정화, UI | disabled user restore 후 의도된 접근 복구 |
| AUTH-022 | 사용자 비밀번호 초기화 | 필요 | 필요 | 안정화, UI | reset은 password history 우회가 아님을 확인하고, reset 성공 시 must-change/password flow와 session revoke 확인 |
| AUTH-023 | 마지막 admin 비활성화 방지 | 필요 | 필요 | 안정화, UI | 마지막 admin disable/role change가 거부 copy를 표시 |
| AUTH-024 | role: admin | 필요 | 필요 | 안정화, UI | ops/users/rules/sources 접근과 admin action 허용 |
| AUTH-025 | role: operator | 필요 | 필요 | 안정화, UI | ops 운영 범위 접근과 admin-only action 차단 |
| AUTH-026 | role: viewer | 필요 | 필요 | 안정화, UI | client만 접근, ops/lab 차단 |
| AUTH-027 | role: integrator | 필요 | 필요 | 안정화, UI | API/scope 중심 접근과 제품 UI 경계 확인 |
| AUTH-028 | scope: ops 읽기 | 간접 | 필요 | 안정화, UI | read-only route/API 허용, write action 차단 |
| AUTH-029 | scope: source/rule 쓰기 | 간접 | 필요 | 안정화, UI | `source:write`는 source/view mutation, `rule:write`는 Rule/Profile mutation만 허용하고 다른 write action은 차단 |
| AUTH-030 | scope: client/view 접근 | 간접 | 필요 | 안정화, UI | assigned view만 client 화면에 표시 |
| AUTH-031 | scope: lab 읽기 | 비대상 | 필요 | 안정화 | lab API read guard가 scope와 일치 |
| AUTH-032 | Lab API operator 또는 `lab:read` guard | 비대상 | 필요 | 안정화 | 별도 `lab:write` scope를 만들지 않고 `require_lab_principal`이 operator role 또는 `lab:read` scope만 허용 |
| AUTH-033 | 초대 생성 | 필요 | 필요 | 안정화, UI | invite 생성 UI/API 성공, 원문 token 기록 금지 |
| AUTH-034 | 초대 수락 | 필요 | 필요 | 안정화, UI | invite setup 후 login/client 접근 확인 |
| AUTH-035 | 초대 만료/무효 처리 | 간접 | 필요 | 안정화, UI | expired/consumed token이 거부됨 |
| AUTH-036 | client 접근 요청 생성 | 필요 | 필요 | 안정화, UI | public request 제출 후 pending 상태 확인 |
| AUTH-037 | client 접근 요청 승인 | 필요 | 필요 | 안정화, UI | approve 후 invite/view scope 생성 확인 |
| AUTH-038 | client 접근 요청 거절 | 필요 | 필요 | 안정화, UI | reject 후 invite/session/view scope 미생성 확인 |
| AUTH-039 | 승인 전 client self-signup scope 미부여 | 간접 | 필요 | 안정화, UI | pending 상태에서 user/session/view 접근 없음 |
| AUTH-040 | route guard | 간접 | 필요 | 안정화, UI | role별 보호 route 접근/차단이 브라우저와 API에서 일치 |
| AUTH-041 | API 권한 guard | 비대상 | 필요 | 안정화 | unauthorized/forbidden status와 payload redaction 확인 |
| AUTH-042 | CORS / origin guard | 비대상 | 필요 | 안정화 | 허용되지 않은 origin이 차단됨 |

## C. Channel, Source, Published View

| ID | 기능 | UI 필요 | 테스트 필요 | 테스트 영역 | PASS 기준 |
| --- | --- | --- | --- | --- | --- |
| SRC-001 | file source 등록 | 필요 | 필요 | 안정화, UI | `/ops/sources` file source form의 `kind=file` 저장 후 `/ops/api/sources` 목록과 PublishedView 선택에서 사용 가능 |
| SRC-002 | RTSP pull source 등록 | 필요 | 필요 | 안정화, UI, 30분 | RTSP URL 저장, health/session 지속성 확인 |
| SRC-003 | HTTP/HLS URI source 등록 | 필요 | 필요 | 안정화, UI, 30분 | URI 저장, 재생/health 상태 확인 |
| SRC-004 | external WHEP playback URL source 등록 | 필요 | 필요 | 안정화, UI, 30분 | WHEP URL 저장, client wrapper session 생성/삭제, WHEP source sample ready 확인 |
| SRC-005 | internal WHIP published source 등록 | 필요 | 필요 | 안정화, UI, 30분 | WHIP publish sourceId가 view/source registry에 반영 |
| SRC-006 | source 목록 조회 | 필요 | 필요 | 안정화, UI | 목록 row/count/status가 API와 일치 |
| SRC-007 | source 상세 조회 | 필요 | 필요 | 안정화, UI | detail panel/route가 source fields를 표시 |
| SRC-008 | source 생성 | 필요 | 필요 | 안정화, UI | create validation, 빈 채널 이름 거부, 성공 row 반영 |
| SRC-009 | source 수정 | 필요 | 필요 | 안정화, UI | `/ops/sources` edit save가 `PUT /ops/api/sources/{sourceId}`로 반영되고 source API와 table row가 같은 displayName/zone을 표시 |
| SRC-010 | source 비활성화 (`DELETE`) | 필요 | 필요 | 안정화, UI | `DELETE /ops/api/sources/{sourceId}`가 record를 제거하지 않고 `enabled=false`로 soft-disable하며 연결된 view/session 접근은 비활성 source guard로 차단 |
| SRC-011 | source 활성/비활성 상태 | 필요 | 필요 | 안정화, UI | disabled source가 view/session/rule에서 차단됨 |
| SRC-012 | source health 조회 | 필요 | 필요 | 안정화, UI, 30분 | health status가 dashboard/list와 V240-S04 client-safe source health summary에 반영 |
| SRC-013 | source health bulk 조회 | 간접 | 필요 | 안정화 | bulk response schema와 status 집계 확인 |
| SRC-014 | ONVIF import draft | 필요 | 필요 | 안정화, UI | no-device 경계와 실기기 endpoint 조건을 안정화/UI 기록 안에서 분리하고 V230-S04 `verify-v230-conditional-field-evidence`에서 approved environment only, redacted field report, not-run is not PASS 경계를 확인 |
| SRC-015 | channel bulk API | 비대상 | 필요 | 안정화 | 제품 `/ops/sources`에는 channel bulk UI가 없어야 정상이며, `/ops/api/channels/bulk` payload/schema/status/partial failure/rollback/retry 계약이 `verify-ops-channel-bulk`에서 통과 |
| SRC-016 | PublishedView 목록 조회 | 필요 | 필요 | 안정화, UI | view 목록/count/scope 표시 확인 |
| SRC-017 | PublishedView 생성 | 필요 | 필요 | 안정화, UI | create 후 client/viewer scope에서 선택 가능 |
| SRC-018 | PublishedView 수정 | 필요 | 필요 | 안정화, UI | source/rule/scope 변경 후 반영 |
| SRC-019 | PublishedView 비활성화 (`DELETE`) | 필요 | 필요 | 안정화, UI | `DELETE /ops/api/views/{viewId}`가 record를 제거하지 않고 `enabled=false`로 soft-disable한 뒤 client view와 신규 session 접근을 차단 |
| SRC-020 | PublishedView 활성/비활성 | 필요 | 필요 | 안정화, UI | inactive view가 client/rule/session에서 차단 |
| SRC-021 | View별 source 연결 | 필요 | 필요 | 안정화, UI | view-source mapping이 client live에 반영 |
| SRC-022 | View별 allowed rule list | 필요 | 필요 | 안정화, UI | PublishedView `allowedRuleIds`가 client list/detail API에 유지되고 허용 rule만 client session/metadata에 반영 |
| SRC-023 | View별 viewer 접근 범위 | 필요 | 필요 | 안정화, UI | viewer별 assigned view만 노출 |
| SRC-024 | View별 WebRTC client wrapper | 간접 | 필요 | 안정화, UI, 30분 | wrapper session 생성/종료와 media path 확인 |
| SRC-025 | View별 dashboard | 필요 | 필요 | 안정화, UI | view-scoped dashboard가 assigned data만 표시 |
| SRC-026 | View별 events | 필요 | 필요 | 안정화, UI | view-scoped events가 assigned data만 표시 |
| SRC-027 | View별 metadata | 간접 | 필요 | 안정화 | metadata endpoint/schema가 view scope와 일치 |
| SRC-028 | Client preview as admin 표시 | 필요 | 필요 | UI | admin client 화면에 preview 상태가 명확히 표시 |
| SRC-029 | viewer에게 source URL 비노출 | 필요 | 필요 | 안정화, UI | client 화면/API에 source URL이 보이지 않음 |
| SRC-030 | viewer에게 developer URL 비노출 | 필요 | 필요 | 안정화, UI | client 화면에 Developer URL이 보이지 않음 |
| SRC-031 | ONVIF credential binding/store gate | 간접 | 필요 | 안정화, UI | `/ops/api/onvif/import-draft`가 `credentialGate` summary만 반환하고 `source:write` guard, URL credential reject, SourceRegistry/PublishedView secret field 비저장을 유지함 |
| SRC-032 | Evidence intake source health readiness | 간접 | 필요 | 안정화, UI | v2.8.0 evidence intake가 source health recheck 준비 상태를 표시하되 source registry write, credential 원문 저장, external endpoint 성공 보장, Event POST/WebRTC/SSE/WS/media path 변경을 만들지 않음 |
| SRC-033 | V330 Step 2 Source Registry Snapshot and Identity | 비대상 | 필요 | 안정화 | 비대상: 제품 UI 없어야 정상. `/ops/api/source-registry/snapshot`이 sourceId, source kind, PublishedView 연결, canonical source key, owner/site/group context를 Ops-only read model로 반환하고 source registry/PublishedView write와 viewer/client 노출을 만들지 않음 |
| SRC-034 | V330 Step 3 Source Onboarding Quality Summary | 필요 | 필요 | 안정화, UI | `/ops/api/source-registry/onboarding-quality`과 `/ops/sources`가 채널 저장 전 validation, 중복/충돌/누락/ready 상태, ONVIF/WHEP/RTSP 입력 품질 요약을 표시하고 raw locator/credential/client exposure/source registry write를 만들지 않음 |
| SRC-035 | V330 Step 4 Reliability Timeline and Health History | 필요 | 필요 | 안정화, UI | `/ops/api/source-registry/reliability-timeline`과 `/ops/sources`가 live/stale/offline/reconnect/source warning 변화 이력과 Ops audit 연결을 표시하고 raw locator/credential/client exposure/source registry write를 만들지 않음 |
| SRC-036 | V330 Step 5 Incident-to-Source Correlation source context | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews`의 incidentSourceCorrelation이 기존 sourceReliability와 source-health-state-change audit handoff만 읽어 source 원인/context를 연결하고 raw locator/credential/client exposure/source registry write를 만들지 않음 |
| SRC-037 | V330 Step 6 Operator Recheck and Recovery source context | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews`의 operatorRecheckRecoveryQueue가 기존 sourceReliability와 incidentSourceCorrelation만 읽어 failed-only source recheck와 retry candidate를 요약하고 raw locator/credential/client exposure/source registry write를 만들지 않음 |
| SRC-038 | V330 Step 7 client-safe source status context | 필요 | 필요 | 안정화, UI | `/client/api/views/{id}/events`와 client dashboard payload가 PublishedView-scoped source/tap 상태만 읽어 source status와 connection health를 요약하고 source URL/raw locator/credential/client scope 외 노출/source registry write를 만들지 않음 |
| SRC-039 | V330 Step 9 source reliability search metrics view model | 필요 | 필요 | 안정화, UI | `/ops/api/source-registry/reliability-search-metrics`가 기존 source health snapshot과 source-health-state-change audit history만 읽어 source health filters, saved reliability view presets, reconnect/stale/offline metric summary를 요약하고 source registry write/PublishedView write/saved view write/raw locator/credential/client exposure를 만들지 않음 |
| SRC-040 | V330 Step 10 backup recovery source handoff view model | 필요 | 필요 | 안정화, UI | `/ops/api/source-registry/backup-recovery-handoff`가 기존 SourceRegistry/PublishedView snapshot과 source health snapshot만 읽어 recovery validation plan 입력을 요약하고 source registry write/PublishedView write/backup artifact persistence/raw locator/credential/client exposure를 만들지 않음 |
| SRC-041 | V340 Step 3 recovery candidate package read model | 비대상 | 필요 | 안정화 | `verify-v340-recovery-candidate-package`가 SourceRegistry snapshot, PublishedView, source health를 redacted recovery candidate package로 조합하고 source registry write/PublishedView write/source locator 노출이 없음을 확인 |
| SRC-042 | V340 Step 5 source health replay drift diff read model | 비대상 | 필요 | 안정화 | `verify-v340-source-health-replay-drift-diff`가 handoff source health와 fresh source health를 비교해 stale/offline/reconnect/warning drift를 요약하고 source registry write/PublishedView write/source locator 노출이 없음을 확인 |
| SRC-043 | V340 Step 10 ONVIF real-device condition gate | 비대상 | 필요 | 안정화 | `verify-v340-field-bridge-condition-gates`가 ONVIF 실기기 endpoint/credential/operator approval 조건을 field-smoke-needed/not-run으로 분리하고 source-only PASS, fixture PASS, source health PASS를 ONVIF 실기기 PASS로 대체하지 않음을 확인 |
| SRC-044 | V350 Step 2 live operations source graph projection | 비대상 | 필요 | 안정화 | `verify-v350-live-operations-graph-contract`가 SourceRegistry snapshot, PublishedView, source health, continuity drill package를 `/ops/api/live-operations/graph` read model에 연결하되 source registry/PublishedView write와 raw locator/credential 노출을 만들지 않음 |
| SRC-045 | V350 Step 3 source recheck/recovery command candidates | 비대상 | 필요 | 안정화 | `verify-v350-operations-command-plan-contract`가 source recheck/recovery/maintenance 후보를 draft-only command plan으로 표시하고 source recheck 실행, recovery 실행, source registry/PublishedView write를 수행하지 않음을 확인 |
| SRC-046 | V350 Step 5 source/view staged change candidate | 비대상 | 필요 | 안정화 | `verify-v350-staged-change-plan-impact-preview`가 source/view 변경 후보를 staging plan과 impact preview로만 산출하고 source registry/PublishedView write, apply execution, raw locator/credential 노출을 수행하지 않음을 확인 |
| SRC-047 | V350 Step 11 ONVIF field evidence intake | 비대상 | 필요 | 안정화 | `verify-v350-field-evidence-intake`가 ONVIF 실기기 field evidence를 redacted intake/not-run 상태로만 수집하고 endpoint probe, credential probe, source registry write, raw locator/credential 노출을 수행하지 않음을 확인 |
| SRC-048 | V350 Step 12 source relation explanation context | 비대상 | 필요 | 안정화 | `verify-v350-vlm-assisted-ops-explanation`이 source health와 command plan context를 default-off VLM 보조 설명 입력으로만 요약하고 source registry/PublishedView write, raw locator/credential 노출, VLM/provider call을 수행하지 않음을 확인 |
| SRC-049 | V360 Step 2 SourceRegistry/PublishedView simulation input | 비대상 | 필요 | 안정화 | `verify-v360-simulation-input-contract`가 SourceRegistry, PublishedView, source health, command plan, staged plan을 read-only simulation input pack으로 묶고 source registry/PublishedView write, raw locator/credential 노출, media/schema 변경을 수행하지 않음을 확인 |
| SRC-050 | V360 Step 4 command plan dry-run source candidates | 비대상 | 필요 | 안정화 | `verify-v360-command-plan-dry-run-simulator`가 source recheck/recovery/maintenance 후보를 dry-run 결과로 계산하되 source recheck 실행, recovery 실행, source registry/PublishedView write를 수행하지 않음을 확인 |
| SRC-051 | V360 Step 5 source health impact diff | 비대상 | 필요 | 안정화 | `verify-v360-source-rule-impact-diff`가 source/view 변경 후보 전후의 source health diff를 read-only로 표시하고 source/view apply, source registry/PublishedView write, raw locator/credential 노출을 수행하지 않음을 확인 |
| SRC-052 | V360 Step 12 ONVIF simulation field evidence adapter | 비대상 | 필요 | 안정화 | `verify-v360-field-evidence-simulation-adapter`가 ONVIF 실기기 조건을 conditional/not-run simulation evidence로만 연결하고 endpoint probe, credential probe, source registry write, raw locator/credential 노출을 수행하지 않음을 확인 |
| SRC-053 | V360 Step 13 source simulation explanation context | 비대상 | 필요 | 안정화 | `verify-v360-vlm-assisted-simulation-explanation`이 source health와 simulation impact diff를 default-off VLM 보조 설명 입력으로만 요약하고 source registry/PublishedView write, raw locator/credential 노출, VLM/provider call을 수행하지 않음을 확인 |
| SRC-054 | V370 Step 2 site/source group contract | 비대상 | 필요 | 안정화 | `verify-v370-site-source-group-contract`가 site, sourceGroup, zone, viewGroup read model과 no-auto-write boundary를 확인하되 SourceRegistry/PublishedView write, viewer/client 노출, raw locator/credential 노출을 수행하지 않음 |
| SRC-055 | V370 Step 3 site-aware source registry projection | 비대상 | 필요 | 안정화 | `verify-v370-site-aware-source-registry-projection`가 SourceRegistry/PublishedView snapshot을 site/source group Ops-only projection으로 묶고 source/view write, viewer/client 노출, raw locator/credential 노출을 수행하지 않음을 확인 |
| SRC-056 | V370 Step 4 site health rollup source grouping | 비대상 | 필요 | 안정화 | `verify-v370-site-health-rollup`이 source health를 site/source group 단위로 offline/degraded/recovering/field-needed 상태로 집계하되 source health persistence, recovery execution, field smoke 실행을 수행하지 않음을 확인 |
| SRC-057 | V370 Step 5 site impact graph source linkage | 비대상 | 필요 | 안정화 | `verify-v370-site-impact-graph`가 SourceRegistry/PublishedView source refs를 site/source group graph node/edge로 연결하되 source/view write, raw locator/credential/debug material 노출, viewer/client payload 변경을 수행하지 않음을 확인 |
| SRC-058 | V370 Step 6 site simulation input source projection | 비대상 | 필요 | 안정화 | `verify-v370-site-simulation-input-pack`이 SourceRegistry/PublishedView source refs를 site/source group simulation input pack으로만 묶고 source/view write, raw locator/credential material 노출, simulation run을 수행하지 않음을 확인 |
| SRC-059 | V370 Step 7 cross-site readiness source scope | 비대상 | 필요 | 안정화 | `verify-v370-cross-site-safe-apply-readiness`가 source 변경 후보를 site/source group safe-apply readiness로만 매핑하고 source registry/PublishedView write, source change apply, raw locator/credential material 노출을 수행하지 않음을 확인 |
| SRC-060 | V370 Step 14 site/runbook field evidence source refs | 비대상 | 필요 | 안정화 | `verify-v370-field-evidence-attachment`가 SourceRegistry/PublishedView site/source group projection과 runbook ledger refs에 ONVIF 조건부/not-run evidence를 연결하되 source registry/PublishedView write, endpoint probe, credential probe, raw locator/credential 노출을 수행하지 않음을 확인 |
| SRC-061 | V370 Step 15 source recheck pilot candidate | 비대상 | 필요 | 안정화 | `verify-v370-limited-safe-execution-pilot`이 source recheck를 lowest-risk approval-gated pilot candidate로만 분리하고 source recheck 실행, source registry/PublishedView write, raw locator/credential 노출을 수행하지 않음을 확인 |
| SRC-062 | V370 Step 16 source outcome reconciliation | 비대상 | 필요 | 안정화 | `verify-v370-outcome-reconciliation`이 pre-simulation SourceRegistry/site impact ref와 post-execution not-run ref를 source impact diff로 비교하되 source recheck 실행, source registry/PublishedView write, raw locator/credential 노출을 수행하지 않음을 확인 |
| SRC-063 | V380 Step 14 ONVIF field connector evidence refs | 비대상 | 필요 | 안정화 | `verify-v380-field-connector-evidence-package`가 v3.7 field attachment와 v3.8 readiness/receipt refs에 ONVIF connector evidence를 credential/endpoint approval 조건으로만 연결하고 ONVIF 실기기 contact, endpoint probe, credential probe, source registry/PublishedView write, raw locator/credential 노출을 수행하지 않음을 확인 |
| SRC-064 | V380 Step 15 source readiness explanation context | 비대상 | 필요 | 안정화 | `verify-v380-default-off-action-explanation`이 source/readiness/field connector refs를 default-off explanation context로만 요약하고 source recheck 실행, source registry/PublishedView write, raw locator/credential 노출, VLM/provider call을 수행하지 않음을 확인 |
| SRC-065 | V390 Step 11 ONVIF provider readiness status summary | 간접 | 필요 | 안정화, UI | `verify-v390-onvif-credential-provider-status`가 `/ops/api/onvif/credential-provider-status`를 SourceRegistry/PublishedView write와 분리된 status summary로 검증하고, provider decision이 `none`/`in-memory-fixture`/persistent store deferred로 표시되며 raw locator, credential reference value, secret material을 source/view/client payload에 포함하지 않음을 확인 |
| SRC-066 | V390 ONVIF paired source/view save | 간접 | 필요 | 안정화, UI | `UpsertOnvifSourceView`가 source/view를 모두 선검증하고 한 registry lock에서 durable prepared/committed marker와 byte-exact rollback snapshot을 만든 뒤 두 파일을 저장하며, restart recovery가 prepared crash는 이전 pair로 복구하고 committed crash는 새 pair를 유지한 뒤 success에서만 두 memory vector를 함께 반영함을 확인 |
| SRC-067 | V390 Step 15 staging restore validation source/view refs | 간접 | 필요 | 안정화, UI | `verify-v390-backup-recovery-handoff-validation`이 SourceRegistry snapshot, PublishedView registry, source health snapshot, viewer scope validation을 staging restore checklist/result artifact contract로 연결하되 source registry/PublishedView write, production restore cutover, raw locator/credential 노출을 수행하지 않음을 확인 |
| SRC-068 | V390 Step 17 field evidence source approval boundary | 간접 | 필요 | 안정화, UI | `verify-v390-conditional-field-ai-decisions`가 ONVIF/source field evidence를 approval-only minimal evidence bridge로만 표시하고 SourceRegistry/PublishedView write, endpoint probe, credential probe, raw locator/credential 노출, field success PASS 승격을 수행하지 않음을 확인 |

## D. Rule, Profile, Scenario, Tracker

| ID | 기능 | UI 필요 | 테스트 필요 | 테스트 영역 | PASS 기준 |
| --- | --- | --- | --- | --- | --- |
| RULE-001 | `/ops/rules` VA rule/channel analysis setting 목록 | 필요 | 필요 | 안정화, UI | list count/status/source/type/profile이 표시됨 |
| RULE-002 | `/ops/rules` event template 목록 | 필요 | 필요 | 안정화, UI | template 목록과 type/scenario summary 표시 |
| RULE-003 | `/ops/rules` analysis profile 목록 | 필요 | 필요 | 안정화, UI | profile 목록과 detector/FPS/tracking summary 표시 |
| RULE-004 | channel analysis setting 생성 | 필요 | 필요 | 안정화, UI | source/template/profile/geometry 선택 후 저장 성공 |
| RULE-005 | channel analysis setting 수정 | 필요 | 필요 | 안정화, UI | 변경 값 저장 후 list/detail 반영 |
| RULE-006 | channel analysis setting 삭제 | 필요 | 필요 | 안정화, UI | 삭제 후 allowed rule/session에서 제거 |
| RULE-007 | channel analysis setting 상세 보기 | 필요 | 필요 | 안정화, UI | detail에 source/template/profile/geometry/status 표시 |
| RULE-008 | channel analysis setting apply/active 상태 | 필요 | 필요 | 안정화, UI | active/inactive 전환과 적용 상태 반영 |
| RULE-009 | channel analysis setting source 선택 | 필요 | 필요 | 안정화, UI | source select와 validation 동작 |
| RULE-010 | channel analysis setting event template 연결 | 필요 | 필요 | 안정화, UI | template 선택과 저장 payload 반영 |
| RULE-011 | channel analysis setting analysis profile 연결 | 필요 | 필요 | 안정화, UI | profile 선택과 저장 payload 반영 |
| RULE-012 | channel analysis setting region geometry 설정 | 필요 | 필요 | 안정화, UI | polygon/region 값 입력/초기화/저장 |
| RULE-013 | channel analysis setting line geometry 설정 | 필요 | 필요 | 안정화, UI | line points/direction 입력/저장 |
| RULE-014 | channel analysis setting output URL 표시 | 필요 | 필요 | UI | output URL/copy 표시가 role 정책과 일치 |
| RULE-015 | channel analysis setting status 표시 | 필요 | 필요 | 안정화, UI | status badge/copy가 runtime/API와 일치 |
| RULE-016 | vaRule numeric id 자동 생성 | 필요 | 필요 | 안정화, UI | 사용자가 직접 id 입력하지 않고 다음 번호가 부여 |
| RULE-017 | vaRule id 직접 입력 방지 | 필요 | 필요 | 안정화, UI | id field가 노출/수정되지 않음 |
| RULE-018 | event template 생성 | 필요 | 필요 | 안정화, UI | basic/scenario template 생성 성공 |
| RULE-019 | event template 수정 | 필요 | 필요 | 안정화, UI | type/condition 변경 저장 후 반영 |
| RULE-020 | event template 삭제 | 필요 | 필요 | 안정화, UI | 삭제 후 참조 rule validation 확인 |
| RULE-021 | event template 상세 보기 | 필요 | 필요 | 안정화, UI | condition/geometry/cooldown summary 표시 |
| RULE-022 | analysis profile 생성 | 필요 | 필요 | 안정화, UI | detector/FPS/queue/input/tracker 설정 저장 |
| RULE-023 | analysis profile 수정 | 필요 | 필요 | 안정화, UI | profile field 변경 후 반영 |
| RULE-024 | analysis profile 삭제 | 필요 | 필요 | 안정화, UI | 삭제 후 참조 rule validation 확인 |
| RULE-025 | analysis profile 상세 보기 | 필요 | 필요 | 안정화, UI | detector/FPS/queue/tracker/Re-ID 표시 |
| RULE-026 | detector: YOLO/ONNX | 필요 | 필요 | 안정화, UI | detector 선택과 payload 저장 |
| RULE-027 | detector: dummy | 필요 | 필요 | 안정화, UI | dummy detector 선택과 payload 저장 |
| RULE-028 | profile FPS 설정 | 필요 | 필요 | 안정화, UI | numeric input validation과 저장 |
| RULE-029 | profile queue 설정 | 필요 | 필요 | 안정화, UI | queue input validation과 저장 |
| RULE-030 | profile confidence 설정 | 필요 | 필요 | 안정화, UI | confidence range validation과 저장 |
| RULE-031 | profile NMS 설정 | 필요 | 필요 | 안정화, UI | NMS range validation과 저장 |
| RULE-032 | profile input size 설정 | 필요 | 필요 | 안정화, UI | width/height validation과 저장 |
| RULE-033 | profile tracking category 표시 | 필요 | 필요 | UI | tracking category summary가 선택 값과 일치 |
| RULE-034 | tracker `none` | 필요 | 필요 | 안정화, UI | tracker none 저장과 Re-ID off 정책 확인 |
| RULE-035 | tracker `lite` | 필요 | 필요 | 안정화, UI, 30분 | lite 저장과 runtime 안정성 확인 |
| RULE-036 | tracker `kalman-lite` | 필요 | 필요 | 안정화, UI, 30분 | kalman-lite 저장과 runtime 안정성 확인 |
| RULE-037 | tracker `bytetrack` | 필요 | 필요 | 안정화, UI, 30분 | bytetrack 저장과 runtime 안정성 확인 |
| RULE-038 | Re-ID `off` | 필요 | 필요 | 안정화, UI | Re-ID off 저장과 metadata policy 확인 |
| RULE-039 | Re-ID `assist` | 필요 | 필요 | 안정화, UI, 30분 | assist 저장과 tracker 조합 정책 확인 |
| RULE-040 | `tracker=none`이면 Re-ID off 강제 또는 거부 | 필요 | 필요 | 안정화, UI | invalid 조합이 저장되지 않거나 off로 정규화 |
| RULE-041 | basic event: presence | 필요 | 필요 | 안정화, UI | template 생성과 최종 EventRecord `presence` 발생 이력 확인 |
| RULE-042 | basic event: enter | 필요 | 필요 | 안정화, UI | template 생성과 최종 EventRecord `enter` 발생 이력 확인 |
| RULE-043 | basic event: exit | 필요 | 필요 | 안정화, UI | template 생성과 최종 EventRecord `exit` 발생 이력 확인 |
| RULE-044 | basic event: line-crossing | 필요 | 필요 | 안정화, UI | line geometry/direction 저장과 최종 EventRecord `line-crossing` 발생 이력 확인 |
| RULE-045 | line direction: any | 필요 | 필요 | 안정화, UI | any direction 저장과 적용 확인 |
| RULE-046 | line direction: forward | 필요 | 필요 | 안정화, UI | forward 저장과 적용 확인 |
| RULE-047 | line direction: reverse | 필요 | 필요 | 안정화, UI | reverse 저장과 적용 확인 |
| RULE-048 | scenario: intrusion-dwell | 필요 | 필요 | 안정화, UI | scenario UI 저장과 최종 EventRecord `intrusion-dwell` 발생 이력 확인 |
| RULE-049 | scenario: re-entry | 필요 | 필요 | 안정화, UI | scenario UI 저장과 최종 EventRecord `re-entry` 발생 이력 확인 |
| RULE-050 | scenario: wrong-direction | 필요 | 필요 | 안정화, UI | scenario UI 저장과 최종 EventRecord `wrong-direction` 발생 이력 확인 |
| RULE-051 | scenario: intrusion-after-line-crossing | 필요 | 필요 | 안정화, UI | scenario UI 저장과 최종 EventRecord `intrusion-after-line-crossing` 발생 이력 확인 |
| RULE-052 | scenario: loitering | 필요 | 필요 | 안정화, UI | scenario UI 저장과 최종 EventRecord `loitering` 발생 이력 확인 |
| RULE-053 | scenario: zone-occupancy | 필요 | 필요 | 안정화, UI | scenario UI 저장과 최종 EventRecord `zone-occupancy` 발생 이력 확인 |
| RULE-054 | scenario preset: default | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-055 | scenario preset: road | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-056 | scenario preset: retail | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-057 | scenario preset: park | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-058 | scenario preset: indoor | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-059 | scenario preset: lobby | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-060 | scenario preset: platform | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-061 | scenario preset: entrance | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-062 | scenario preset: doorway | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-063 | scenario preset: parking | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-064 | scenario preset: elevator | 필요 | 필요 | 안정화, UI | preset 선택 후 condition 값 반영 |
| RULE-065 | scenario preset: custom | 필요 | 필요 | 안정화, UI | custom value 입력과 저장 확인 |
| RULE-066 | intrusion-dwell zone 설정 | 필요 | 필요 | 안정화, UI | zone geometry 저장과 payload 반영 |
| RULE-067 | intrusion-dwell candidate time 설정 | 필요 | 필요 | 안정화, UI | candidateTime validation과 저장 |
| RULE-068 | intrusion-dwell dwell time 설정 | 필요 | 필요 | 안정화, UI | dwellTime validation과 저장 |
| RULE-069 | intrusion-dwell cooldown 설정 | 필요 | 필요 | 안정화, UI | cooldown validation과 저장 |
| RULE-070 | re-entry polygon zone 설정 | 필요 | 필요 | 안정화, UI | polygon zone 저장 |
| RULE-071 | re-entry window 설정 | 필요 | 필요 | 안정화, UI | reEntryWindow validation과 저장 |
| RULE-072 | re-entry cooldown 설정 | 필요 | 필요 | 안정화, UI | cooldown validation과 저장 |
| RULE-073 | wrong-direction line geometry 설정 | 필요 | 필요 | 안정화, UI | line geometry 저장 |
| RULE-074 | wrong-direction allowed direction 설정 | 필요 | 필요 | 안정화, UI | allowed direction에서 `any` 제외 정책 확인 |
| RULE-075 | wrong-direction cooldown 설정 | 필요 | 필요 | 안정화, UI | cooldown validation과 저장 |
| RULE-076 | intrusion-after-line-crossing trigger line 설정 | 필요 | 필요 | 안정화, UI | trigger line 저장 |
| RULE-077 | intrusion-after-line-crossing crossing direction 설정 | 필요 | 필요 | 안정화, UI | any/forward/reverse 저장 |
| RULE-078 | intrusion-after-line-crossing target zone 설정 | 필요 | 필요 | 안정화, UI | target zone 저장 |
| RULE-079 | intrusion-after-line-crossing max delay 설정 | 필요 | 필요 | 안정화, UI | maxDelayAfterCrossingMs validation과 저장 |
| RULE-080 | intrusion-after-line-crossing dwell 설정 | 필요 | 필요 | 안정화, UI | dwell validation과 저장 |
| RULE-081 | intrusion-after-line-crossing cooldown 설정 | 필요 | 필요 | 안정화, UI | cooldown validation과 저장 |
| RULE-082 | loitering target zone 설정 | 필요 | 필요 | 안정화, UI | target zone 저장 |
| RULE-083 | loitering min dwell 설정 | 필요 | 필요 | 안정화, UI | min dwell validation과 저장 |
| RULE-084 | loitering movement radius 설정 | 필요 | 필요 | 안정화, UI | radius validation과 저장 |
| RULE-085 | loitering trajectory points 설정 | 필요 | 필요 | 안정화, UI | min points validation과 저장 |
| RULE-086 | loitering cooldown 설정 | 필요 | 필요 | 안정화, UI | cooldown validation과 저장 |
| RULE-087 | loitering ground-plane 옵션 | 필요 | 필요 | 안정화, UI | `/ops/rules` loitering form의 ground-plane toggle이 표시되고 `scenario.useGroundPlaneMovementRadius` 저장/재조회에 반영 |
| RULE-088 | zone-occupancy target zone 설정 | 필요 | 필요 | 안정화, UI | target zone 저장 |
| RULE-089 | zone-occupancy threshold 설정 | 필요 | 필요 | 안정화, UI | threshold validation과 저장 |
| RULE-090 | zone-occupancy min dwell 설정 | 필요 | 필요 | 안정화, UI | min dwell validation과 저장 |
| RULE-091 | zone-occupancy cooldown 설정 | 필요 | 필요 | 안정화, UI | cooldown validation과 저장 |
| RULE-092 | duplicate id 검증 | 필요 | 필요 | 안정화, UI | `/ops/rules` validation panel이 VA rule/event template/profile 중복 ID를 표시하고, 서버 create API가 기존 event template/VA rule ID 재생성을 거부 |
| RULE-093 | missing template/profile 검증 | 필요 | 필요 | 안정화, UI | `/ops/rules` 저장 전 missing profile과 missing template을 각각 차단하고, 서버가 `analysis.profileId`/`templateStart.ruleId` missing reference 저장을 거부 |
| RULE-094 | inactive template/profile 검증 | 필요 | 필요 | 안정화, UI | `/ops/rules` 저장 전 inactive profile과 inactive template을 각각 차단하고, 서버가 inactive `analysis.profileId`/`templateStart.ruleId` 저장을 거부 |
| RULE-095 | source mismatch 검증 | 필요 | 필요 | 안정화, UI | `/ops/rules` validation matrix가 source mismatch를 표시하고, mismatched PublishedView `va-rule` session apply가 `vaRule source must match PublishedView source`로 거부 |
| RULE-096 | inactive channel/View 검증 | 필요 | 필요 | 안정화, UI | `/ops/rules` validation matrix가 inactive channel/view를 표시하고, inactive PublishedView와 inactive source의 `va-rule` session apply가 각각 404로 거부 |
| RULE-097 | client view 권한 없음 검증 | 필요 | 필요 | 안정화, UI | viewer가 권한 없는 rule/view를 보지 못함 |
| RULE-098 | va-rule not allowed 검증 | 필요 | 필요 | 안정화, UI | source는 일치하지만 PublishedView `allowedRuleIds` 밖인 VA rule이 `/ops/rules`에서 표시되고 client `va-rule` session이 `allowed vaRule is required for va-rule mode`로 거부 |
| RULE-099 | existing connection allowed rule 검증 | 간접 | 필요 | 안정화, 30분 | 연결 생성 후 PublishedView `allowedRuleIds`에서 해당 rule을 제거해도 기존 client session ICE/DELETE는 200으로 유지되고, 같은 rule의 신규 `va-rule` session은 `allowed vaRule is required for va-rule mode`로 거부 |
| RULE-100 | same channel/priority conflict 검증 | 필요 | 필요 | 안정화, UI | `/ops/rules` validation matrix가 `priority-conflict`를 표시하고, 같은 source+priority의 두 번째 VA rule 저장 API가 `vaRule priority conflicts with existing rule on same source`로 거부 |
| RULE-101 | class mismatch 검증 | 필요 | 필요 | 안정화, UI | `/ops/rules` 저장 전 검증이 profile/template class mismatch를 쓰기 없이 차단하고, 서버가 `analysis.classes`/profile classes가 template classes를 포함하지 않는 VA rule 저장을 각각 거부 |
| RULE-102 | Rule/Scenario 저장 전 review loop | 필요 | 필요 | 안정화, UI | `/ops/rules` 상세 편집기가 저장 전 예상 event type, conflict, missing reference, scenario preset 영향, `/ops/events` EventRecord coverage link를 표시하고, `verify-rule-ui` 인앱 evidence `v240-s05-rule-scenario-review-loop`와 `verify-ops-rule-validation-matrix`가 확인 |
| RULE-103 | re-entry cross-zone A→B 후보 | 필요 | 필요 | 안정화, UI | 저장 scenario payload의 `reEntryMode=configured-zones`와 `reEntryZoneIds`가 runtime ReEntryScenario source/destination zone 후보로 반영되고 기본 `same-zone` 동작과 event type `re-entry`는 유지 |
| RULE-104 | approval-gated staged rule draft 후보 | 필요 | 필요 | 안정화, UI | incident/rule suggestion 후보가 approval state와 validation summary를 가진 staged draft로만 표시되고 기존 저장 버튼 전에는 Rule/Profile registry write, 자동 적용, full replay execution, Event POST/WebRTC/SSE/WS/media path 변경을 만들지 않음 |
| RULE-105 | V350 Step 3 rule follow-up command candidate boundary | 비대상 | 필요 | 안정화 | `verify-v350-operations-command-plan-contract`가 rule follow-up 후보를 command plan draft로만 표시하고 Rule/Profile registry write, automatic apply, EventRecord/Event POST/WebRTC/SSE/WS/media path 변경을 수행하지 않음을 확인 |
| RULE-106 | V350 Step 5 rule follow-up staged change candidate | 비대상 | 필요 | 안정화 | `verify-v350-staged-change-plan-impact-preview`가 rule follow-up 변경 후보를 staging-only impact preview와 blocker로만 표시하고 Rule/Profile registry write, command execution, client notice 발송을 수행하지 않음을 확인 |
| RULE-107 | V360 Step 4 rule follow-up dry-run candidate | 비대상 | 필요 | 안정화 | `verify-v360-command-plan-dry-run-simulator`가 rule follow-up 후보를 dry-run result로만 표시하고 Rule/Profile registry write, rule follow-up apply, command execution, client notice 발송을 수행하지 않음을 확인 |
| RULE-108 | V360 Step 5 rule impact diff | 비대상 | 필요 | 안정화 | `verify-v360-source-rule-impact-diff`가 rule follow-up 변경 후보 전후의 event risk diff를 read-only로 표시하고 Rule/Profile registry write, rule follow-up apply, media/schema 변경을 수행하지 않음을 확인 |
| RULE-109 | V360 Step 10 Rule/VA what-if candidates | 비대상 | 필요 | 안정화 | `verify-v360-rule-va-what-if-replay-pack`이 rule threshold, preset, scenario 후보의 what-if delta를 계산-only로 표시하고 Rule/Profile registry write, rule apply, media/schema 변경을 수행하지 않음을 확인 |
| RULE-110 | V370 Step 13 site-scoped Rule/VA what-if candidates | 비대상 | 필요 | 안정화 | `verify-v370-rule-va-what-if-by-site`가 site/source group 기준 rule threshold/scenario 후보의 what-if delta를 계산-only로 표시하고 Rule/Profile registry write, rule apply, media/schema 변경을 수행하지 않음을 확인 |
| RULE-111 | V390 Step 13 VLM review-to-rule draft bridge | 필요 | 필요 | 안정화, UI | `verify-v390-vlm-rule-suggestion-draft-bridge`와 `verify-vlm-rule-suggestion-draft-workflow`가 incident review provenance와 sidecar rule suggestion 후보를 `/ops/rules` 이벤트 템플릿 draft로만 연결하고 기존 저장 버튼 전 Rule/Profile registry write, auto-apply, provider/runtime call, EventRecord/Event POST/WebRTC/SSE/WS/media path 변경을 만들지 않음을 확인 |
| RULE-112 | V390 (17) Development 15 generated rule provenance persistence | 간접 | 필요 | 안정화 | `verify-v390-vlm-incident-rule-provenance`가 event/candidate/evaluation source를 `/ops/rules` generated event-template rule의 optional `vlmProvenance`에 보존하고 generated rule ID와 `/lab/analysis/rules/{id}` PUT route를 일치시키며 수동 저장 전 write/auto-apply가 없음을 확인. 기존 후보 적용 control의 직접 UI case는 `UI-110`이 담당합니다 |

## E. Runtime, Dashboard, Events

| ID | 기능 | UI 필요 | 테스트 필요 | 테스트 영역 | PASS 기준 |
| --- | --- | --- | --- | --- | --- |
| EVT-001 | ops runtime status 조회 | 필요 | 필요 | 안정화, UI, 30분 | runtime status가 dashboard/home에 반영되고 drift 없음 |
| EVT-002 | lab runtime status 조회 | 비대상 | 필요 | 안정화, 30분 | lab runtime API schema와 counters 확인 |
| EVT-003 | ops source health 표시 | 필요 | 필요 | 안정화, UI, 30분 | source health list/dashboard 표시가 상태와 일치 |
| EVT-004 | ops diagnostics log tail | 필요 | 필요 | 안정화, UI | log tail 표시와 redaction 확인 |
| EVT-005 | event post status | 간접 | 필요 | 안정화 | event POST status schema와 실패/성공 상태 확인 |
| EVT-006 | event storage status | 간접 | 필요 | 안정화, 30분 | storage status/counters 안정성 확인 |
| EVT-007 | event records 조회 | 필요 | 필요 | 안정화, UI | `/ops/events` rows/filter/pagination/archive 상태가 표시되고 최종 rule/scenario별 EventRecord 발생 이력과 대조됨 |
| EVT-008 | event records compact | 비대상 | 필요 | 안정화 | compaction command/API 결과와 artifact 확인 |
| EVT-009 | event records compaction 목록 | 비대상 | 필요 | 안정화 | compaction list schema 확인 |
| EVT-010 | event records compaction cleanup | 비대상 | 필요 | 안정화 | cleanup 정책과 삭제 결과 확인 |
| EVT-011 | event records compaction file 조회 | 비대상 | 필요 | 안정화 | file fetch와 redaction 확인 |
| EVT-012 | evidence bundle token 발급 | 비대상 | 필요 | 안정화 | signed/limited token 발급과 원문 노출 없음 |
| EVT-013 | evidence bundle 조회 | 비대상 | 필요 | 안정화 | bundle 다운로드/권한/만료 확인 |
| EVT-014 | evidence 조회 | 간접 | 필요 | 안정화 | evidence metadata/file access 정책 확인 |
| EVT-015 | evidence 삭제 | 비대상 | 필요 | 안정화 | retention/delete 정책 확인 |
| EVT-016 | ops events status | 필요 | 필요 | 안정화, UI | events status panel/API 일치 |
| EVT-017 | alert deliveries 조회 | 필요 | 필요 | 안정화, UI | `/ops/events` Alert Delivery list에서 검색/kind/status filter와 empty filter 상태를 표시 |
| EVT-018 | alert delivery test | 필요 | 필요 | 안정화, UI | `/ops/events` Alert Delivery에서 integration 저장 후 Fixture/test action을 클릭하면 최근 시도에 `delivered · fixture`가 표시되고 endpoint token은 redacted 상태로 유지 |
| EVT-019 | Operator event review 목록 | 필요 | 필요 | 안정화, UI | review inbox list가 EventRecord와 별도 review state를 함께 표시 |
| EVT-020 | Operator event review 상세 | 필요 | 필요 | 안정화, UI | event list/detail, evidence refs, review status, operator note 표시 |
| EVT-021 | Operator event review 상태/action 저장 | 필요 | 필요 | 안정화, UI | status/classification/note/false-positive 또는 VLM action target 저장과 audit 반영 |
| EVT-022 | audit log 조회 | 필요 | 필요 | 안정화, UI | audit list/filter/export 표시 |
| EVT-023 | dashboard event 요약 | 필요 | 필요 | 안정화, UI | event summary count/status와 V240-S04 viewer-safe incident summary가 raw/debug/source locator 없이 표시 |
| EVT-024 | dashboard runtime 요약 | 필요 | 필요 | 안정화, UI, 30분 | runtime summary가 장시간 drift 없이 유지 |
| EVT-025 | dashboard source/channel 요약 | 필요 | 필요 | 안정화, UI | source/channel summary count/status 표시 |
| EVT-026 | dashboard VA 상태 요약 | 필요 | 필요 | 안정화, UI, 30분 | VA status/tap/event summary 표시와 안정성 확인 |
| EVT-027 | VLM event evidence refs extraction | 비대상 | 필요 | 안정화 | EventRecord `metadata.vlmEvidenceRefs`가 snapshot, bbox crop, clip manifest, previous/event/next frame refs를 reference-only로 제공하고 raw media/source URL/credential 노출 없음 |
| EVT-028 | VLM Ops event review evidence panel | 필요 | 필요 | 안정화, UI | `/ops/events` review inbox가 EventRecord, snapshot/short clip evidence, VLM explanation, false-positive hints, operator questions를 Ops 전용으로 표시하고 viewer/client 비노출, Event POST/WebRTC/SSE/WS schema와 media path 불변 확인 |
| EVT-029 | VLM evidence availability runtime state | 비대상 | 필요 | 안정화 | EventRecord review item이 snapshot, bbox crop, clip, previous/event/next frame ref 존재 여부를 상태값으로 제공하되 raw media/source URL/credential은 노출하지 않음 |
| EVT-030 | VLMObservation sidecar correlation state | 필요 | 필요 | 안정화, UI | sidecar observation은 `eventId`로만 EventRecord와 상관되고 Ops review UI는 matching/missing 상태를 표시하며 EventRecord top-level schema는 변경하지 않음 |
| EVT-031 | VLM explanation/hint review state | 필요 | 필요 | 안정화, UI | summary, eventExplanation, falsePositiveHints, operatorReviewQuestions가 Ops review 상태에 표시되고 provider raw response/prompt는 표시하지 않음 |
| EVT-032 | VLM summary search candidate state | 비대상 | 필요 | 안정화 | summary search 후보는 sidecar summary와 EventRecord `eventId` correlation만 사용하고 제품 검색 UI, vector index, provider rerank는 만들지 않음 |
| EVT-033 | VLM rule suggestion candidate state | 비대상 | 필요 | 안정화 | line/intrusion/zone rule suggestion 후보는 manual review 상태로만 산출하고 rule/profile registry write와 auto-apply는 발생하지 않음 |
| EVT-034 | VLM runtime disabled/queue readiness state | 비대상 | 필요 | 안정화 | profile/recommendation 상태가 runtime disabled, missing model, queue not started를 명확히 표시하고 media path나 Event POST dispatch를 block하지 않음 |
| EVT-035 | VLM review action state correlation | 간접 | 필요 | 안정화 | `media-server.ops.vlm-review-action-state.v1`은 Ops review state에서 `eventId`로만 EventRecord와 상관되고 EventRecord top-level payload나 Event POST payload에 action field를 추가하지 않음 |
| EVT-036 | VLM rule suggestion draft correlation state | 간접 | 필요 | 안정화, UI | `media-server.vlm-rule-suggestion-draft-workflow.v1`은 V200-S13 sidecar candidate를 `sourceCandidateReport`로만 참조하고 EventRecord/Event POST/WebRTC/SSE/WS payload에 draft field를 추가하지 않음 |
| EVT-037 | Event Action and Incident Workflow state | 필요 | 필요 | 안정화, UI | `media-server.ops.incident-action-state.v1`은 Ops review JSONL/audit에만 저장되고 `eventId`/`incidentId`로 EventRecord와 상관되며 EventRecord top-level payload나 Event POST payload에 incident/action field를 추가하지 않음 |
| EVT-038 | Alert dry-run payload preview and delivery attempt log state | 필요 | 필요 | 안정화, UI | `media-server.ops.alert-delivery-dry-run.v1`과 `media-server.ops.alert-delivery-payload-preview.v1`은 Ops alert delivery attempt JSONL/audit에만 남고 Event POST payload, EventRecord, WebRTC/SSE/WS metadata에 섞이지 않음 |
| EVT-039 | Event/incident text projection document | 비대상 | 필요 | 안정화 | `media-server.incident-text-projection.v1` 문서가 EventRecord, Ops audit, source health, alert dry-run을 searchable text/terms로 투영하고 Event POST/WebRTC/SSE/WS/media path payload를 변경하지 않음 |
| EVT-040 | Local incident memory search index state | 비대상 | 필요 | 안정화 | `media-server.incident-memory-index.v1` report가 SQLite FTS5 primary와 JSONL+BM25 fallback을 분리하고 동일 projection documents에 대해 deterministic query result parity를 보장함 |
| EVT-041 | Ops incident memory search view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `media-server.ops.incident-memory-search-view.v1` `memorySearch`가 `q`, rule/source/status/time filter, matched terms, highlight fragments를 제공하되 model/provider dependency와 client/viewer exposure를 만들지 않음 |
| EVT-042 | Ops incident timeline graph view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `media-server.ops.incident-timeline-graph.v1` `timelineGraph`가 source-state/event-record/operator-action/alert-dry-run/close-state node와 edge를 제공하되 EventRecord/Event POST payload와 client/viewer exposure를 바꾸지 않음 |
| EVT-043 | Ops explainable incident brief view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `media-server.ops.explainable-incident-brief.v1` `incidentBrief`가 action/object/context/environment slot과 provider enrichment default-off 상태를 제공하되 EventRecord/Event POST payload와 client/viewer exposure를 바꾸지 않음 |
| EVT-044 | Ops similar incident lookup view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `media-server.ops.similar-incident-lookup.v1` `similarIncidents`가 rule/scenario/source/status/action target 기반 deterministic score와 explanation terms를 제공하되 EventRecord/Event POST payload와 client/viewer exposure를 바꾸지 않음 |
| EVT-045 | Redacted incident evidence bundle export | 비대상 | 필요 | 안정화 | `/lab/analysis/events/evidence/bundle-token`과 `/lab/analysis/events/evidence/bundle`이 `releaseSafe=1` token binding과 `media-server.v250.redacted-incident-evidence-bundle.v1` manifest-only export를 제공하되 기존 raw evidence bundle mode를 release-safe PASS로 대체하지 않음 |
| EVT-046 | Ops VLM summary candidate review view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `memorySearch.vlmSummaryCandidateReview`가 기존 `media-server.vlm-summary-search-candidates.v1`를 `sourceCandidateReport`로 감싸고 EventRecord/Event POST/WebRTC/SSE/WS/media path/client viewer 노출을 바꾸지 않음 |
| EVT-047 | Ops incident-to-rule suggestion review view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` item의 `incidentRuleSuggestionReview`가 matching sidecar `ruleSuggestion`과 기존 candidate report를 Ops-only wrapper로 감싸고 EventRecord/Event POST/WebRTC/SSE/WS/media path/client viewer 노출을 바꾸지 않음 |
| EVT-048 | dashboard runtime baseline/sparkline summary | 필요 | 필요 | 안정화, UI | `/ops/dashboard`가 `/ops/api/runtime/status`, source health, events status 응답을 page-local sample로 요약해 baseline 대비 delta와 sparkline 후보를 표시하고 Event POST/WebRTC/SSE/WS payload, RTSP/WebRTC media path, client API를 바꾸지 않음 |
| EVT-049 | ScenarioEngine cross-zone re-entry candidate | 필요 | 필요 | 안정화, UI | A zone 이탈 후 B zone 진입 replay가 기존 `re-entry` EventRecord 후보를 만들고 Event POST/WebRTC/SSE/WS payload, RTSP/WebRTC media path, client API를 바꾸지 않음 |
| EVT-050 | Ops incident triage board view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `incidentTriageBoard`가 기존 EventRecord/review/VLM candidate 상태를 Ops-only board card로 요약하고 EventRecord/Event POST/WebRTC/SSE/WS/media path/client viewer 노출을 바꾸지 않음 |
| EVT-051 | Ops incident decision scorecard view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `incidentDecisionScorecard`가 EventRecord/source health/similar/VLM/review age 근거를 deterministic priority reason으로 요약하고 EventRecord/Event POST/WebRTC/SSE/WS/media path/client viewer 노출을 바꾸지 않음 |
| EVT-052 | Ops operational action pack view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `operationalActionPack`이 release-safe bundle/rule draft/alert dry-run/source health recheck 수동 workflow link를 요약하고 EventRecord/Event POST/WebRTC/SSE/WS/media path/client viewer 노출을 바꾸지 않음 |
| EVT-053 | Ops rule what-if preview view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `ruleWhatIfPreview`가 selected incident/EventRecord와 matching rule suggestion 후보의 condition preview/draft comparison/manual draft route를 요약하고 EventRecord/Event POST/WebRTC/SSE/WS/media path/client viewer 노출을 바꾸지 않음 |
| EVT-054 | Ops operator outcome memory view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `operatorOutcomeMemory`가 기존 review state의 accept/dismiss/review-needed 결과와 audit action reference를 deterministic history hint로 요약하고 EventRecord/Event POST/WebRTC/SSE/WS/media path/client viewer 노출을 바꾸지 않음 |
| EVT-055 | Ops incident action readiness queue view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews`가 follow-up 후보를 ready/blocked/field-smoke-needed/not-run으로 요약하되 EventRecord/Event POST/WebRTC/SSE/WS/media path/client viewer 노출을 바꾸지 않음 |
| EVT-056 | Ops approval-gated rule draft readiness state | 필요 | 필요 | 안정화, UI | staged rule draft readiness가 approval state와 validation summary만 제공하고 EventRecord top-level, Event POST/WebRTC/SSE/WS payload, Rule/Profile registry 자동 write를 만들지 않음 |
| EVT-057 | Ops evidence intake field readiness view model | 필요 | 필요 | 안정화, UI | evidence intake/field readiness 상태가 passed/failed/blocked/not-run을 분리하고 credential/source/raw/debug/provider material을 EventRecord/Event POST/WebRTC/SSE/WS/client에 노출하지 않음 |
| EVT-058 | Ops runtime evidence window view model | 필요 | 필요 | 안정화, UI | incident-linked runtime/source/event evidence window가 bounded summary만 제공하고 장기 저장소, 30분/120분 PASS, Event POST/WebRTC/SSE/WS/media path/client viewer 변경을 만들지 않음 |
| EVT-059 | V310-S02 encoded event clip encoder pipeline | 비대상 | 필요 | 안정화 | EventRecord frame-bundle clip hook이 bounded short segment에서 WebM/VP8 encoded clip media artifact와 `media-server.encoded-event-clip-contract.v1` runtime manifest를 생성하고, FrameRef-PTS mapping/frameMap/queueName/status/non-VMS boundary/partial cleanup 결과를 남기며 EventRecord top-level, Event POST/WebRTC/SSE/WS payload, RTSP/WebRTC media path를 바꾸지 않음 |
| EVT-060 | V300-S02 frame bundle extraction sidecar | 비대상 | 필요 | 안정화 | EventRecord recorder가 trigger-time eventFrame, representativeImage selection status, bboxCrop reference, pre/event/post frameBundle manifest, EvidenceManifest sidecar를 생성하고 FrameRef를 source/channel/stream epoch/frame/time/relative event 기준으로 남기며 EventRecord top-level, Event POST/WebRTC/SSE/WS payload, RTSP/WebRTC media path를 바꾸지 않음 |
| EVT-061 | V310-S06 operator feature correction state | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews`가 correctedFeatureLabel, featureAliases, reanalysisRequested/reanalysisReason을 기존 Ops review JSONL에만 저장하고 operatorFeatureCorrection view model로 요약하되 EventRecord top-level, Event POST/WebRTC/SSE/WS payload, RTSP/WebRTC media path, Rule/Profile payload를 바꾸지 않음 |
| EVT-062 | V310-S08 encoded clip lifecycle cleanup | 비대상 | 필요 | 안정화 | retention cleanup plan이 encoded clip manifest/media를 EventRecord, EvidenceManifest, FeatureSet revision, SearchIndex와 같은 lifecycle group으로 묶고 pinned event 자동 cleanup 제외, dry-run/apply audit, Event POST/WebRTC/SSE/WS payload, RTSP/WebRTC media path 불변 조건을 유지함 |
| EVT-063 | V320 Step 2 resolution state contract | 비대상 | 필요 | 안정화 | `/ops/api/events/reviews`가 `media-server.ops.resolution-state.v1`로 resolutionStatus/resolutionReason/resolution.transition, close/reopen lifecycle, resolution note/timestamps를 Ops review JSONL에만 저장하고 EventRecord top-level, Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer 출력을 바꾸지 않음 |
| EVT-064 | V320 Step 3 unified resolution workspace view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `unifiedResolutionWorkspace`가 기존 EventRecord와 Ops review resolution state를 resolution queue/detail/timeline view model로 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer 출력을 바꾸지 않음 |
| EVT-065 | V320 Step 4 evidence quality view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `unifiedResolutionWorkspace.evidenceQuality`가 EventRecord evidence refs와 Ops review state만 읽어 evidence completeness, confidence, replay coverage hint를 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer 출력을 바꾸지 않음 |
| EVT-066 | V320 Step 5 source reliability view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `unifiedResolutionWorkspace.sourceReliability`가 SourceRegistry source health snapshot과 EventRecord source identifier만 읽어 source health, recent failure context, operator recheck hint를 요약하고, `verify-v320-source-reliability-runtime-sample`이 fixture EventRecord item의 개별 `sourceReliability` 런타임 샘플을 확인하며 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer 출력을 바꾸지 않음 |
| EVT-067 | V320 Step 6 AI review quality view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `unifiedResolutionWorkspace.aiReviewQuality`가 기존 Ops review state와 EventRecord evidence/source context만 읽어 correction/review signal, uncertainty reason, quality badge를 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer 출력을 바꾸지 않음 |
| EVT-068 | V320 Step 7 operator resolution flow view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` write path와 응답의 `unifiedResolutionWorkspace.operatorResolutionFlow`가 기존 Ops review JSONL과 audit log만 사용해 assignment target, note presence, close/reopen availability, audit actions를 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer 출력을 바꾸지 않음 |
| EVT-069 | V320 Step 8 action readiness checklist view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `unifiedResolutionWorkspace.actionReadinessChecklist`가 기존 EventRecord evidence refs, source reliability, AI review quality, operator resolution flow만 읽어 rule draft/evidence bundle/notification readiness와 blocker를 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer 출력을 바꾸지 않음 |
| EVT-070 | V320 Step 10 resolution search metrics view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `unifiedResolutionWorkspace.resolutionSearchMetrics`가 기존 EventRecord, Ops review, v3.2 context만 읽어 active filters, saved view matches, 운영 metric summary를 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer 출력을 바꾸지 않음 |
| EVT-071 | V330 Step 5 incident source correlation view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `unifiedResolutionWorkspace.incidentSourceCorrelation`이 기존 resolution detail, sourceReliability, source health audit handoff만 읽어 source cause/closure impact/correlation signal을 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer 출력을 바꾸지 않음 |
| EVT-072 | V330 Step 6 operator recheck recovery queue view model | 필요 | 필요 | 안정화, UI | `/ops/api/events/reviews` 응답의 `unifiedResolutionWorkspace.operatorRecheckRecoveryQueue`가 기존 resolution detail, sourceReliability, incidentSourceCorrelation, operator note 상태만 읽어 failed-only recheck/retry candidate/recovery checklist/dry-run status/operator note link를 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer 출력을 바꾸지 않음 |
| EVT-073 | V340 Step 3 EventRecord/audit context projection | 비대상 | 필요 | 안정화 | `verify-v340-recovery-candidate-package`가 EventRecord query summary와 redacted Ops audit context를 package에 연결하되 EventRecord/Event POST schema, raw audit body, media path를 변경하지 않음 |
| EVT-074 | V350 Step 2 EventRecord graph projection | 비대상 | 필요 | 안정화 | `verify-v350-live-operations-graph-contract`가 EventRecord query 결과를 source/published view/source health/client impact graph node와 edge로만 투영하고 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, media path를 변경하지 않음을 확인 |
| EVT-075 | V350 Step 4 EventRecord to command handoff projection | 필요 | 필요 | 안정화, UI | `verify-v350-incident-to-command-handoff`가 `/ops/api/events/reviews` selected detail에 source cause, continuity drill candidate, command plan draft를 read-only handoff로 연결하고 EventRecord write, Ops audit write, client/viewer exposure를 만들지 않음을 확인 |
| EVT-076 | V350 Step 12 incident/source relation explanation context | 비대상 | 필요 | 안정화 | `verify-v350-vlm-assisted-ops-explanation`이 incident/source relation을 EventRecord/source health refs 기반 default-off 보조 설명으로만 요약하고 EventRecord write, Event POST payload, client/viewer exposure, VLM/provider call을 수행하지 않음을 확인 |
| EVT-077 | V360 Step 2 EventRecord simulation input | 비대상 | 필요 | 안정화 | `verify-v360-simulation-input-contract`가 EventRecord count/source refs를 read-only simulation input pack에 포함하되 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path를 변경하지 않음을 확인 |
| EVT-078 | V360 Step 10 EventRecord what-if replay input | 비대상 | 필요 | 안정화 | `verify-v360-rule-va-what-if-replay-pack`이 EventRecord aggregate ref를 what-if input으로만 사용하고 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path를 변경하지 않음을 확인 |
| EVT-079 | V360 Step 13 event risk simulation explanation context | 비대상 | 필요 | 안정화 | `verify-v360-vlm-assisted-simulation-explanation`이 EventRecord/what-if event risk context를 simulation explanation에만 사용하고 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path, client/viewer exposure, VLM/provider call을 수행하지 않음을 확인 |
| EVT-080 | V370 Step 5 EventRecord site impact graph aggregate | 비대상 | 필요 | 안정화 | `verify-v370-site-impact-graph`가 EventRecord count/source refs를 site graph aggregate로만 연결하고 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path를 변경하지 않음을 확인 |
| EVT-081 | V370 Step 6 EventRecord site simulation input aggregate | 비대상 | 필요 | 안정화 | `verify-v370-site-simulation-input-pack`이 EventRecord count/source refs를 site simulation input pack aggregate로만 포함하고 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path를 변경하지 않음을 확인 |
| EVT-082 | V370 Step 13 EventRecord what-if by site aggregate | 비대상 | 필요 | 안정화 | `verify-v370-rule-va-what-if-by-site`가 EventRecord aggregate ref를 site-scoped what-if input으로만 사용하고 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path를 변경하지 않음을 확인 |
| EVT-083 | V370 Step 16 EventRecord outcome reconciliation | 비대상 | 필요 | 안정화 | `verify-v370-outcome-reconciliation`이 pre-simulation EventRecord aggregate ref와 post-execution not-run ref를 event impact diff로 비교하되 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path를 변경하지 않음을 확인 |
| EVT-084 | V380 Step 12 EventRecord outcome observer | 비대상 | 필요 | 안정화 | `verify-v380-outcome-observer-reconciliation`이 action candidate와 observed outcome ref 사이의 EventRecord outcome diff를 not-run 상태로 표시하되 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path를 변경하지 않음을 확인 |
| EVT-085 | V380 Step 13 EventRecord receipt reference | 비대상 | 필요 | 안정화 | `verify-v380-action-receipt-bundle`이 EventRecord/outcome diff ref를 redacted receipt bundle에 reference-only로 포함하되 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path를 변경하지 않음을 확인 |
| EVT-086 | V380 Step 15 outcome hint explanation context | 비대상 | 필요 | 안정화 | `verify-v380-default-off-action-explanation`이 outcome observer/EventRecord/client impact refs를 outcome hint explanation으로만 요약하고 EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path, VLM/provider call을 변경하거나 수행하지 않음을 확인 |
| EVT-087 | V390 Step 16 action outcome/write deferral context | 비대상 | 필요 | 안정화 | `verify-v390-action-execution-deferral-decision`이 v3.8 action outcome/receipt/default-off refs를 decision evidence로만 연결하고 action execution, EventRecord write, Event POST payload, WebRTC/SSE/WS metadata, RTSP/WebRTC media path, external delivery를 변경하거나 수행하지 않음을 확인 |

## F. Client And Viewer

| ID | 기능 | UI 필요 | 테스트 필요 | 테스트 영역 | PASS 기준 |
| --- | --- | --- | --- | --- | --- |
| CLIENT-001 | viewer live view 목록 조회 | 필요 | 필요 | 안정화, UI | assigned view만 source tree에 표시 |
| CLIENT-002 | viewer live WebRTC session 생성 | 필요 | 필요 | 안정화, UI, 30분 | tile start 후 video/status/session 생성 확인 |
| CLIENT-003 | viewer live SDP answer 처리 | 간접 | 필요 | 안정화, 30분 | answer exchange와 session state 확인 |
| CLIENT-004 | viewer live ICE candidate 처리 | 간접 | 필요 | 안정화, 30분 | ICE candidate 처리와 media path 확인 |
| CLIENT-005 | viewer live session 종료 | 필요 | 필요 | 안정화, UI, 30분 | stop/reconnect/logout 후 session cleanup 확인 |
| CLIENT-006 | viewer dashboard 조회 | 필요 | 필요 | 안정화, UI | dashboard가 viewer scope 안의 data와 V240-S04 event/status/source health/incident summary만 표시 |
| CLIENT-007 | viewer events 조회 | 필요 | 필요 | 안정화, UI | events와 client-safe summary가 viewer scope 안의 data만 표시 |
| CLIENT-008 | viewer metadata 조회 | 간접 | 필요 | 안정화 | metadata schema와 scope filtering 확인 |
| CLIENT-009 | live layout preference 저장 | 필요 | 필요 | 안정화, UI | grid/density/dock preference 저장 |
| CLIENT-010 | live layout preference 조회 | 필요 | 필요 | 안정화, UI | reload 후 preference 복원 |
| CLIENT-011 | viewer 권한 없는 view 숨김 | 필요 | 필요 | 안정화, UI | unassigned view가 목록/API/UI에 보이지 않음 |
| CLIENT-012 | viewer에게 Ops navigation 숨김 | 필요 | 필요 | 안정화, UI | client shell에 Ops nav 없음 |
| CLIENT-013 | viewer에게 Lab navigation 숨김 | 필요 | 필요 | 안정화, UI | client shell에 Lab nav 없음 |
| CLIENT-014 | viewer에게 raw JSON 비노출 | 필요 | 필요 | 안정화, UI | raw JSON/debug details가 client에 보이지 않음 |
| CLIENT-015 | viewer에게 debugCounters 비노출 | 필요 | 필요 | 안정화, UI | debug counters가 client에 보이지 않음 |
| CLIENT-016 | viewer에게 BBox diagnostics 비노출 | 필요 | 필요 | 안정화, UI | bbox diagnostics가 client에 보이지 않음 |
| CLIENT-017 | viewer에게 rule/profile editor 비노출 | 필요 | 필요 | 안정화, UI | editor controls가 client에 보이지 않음 |
| CLIENT-018 | admin client preview 표시 | 필요 | 필요 | UI | admin preview banner/state 표시 |
| CLIENT-019 | video viewport 표시 | 필요 | 필요 | UI, 30분 | video viewport가 재생되고 잘리지 않음 |
| CLIENT-020 | video control 표시 | 필요 | 필요 | UI | start/stop/reconnect/control 조작 확인 |
| CLIENT-021 | VA overlay 표시 | 필요 | 필요 | 안정화, UI, 30분 | overlay toggle/status/metadata 일치 |
| CLIENT-022 | status/caption 표시 | 필요 | 필요 | UI | caption/status와 V240-S04 live selected-tile client-safe status summary가 viewport를 가리지 않고 표시 |
| CLIENT-023 | Client-safe incident digest API/UI | 필요 | 필요 | 안정화, UI | `/client/api/views/{id}/events`와 client dashboard/events/live dock이 `media-server.client.incident-digest.v1` digest를 viewer-safe 요약으로 표시하고 source locator/raw evidence/debug/provider material을 포함하지 않음 |
| CLIENT-024 | Client-safe follow-up digest API/UI | 필요 | 필요 | 안정화, UI | viewer 할당 PublishedView 범위 안에서 follow-up status/severity/time만 `media-server.client.follow-up-digest.v1` 후보로 표시하고 source URL, raw evidence, debug material, provider material, rule editor/action controls를 노출하지 않음 |
| CLIENT-025 | V310-S04 Client-safe event digest API/UI | 필요 | 필요 | 안정화, UI | viewer 할당 PublishedView 범위 안에서 event summaryText/eventType/status/severity/timelineHint/time만 `media-server.client.event-digest.v1`로 표시하고 source URL, raw evidence, debug material, provider material, feature provenance, encoded clip path, rule editor/action controls를 노출하지 않음 |
| CLIENT-026 | V310-S05 Scoped Integrator Search API | 비대상 | 필요 | 안정화 | UI가 없어야 정상인 integrator-only API입니다. integrator role과 `event:read:{viewId}` scope가 있는 API client만 `/client/api/views/{id}/events/search`를 호출할 수 있고, 결과는 eventId/viewId와 digest summaryText/eventType/status/severity/timelineHint/time만 포함하며 source URL/raw evidence/debug/provider/feature provenance/encoded clip path/rule/action controls를 노출하지 않음 |
| CLIENT-027 | V320 Step 9 Client-safe resolution digest API/UI | 필요 | 필요 | 안정화, UI | viewer 할당 PublishedView 범위 안에서 resolutionStatus/resolutionLabel/summaryText/severity/timelineHint/time만 `media-server.client.resolution-digest.v1`로 표시하고 source URL, raw evidence, debug material, provider material, feature provenance, internal evidence, operator note, rule editor/action controls를 노출하지 않음 |
| CLIENT-028 | V330 Step 7 Client-safe source status digest API/UI | 필요 | 필요 | 안정화, UI | viewer 할당 PublishedView 범위 안에서 sourceStatus/connectionStatus/videoFrameStatus/metadataStatus/summaryText/severity/timelineHint/lastFrameAgeMs/metadataAgeMs만 `media-server.client.source-status-digest.v1`로 표시하고 source URL, raw locator, raw JSON, debug material, credential material, operator material, rule editor/action controls를 노출하지 않음 |
| CLIENT-029 | V340 Step 8 client-safe maintenance digest API/UI | 필요 | 필요 | 안정화, UI | `/client/api/views/{id}/events`와 dashboard events payload가 maintenanceState/summaryText/severity/timelineHint만 `media-server.client.v340-maintenance-digest.v1`로 노출하고 source URL/raw locator/raw JSON/debug/credential material/operator note/Ops audit/dry-run/recovery action을 포함하지 않음 |
| CLIENT-030 | V350 Step 2 client impact graph projection boundary | 비대상 | 필요 | 안정화 | `verify-v350-live-operations-graph-contract`가 PublishedView/client impact summary를 Ops-only graph read model 안에서만 표시하고 client route/API/viewer payload, Auth/Role/Scope, source URL/raw locator/debug material 노출을 변경하지 않음을 확인 |
| CLIENT-031 | V350 Step 8 client impact forecast API/UI | 필요 | 필요 | 안정화, UI | `/client/api/views/{id}/events`와 dashboard events payload가 `clientImpactForecast` viewer-safe source/view/command plan impact만 노출하고 command plan details, source URL/raw locator/raw JSON/debug/credential/operator material/action controls를 포함하지 않음 |
| CLIENT-032 | V350 Step 9 client-safe operations notice API/UI | 필요 | 필요 | 안정화, UI | `/client/api/views/{id}/events`와 dashboard events payload가 `clientOperationsNotice`로 operationsStatus/timelineHint만 노출하고 source URL/raw locator/raw JSON/debug/credential/operator material/command plan detail/incident detail/action controls를 포함하지 않음 |
| CLIENT-033 | V360 Step 5 client impact diff | 비대상 | 필요 | 안정화 | `verify-v360-source-rule-impact-diff`가 client impact diff를 Ops-only simulation result로만 표시하고 client route/API/viewer payload, source URL/raw locator/debug material, client notice 발송을 변경하지 않음을 확인 |
| CLIENT-034 | V360 Step 9 client notice preview | 비대상 | 필요 | 안정화 | `verify-v360-client-notice-preview`가 viewer-safe notice preview를 Ops-only simulation result로만 생성하고 client notice send/persist, viewer client payload 변경, source URL/raw locator/debug/operator material 노출을 수행하지 않음을 확인 |
| CLIENT-035 | V370 Step 5 site impact client summary boundary | 비대상 | 필요 | 안정화 | `verify-v370-site-impact-graph`가 client impact를 Ops-only viewer-safe summary/ref로만 계산하고 client route/API/viewer payload, source URL/raw locator/debug/operator material, client notice 발송을 변경하지 않음을 확인 |
| CLIENT-036 | V370 Step 7 affected client refs boundary | 비대상 | 필요 | 안정화 | `verify-v370-cross-site-safe-apply-readiness`가 affected clients를 PublishedView ref와 viewer-safe summary로만 산출하고 client notice 발송, client route/API/viewer payload 변경, source URL/raw locator/debug/operator material 노출을 수행하지 않음을 확인 |
| CLIENT-037 | V370 Step 12 site/view group client notice preview boundary | 비대상 | 필요 | 안정화 | `verify-v370-client-notice-by-site-view-group`가 site/view group notice preview를 Ops-only read model로 산출하고 client notice send/persist, viewer client payload 변경, source URL/raw locator/debug/operator material 노출을 수행하지 않음을 확인 |
| CLIENT-038 | V370 Step 15 notice queue pilot candidate | 비대상 | 필요 | 안정화 | `verify-v370-limited-safe-execution-pilot`이 notice queue action을 approval-gated preview candidate로만 분리하고 client notice send/persist, queue write, viewer client payload 변경, client 노출을 수행하지 않음을 확인 |
| CLIENT-039 | V370 Step 16 client impact outcome reconciliation | 비대상 | 필요 | 안정화 | `verify-v370-outcome-reconciliation`이 pre-simulation PublishedView/client notice preview ref와 post-execution not-run ref를 client impact diff로 비교하되 client notice send/persist, queue write, viewer client payload 변경, client 노출을 수행하지 않음을 확인 |
| CLIENT-040 | V380 Step 11 client-safe action notice preview API/UI | 필요 | 필요 | 안정화, UI | `/client/api/views/{id}/events`와 client dashboard/events/live dock이 `clientActionNoticePreview`로 maintenance/degraded/recovering/available status, viewerSafeTitle, viewerSafeBody, timelineHint만 노출하고 internal blocker, approval/readiness detail, source locator, credential, raw diagnostic, Ops-only action material, action controls를 포함하지 않음 |
| CLIENT-041 | V380 Step 12 client impact outcome observer | 필요 | 필요 | 안정화, UI | `verify-v380-outcome-observer-reconciliation`과 `/ops` outcome observer UI가 client impact outcome diff를 Ops-only로 표시하고 `/client` payload, client notice delivery, viewer raw material, source locator, credential, action control detail을 노출하지 않음을 확인 |
| CLIENT-042 | V380 Step 13 client-safe receipt redaction | 필요 | 필요 | 안정화, UI | `verify-v380-action-receipt-bundle`과 `/ops` receipt bundle UI가 client impact/action notice refs를 redacted receipt로만 표시하고 `/client` payload, viewer raw material, source locator, credential, raw diagnostic, Ops-only action control detail을 노출하지 않음을 확인 |

## G. Media And Streaming

| ID | 기능 | UI 필요 | 테스트 필요 | 테스트 영역 | PASS 기준 |
| --- | --- | --- | --- | --- | --- |
| MEDIA-001 | RTSP egress | 비대상 | 필요 | 안정화, 30분, 120분 | RTSP playback/session이 안정적으로 유지 |
| MEDIA-002 | generic WebRTC session | 비대상 | 필요 | 안정화, 30분, 120분 | generic session SDP/ICE/delete 계약 유지 |
| MEDIA-003 | WHEP session | 비대상 | 필요 | 안정화, 30분, 120분 | WHEP offer/answer/session lifecycle 유지 |
| MEDIA-004 | WHIP publish session | 비대상 | 필요 | 안정화, 30분, 120분 | WHIP publish/source registry lifecycle 유지 |
| MEDIA-005 | WebRTC SDP offer 생성 | 비대상 | 필요 | 안정화 | offer response schema와 codec/ICE 정보 확인 |
| MEDIA-006 | WebRTC SDP answer 수신 | 비대상 | 필요 | 안정화 | answer 처리와 session state 확인 |
| MEDIA-007 | WebRTC ICE candidate 수신 | 비대상 | 필요 | 안정화 | candidate 처리와 invalid payload guard 확인 |
| MEDIA-008 | WebRTC session 삭제 | 비대상 | 필요 | 안정화, 30분 | delete 후 cleanup/counter 감소 확인 |
| MEDIA-009 | WHIP published source registry | 간접 | 필요 | 안정화, 30분 | publish source가 registry/view에 반영되고 cleanup됨 |
| MEDIA-010 | external WHEP playback source | 간접 | 필요 | 안정화, 30분 | WHEP source registry와 session wrapper 확인 |
| MEDIA-011 | shared stream reuse | 비대상 | 필요 | 안정화, 30분, 120분 | 다중 session이 source worker를 재사용 |
| MEDIA-012 | source worker lifecycle | 비대상 | 필요 | 안정화, 30분, 120분 | start/stop/reconnect 후 worker leak 없음 |
| MEDIA-013 | stream registry | 비대상 | 필요 | 안정화, 30분 | registry add/remove/counter 일치 |
| MEDIA-014 | RTSP TCP 강제 옵션 | 비대상 | 필요 | 안정화 | `MEDIA_SERVER_FORCE_RTSP_TCP=1`이 `AppConfig.force_rtsp_tcp`와 GStreamer source transport에 반영되고 `verify-server-start-modes`가 기존 RTSP path 유지 확인 |
| MEDIA-015 | codec capability | 비대상 | 필요 | 안정화 | codec capability response와 negotiation 유지 |
| MEDIA-016 | H.264 sample playback | 필요 | 필요 | 안정화, UI, 30분 | sample 영상 표시. 단, 모든 VA 이벤트 검증으로 쓰지 않음 |
| MEDIA-017 | multi-channel playback | 필요 | 필요 | 안정화, UI, 30분 | 여러 tile/channel 동시 재생과 layout 안정성 확인 |
| MEDIA-018 | media path와 metadata path 분리 | 비대상 | 필요 | 안정화, 30분 | metadata 실패가 media path를 막지 않음 |
| MEDIA-019 | DataChannel metadata 송신 | 간접 | 필요 | 안정화, 30분 | metadata schema와 delivery 확인 |
| MEDIA-020 | WebRTC media 실패와 DataChannel 실패 분리 | 비대상 | 필요 | 안정화, 30분 | 한 경로 실패가 다른 경로 실패로 전파되지 않음 |
| MEDIA-021 | External TURN/WHEP credential boundary | 비대상 | 필요 | 안정화 | V230-S04 `verify-v230-conditional-field-evidence`와 `media-server.external-turn-whep-field-gate-report.v1`이 external TURN relay/auth와 external WHEP playback 상태를 not-run/blocked/failed/passed로 분리하고, 기본 release PASS와 local ICE/UI/longrun PASS로 대체하지 않음을 확인 |
| MEDIA-022 | V340 Step 10 external WHEP/TURN condition gate | 비대상 | 필요 | 안정화 | `verify-v340-field-bridge-condition-gates`가 external WHEP endpoint와 TURN credential/approval 조건을 field-smoke-needed/not-run으로 기록하고 local ICE/WebRTC/source-only PASS를 external bridge PASS로 승격하지 않음을 확인 |
| MEDIA-023 | V350 Step 11 external WHEP/TURN field evidence intake | 비대상 | 필요 | 안정화 | `verify-v350-field-evidence-intake`가 external WHEP/TURN 결과를 endpoint/credential/operator approval 조건과 not-run redacted evidence로 분리하고 WHEP 접속, TURN credential 사용, media path 변경을 수행하지 않음을 확인 |
| MEDIA-024 | V360 Step 12 external WHEP/TURN simulation field evidence adapter | 비대상 | 필요 | 안정화 | `verify-v360-field-evidence-simulation-adapter`가 external WHEP/TURN 조건을 conditional/not-run simulation evidence로만 연결하고 WHEP 접속, TURN credential 사용, endpoint probe, media path 변경을 수행하지 않음을 확인 |
| MEDIA-025 | V370 Step 14 external WHEP/TURN field evidence attachment | 비대상 | 필요 | 안정화 | `verify-v370-field-evidence-attachment`가 external WHEP/TURN 조건부 evidence를 site/runbook attachment ref로만 연결하고 WHEP 접속, TURN credential 사용, endpoint probe, field smoke, media path 변경을 수행하지 않음을 확인 |
| MEDIA-026 | V380 Step 14 external WHEP/TURN connector evidence | 비대상 | 필요 | 안정화 | `verify-v380-field-connector-evidence-package`가 external WHEP/TURN connector evidence를 credential/endpoint approval condition과 receipt/readiness refs로만 연결하고 WHEP 접속, TURN credential 사용, endpoint probe, field smoke, RTSP/WebRTC media path 변경을 수행하지 않음을 확인 |
| MEDIA-027 | V390 Step 17 external WHEP/TURN field evidence bridge | 비대상 | 필요 | 안정화 | `verify-v390-conditional-field-ai-decisions`가 external WHEP/TURN evidence를 approval-only minimal evidence bridge로만 분리하고 WHEP 접속, TURN credential 사용, endpoint probe, field smoke, RTSP/WebRTC media path 변경을 수행하지 않음을 확인 |

## H. Lab, Development API, Metadata

| ID | 기능 | UI 필요 | 테스트 필요 | 테스트 영역 | PASS 기준 |
| --- | --- | --- | --- | --- | --- |
| LAB-001 | `/lab/analysis/capabilities` 조회 | 비대상 | 필요 | 안정화 | capabilities schema 확인 |
| LAB-002 | lab analysis profile 목록 | 비대상 | 필요 | 안정화 | profile list schema 확인 |
| LAB-003 | lab analysis profile 생성 | 비대상 | 필요 | 안정화 | create API schema/validation 확인 |
| LAB-004 | lab analysis profile 수정 | 비대상 | 필요 | 안정화 | update API schema/validation 확인 |
| LAB-005 | lab analysis profile 삭제 | 비대상 | 필요 | 안정화 | delete API와 reference cleanup 확인 |
| LAB-006 | lab analysis rule 목록 | 비대상 | 필요 | 안정화 | rule list schema 확인 |
| LAB-007 | lab analysis rule 생성 | 비대상 | 필요 | 안정화 | create API schema/validation 확인 |
| LAB-008 | lab analysis rule 수정 | 비대상 | 필요 | 안정화 | update API schema/validation 확인 |
| LAB-009 | lab analysis rule 삭제 | 비대상 | 필요 | 안정화 | delete API와 reference cleanup 확인 |
| LAB-010 | lab va-rule 목록 | 비대상 | 필요 | 안정화 | va-rule list schema 확인 |
| LAB-011 | lab va-rule 생성 | 비대상 | 필요 | 안정화 | create API schema/validation 확인 |
| LAB-012 | lab va-rule 수정 | 비대상 | 필요 | 안정화 | update API schema/validation 확인 |
| LAB-013 | lab va-rule 삭제 | 비대상 | 필요 | 안정화 | delete API와 reference cleanup 확인 |
| LAB-014 | analysis image endpoint | 비대상 | 필요 | 안정화 | image endpoint response/redaction 확인 |
| LAB-015 | metadata stream | 비대상 | 필요 | 안정화, 30분 | SSE metadata stream schema와 지속성 확인 |
| LAB-016 | WS VA metadata `/ws/va-metadata` | 비대상 | 필요 | 안정화, 30분 | WS schema와 지속성 확인 |
| LAB-017 | analysis tap 목록 | 비대상 | 필요 | 안정화 | tap list schema 확인 |
| LAB-018 | analysis tap 생성 | 비대상 | 필요 | 안정화 | tap create API와 source/rule 연결 확인 |
| LAB-019 | analysis tap 삭제 | 비대상 | 필요 | 안정화 | tap cleanup 확인 |
| LAB-020 | tap metadata stream | 비대상 | 필요 | 안정화, 30분 | tap stream schema와 지속성 확인 |
| LAB-021 | tap metadata endpoint | 비대상 | 필요 | 안정화 | tap metadata schema 확인 |
| LAB-022 | tap bbox diagnostics | 비대상 | 필요 | 안정화 | diagnostics schema와 redaction 확인 |
| LAB-023 | tap state dump | 비대상 | 필요 | 안정화 | state dump schema와 redaction 확인 |
| LAB-024 | tap metrics dump | 비대상 | 필요 | 안정화 | metrics schema 확인 |
| LAB-025 | tap events | 비대상 | 필요 | 안정화 | tap event list/schema 확인 |
| LAB-026 | tap snapshot jpg | 비대상 | 필요 | 안정화 | jpg response/content-type 확인 |
| LAB-027 | tap overlay jpg | 비대상 | 필요 | 안정화 | overlay response/content-type 확인 |
| LAB-028 | global metadata endpoint | 비대상 | 필요 | 안정화 | global metadata schema 확인 |
| LAB-029 | global bbox diagnostics | 비대상 | 필요 | 안정화 | diagnostics schema와 redaction 확인 |
| LAB-030 | global state dump | 비대상 | 필요 | 안정화 | state schema와 redaction 확인 |
| LAB-031 | global metrics dump | 비대상 | 필요 | 안정화 | metrics schema 확인 |
| LAB-032 | lab files 조회 | 비대상 | 필요 | 안정화 | lab files listing schema 확인 |
| LAB-033 | lab reports 조회 | 비대상 | 필요 | 안정화 | report list schema 확인 |
| LAB-034 | lab report content 조회 | 비대상 | 필요 | 안정화 | report content fetch와 path guard 확인 |
| LAB-035 | VLM PC capability detector | 비대상 | 필요 | 안정화 | `media-server.vlm-pc-capability.v1` schema, macOS/Linux fixture, missing-tool fixture, no recommendation/install/runtime-call boundary, loopback-only probe 확인 |
| LAB-036 | VLM recommendation engine | 비대상 | 필요 | 안정화 | `media-server.vlm-recommendation.v1` schema, low/standard/high/unsupported fixture, local-only/cloud-disabled/cloud-allowed policy, recommendation/alternative/not-recommended/resource estimate, no install/profile/runtime-call/sidecar boundary 확인 |
| LAB-037 | VLM install/connection dry-run contract | 비대상 | 필요 | 안정화 | `media-server.vlm-install-connection-dry-run.v1` schema, local/cloud/unsupported/missing-runtime/cloud-opt-in fixture, dry-run-only side-effect false invariant, no profile/runtime-call/sidecar/cloud-provider-call boundary 확인 |
| LAB-038 | VLM profile storage API contract | 비대상 | 필요 | 안정화 | `media-server.vlm-profile.v1` schema, `/ops/api/vlm/profiles` CRUD, invalid profile fixture, provider/model/runtime/prompt/evaluation/activation/runtimeContract validation, `verify-v230-vlm-opt-in-operational-evidence`의 operator-approved profile promotion/default-off boundary, no runtime-call/sidecar/schema/media path boundary 확인 |
| LAB-039 | VLM evaluation harness fixture report | 비대상 | 필요 | 안정화 | `media-server.vlm-evaluation-report.v1` schema, event frame/bbox crop/previous-next frame refs, prompt profile A/B, latency/explanation/hallucination/JSON/한국어/영어 scoring, fixture-only no runtime/provider/sidecar/schema/media path boundary 확인 |
| LAB-040 | VLMObservation sidecar storage | 비대상 | 필요 | 안정화 | `media-server.vlm-observation.v1` schema, 별도 JSONL 저장, EventRecord `eventId` correlation report, raw prompt/response/source URL/credential/raw media 비저장, Event POST/WebRTC/SSE/WS schema와 RTSP/WebRTC media path 불변 확인 |
| LAB-041 | VLM event explanation and false-positive hints | 비대상 | 필요 | 안정화 | `media-server.vlm-event-explanation-report.v1` schema, 사람/차량/영역 관계 설명, `falsePositiveHints`, `operatorReviewQuestions`, byte-stable JSON, runtime/provider/client/schema/media path/auto-rule boundary 확인 |
| LAB-042 | VLM privacy transfer guard contract | 비대상 | 필요 | 안정화 | `media-server.vlm-privacy-transfer-guard.v1` schema, local/cloud fixture, external transfer warning, provider logging/retention review, `verify-v230-vlm-opt-in-operational-evidence`의 privacy/default-off evidence, credential/prompt/raw response/source URL/raw frame bytes 비저장 확인 |
| LAB-043 | VLM summary search candidates | 비대상 | 필요 | 안정화 | `media-server.vlm-summary-search-candidates.v1` schema, sidecar summary token 후보, EventRecord `eventId` correlation, excluded candidate/reason, no runtime/provider/client/schema/media path/auto-rule boundary 확인 |
| LAB-044 | VLM Rule suggestion candidates | 비대상 | 필요 | 안정화 | `media-server.vlm-rule-suggestion-candidates.v1` schema, line/intrusion/zone 수동 저장 후보, EventRecord `eventId` correlation, rejected auto-apply candidate, no runtime/provider/client/schema/media path/rule registry write boundary 확인 |
| LAB-045 | VLM boundary contract gate | 비대상 | 필요 | 안정화 | `verify-vlm-boundary`가 VLM을 YOLO 대체가 아닌 이벤트 해석 보조 계층으로 고정하고 Event POST/WebRTC/SSE/WS/media path 불변 조건을 확인 |
| LAB-046 | VLM model selection decision fixture | 비대상 | 필요 | 안정화 | `media-server.vlm-selection-decision.v1`이 1차 local standard, low-spec fallback, cloud opt-in fallback, 제외/조건부 후보와 license/provenance/privacy 판정을 보존 |
| LAB-047 | VLM model artifact/bundle exclusion | 비대상 | 필요 | 안정화 | model weight, runtime package, credential, download token이 repo/release/bundle/container image에 포함되지 않음을 selection/bundle gate가 확인 |
| LAB-048 | VLM PC capability hardware-class matrix | 비대상 | 필요 | 안정화 | Apple Silicon, Linux NVIDIA, CPU-only, missing runtime case가 hardware class만 산출하고 추천/설치/profile/runtime/sidecar 결과를 만들지 않음 |
| LAB-049 | VLM recommendation privacy-mode matrix | 비대상 | 필요 | 안정화 | local-only, cloud-disabled, cloud-allowed별 추천/대안/비추천/resource estimate가 산출되고 cloud 후보는 opt-in 전 실행 가능 상태가 아님 |
| LAB-050 | VLM install dry-run disabled-option matrix | 비대상 | 필요 | 안정화 | unsupported, missing-runtime, cloud-opt-in-required 후보가 disabled reason을 보존하고 install/profile/runtime/provider call side effect를 만들지 않음 |
| LAB-051 | VLM profile invalid-case matrix | 비대상 | 필요 | 안정화 | provider/model/runtime/prompt/evaluation/activation/privacyGuard/runtimeContract invalid profile이 저장 전 거부되고 credential/prompt/raw response/source URL 저장 없음 |
| LAB-052 | VLM evaluation scoring-axis matrix | 비대상 | 필요 | 안정화 | latency, explanation quality, hallucination, JSON stability, Korean/English scoring 축이 fixture report에 분리되고 실제 benchmark PASS로 보고하지 않음 |
| LAB-053 | VLM sidecar JSONL redaction invariant | 비대상 | 필요 | 안정화 | observation JSONL에는 raw prompt, raw provider response, credential, source URL, raw frame bytes가 저장되지 않고 별도 sidecar scope만 유지 |
| LAB-054 | VLM summary search query builder | 비대상 | 필요 | 안정화 | sidecar summary token 후보가 queryTerms, matchedTerms, matchScore, eventId correlation을 산출하되 제품 검색 UI나 external rerank를 만들지 않음 |
| LAB-055 | VLM rule suggestion no-auto-apply builder | 비대상 | 필요 | 안정화 | rule suggestion 후보가 manualSaveRoute와 autoApply=false를 고정하고 `/ops/rules` 수동 저장 전 registry write를 수행하지 않음 |
| LAB-056 | VLM local runtime connection smoke | 비대상 | 필요 | 안정화 | `media-server.vlm-local-runtime-smoke-report.v1`과 `verify-v230-vlm-opt-in-operational-evidence`가 Ollama/vLLM/API-compatible loopback endpoint 연결, missing-runtime, timeout queue cleanup, invalid-output fallback을 실행하고 cloud/provider/model quality/UI/longrun PASS로 과장하지 않음 |
| LAB-057 | VLM cloud provider credential gate | 비대상 | 필요 | 안정화 | `media-server.vlm-cloud-provider-field-smoke-gate-report.v1`과 `verify-v230-vlm-opt-in-operational-evidence`가 `gemini-2.5-flash` provider 후보의 env/manual 승인, credential env-only, not-run/missing-credential/failure/pass 분리, releasePassEligible 판정을 기록하고 기본 gate PASS를 provider PASS로 과장하지 않음 |
| LAB-058 | VLM queue/backpressure stability fixture | 비대상 | 필요 | 안정화, 30분 | `media-server.vlm-queue-backpressure-fixtures.v1`이 default-off, missing-model, invalid-output, timeout, metadata fanout, Event POST dispatch case를 VLM-only failure로 판정하고 media/Event/metadata/Event POST non-blocking 경계를 확인 |
| LAB-059 | VLM evaluation result workflow fixture | 비대상 | 필요 | 안정화 | `media-server.ops.vlm-evaluation-result-workflow.v1`이 1차 선택값, fallback, 제외 사유, latency/JSON/explanation/hallucination/language 품질축, profile draft-only side-effect false invariant를 보존 |
| LAB-060 | VLM review action workflow fixture | 비대상 | 필요 | 안정화 | `media-server.vlm-review-action-workflow-fixtures.v1`이 1차 action, fallback, 제외 사유, action target, license/provenance/privacy/operation 검토, side-effect false invariant를 보존 |
| LAB-061 | VLM rule suggestion draft workflow API/fixture | 비대상 | 필요 | 안정화 | `media-server.vlm-rule-suggestion-draft-workflow.v1` API와 fixture가 V200-S13 후보를 `/ops/rules` draft-only/manual-save contract로 감싸고 sourceCandidateReport, excluded auto-apply count, no runtime/provider/schema/media side-effect를 보존 |
| LAB-062 | Runtime/model bundle RC rehearsal fixture | 비대상 | 필요 | 안정화 | `media-server.runtime-model-bundle-rc-rehearsal-report.v1`이 source-only default, RC-only no-runtime/no-model dry-run 후보, runtime/model/GPL-risk/release asset blocked 후보, hash/provenance/license/source-offer review boundary를 실제 bundle 생성 없이 보존 |
| LAB-063 | Incident text projection fixture smoke | 비대상 | 필요 | 안정화 | `verify-v250-incident-text-projection`이 C++ fixture만 사용해 EventRecord/audit/source health/alert dry-run projection과 deterministic JSON을 검증하고 model/provider/runtime dependency를 만들지 않음 |
| LAB-064 | Incident memory index fixture smoke | 비대상 | 필요 | 안정화 | `verify-v250-incident-memory-index`가 SQLite FTS5 primary, forced JSONL+BM25 fallback, fallback JSONL materialization, query parity, deterministic ordering을 C++ fixture로 검증함 |
| LAB-065 | Incident timeline graph fixture linkage | 비대상 | 필요 | 안정화 | `verify-v250-incident-timeline-graph`가 source-state → event-record → operator-action → alert-dry-run → close-state node/edge와 `auditLinkage`를 fixture/static guard로 검증하고 Event POST/WebRTC/SSE/WS/media path schema를 변경하지 않음 |
| LAB-066 | Explainable incident brief fixture guard | 비대상 | 필요 | 안정화 | `verify-v250-explainable-incident-brief`가 action/object/context/environment slot, VLM default-off, no provider dependency, no Event POST/WebRTC/SSE/WS/media path schema change를 fixture/static guard로 검증함 |
| LAB-067 | Similar incident deterministic scoring fixture | 비대상 | 필요 | 안정화 | `verify-v250-similar-incident-lookup`이 rule/scenario/source/status/action target score weights, deterministic ordering, no provider dependency, no Event POST/WebRTC/SSE/WS/media path schema change를 fixture/static guard로 검증함 |
| LAB-068 | Release-safe incident evidence bundle fixture | 비대상 | 필요 | 안정화 | `verify-v250-redacted-incident-evidence-bundle`이 release-safe manifest schema, token releaseSafe binding, raw evidence file exclusion, searchResults/timelineSummary redaction policy를 fixture/static guard로 검증함 |
| LAB-069 | V260-S01 VLM summary productization fixture/static guard | 비대상 | 필요 | 안정화 | `verify-v260-incident-memory-productization`이 VLM summary candidate wrapper schema, sourceCandidateReport 보존, `/ops/events` UI marker, command/docs/inventory wiring, client/provider/auto-rule 비범위를 정적 검증함 |
| LAB-070 | V260-S02 rule suggestion review static guard | 비대상 | 필요 | 안정화 | `verify-v260-rule-suggestion-review`이 incident-to-rule wrapper schema, matching ruleSuggestion 보존, `/ops/events` UI marker, `/ops/rules` draft-only 링크, command/docs/inventory wiring, client/provider/auto-rule 비범위를 정적 검증함 |
| LAB-071 | V260-S03 ONVIF credential gate static guard | 비대상 | 필요 | 안정화 | `verify-v260-onvif-credential-gate`가 credential binding fixture, provider 선택값, 제외 사유, `/ops/sources` marker, URL credential reject, docs/inventory/command wiring, persistent store 비범위를 정적 검증함 |
| LAB-072 | V260-S04 runtime dashboard trend static guard | 비대상 | 필요 | 안정화 | `verify-v260-runtime-dashboard-trends`가 `/ops/dashboard` trend card marker, page-session-only sample buffer, sparkline rendering, command/docs/inventory wiring, longrun/schema/media/client 비범위를 정적 검증함 |
| LAB-073 | V260-S05 cross-zone re-entry replay/static guard | 비대상 | 필요 | 안정화 | `verify-v260-scenario-cross-zone-reentry`가 ReEntryScenario source/destination 분리, EventRuleEngine parser, analysis-state A→B case, va-replay fixture, UI/docs/inventory wiring, schema/media/client 비범위를 검증함 |
| LAB-074 | V270-S01 incident triage board static guard | 비대상 | 필요 | 안정화 | `verify-v270-incident-triage-board`가 triage board wrapper schema, lane/filter/sort UI marker, priority/review/source/rule/scenario/similar/VLM 기준, command/docs/inventory wiring, client/provider/auto-action 비범위를 정적 검증함 |
| LAB-075 | V270-S02 incident decision scorecard static guard | 비대상 | 필요 | 안정화 | `verify-v270-incident-decision-scorecard`가 decision scorecard wrapper schema, deterministic priority reason chips, EventRecord/source health/similar/VLM/review age 근거, command/docs/inventory wiring, raw/provider/schema/media 비범위를 정적 검증함 |
| LAB-076 | V270-S03 operational action pack static guard | 비대상 | 필요 | 안정화 | `verify-v270-operational-action-pack`이 action pack wrapper schema, release-safe bundle/rule draft/alert dry-run/source health recheck 연결, command/docs/inventory wiring, external delivery/auto rule/schema/media 비범위를 정적 검증함 |
| LAB-077 | V270-S04 rule what-if preview static guard | 비대상 | 필요 | 안정화 | `verify-v270-rule-what-if-preview`가 rule what-if preview wrapper schema, selected incident/rule suggestion condition preview, `/ops/rules` draft-only link, command/docs/inventory wiring, full replay/auto apply/schema/media 비범위를 정적 검증함 |
| LAB-078 | V270-S05 operator outcome memory static guard | 비대상 | 필요 | 안정화 | `verify-v270-operator-outcome-memory`이 operator outcome memory wrapper schema, review state/audit action 기반 deterministic history hint, command/docs/inventory wiring, persistent write/client/schema/media 비범위를 정적 검증함 |
| LAB-079 | V280-S02 incident action readiness queue static guard | 비대상 | 필요 | 안정화 | `verify-v280-incident-action-readiness-queue`가 `/ops/api/events/reviews`의 `incidentActionReadinessQueue`, ready/blocked/not-run status, command/docs/inventory wiring, external delivery/auto write/schema/media 비범위를 정적 검증 |
| LAB-080 | V280-S03 approval-gated rule draft static guard | 비대상 | 필요 | 안정화 | `verify-v280-approval-gated-rule-draft`가 `/ops/api/events/reviews`의 `approvalGatedRuleDraftReadiness`, approval state, staged draft, validation summary, auto save/auto apply/full replay/schema/media 비범위를 정적 검증 |
| LAB-081 | V280-S04 evidence intake field readiness static guard | 비대상 | 필요 | 안정화 | `verify-v280-evidence-intake-field-readiness`가 `/ops/api/events/reviews`의 `evidenceIntakeFieldReadiness`, redacted intake, source health recheck, field smoke precondition, credential/source/raw redaction, endpoint/credential 미실행 경계를 정적 검증 |
| LAB-082 | V280-S05 runtime evidence window static guard | 비대상 | 필요 | 안정화 | `verify-v280-runtime-evidence-window`가 `/ops/api/events/reviews`의 `runtimeEvidenceWindow`, bounded runtime/source/event evidence, no longrun substitute, no persistent archive, command/docs/inventory wiring을 정적 검증 |
| LAB-083 | V300-S03 feature schema fixture | 비대상 | 필요 | 안정화 | `verify-v300-feature-schema-privacy`가 `media-server.event-feature-set.v1` fixture의 FeatureSet envelope, allowed namespace feature values, confidence/uncertainty/evidenceRef, raw prompt/response non-retention, disallowed identity feature matrix를 검증하되 VLM runtime/provider call, Search DSL, `/ops/events` UI를 만들지 않음 |
| LAB-084 | V300-S04 VLM feature queue fixture | 비대상 | 필요 | 안정화, 30분 | `verify-v300-vlm-feature-queue`와 `verify-analysis-state`가 background queue, lazy trigger, missing-runtime, queue-timeout, invalid-output outcome과 structured FeatureSet revision을 검증하되 real provider call, Search DSL, `/ops/events` UI를 만들지 않음 |
| LAB-085 | V300-S05 feature-only retention fixture | 비대상 | 필요 | 안정화 | `verify-v300-feature-only-retention`와 `verify-analysis-state`가 FeatureSet revision store, raw prompt/response rejection, reanalysis revision policy, previous revision preservation을 검증하되 Search DSL, Retention/Pin/Cleanup, `/ops/events` UI를 만들지 않음 |
| LAB-086 | V300-S06 search DSL/query convert fixture | 비대상 | 필요 | 안정화 | `verify-v300-search-dsl-query-convert`와 `verify-analysis-state`가 natural language to constrained Search DSL, strict structured output, text/tags/filter matching, identity-query rejection을 검증하되 Feature/Search Index, `/ops/events` UI, vector search를 만들지 않음 |
| LAB-087 | V300-S07 feature/search index fixture | 비대상 | 필요 | 안정화 | `verify-v300-feature-search-index`와 `verify-analysis-state`가 EventRecord, FeatureSet, EvidenceManifest, operator review state projection, latest revision selection, orphan/privacy guard, stale result guard를 검증하되 `/ops/events` UI, vector search, provider rerank를 만들지 않음 |
| LAB-088 | V300-S09 retention/pin/cleanup fixture | 비대상 | 필요 | 안정화 | `verify-v300-retention-pin-cleanup`와 `verify-analysis-state`가 7일 기본 retention, source/rule override, pinned event cleanup 제외, dry-run 후보 산출, apply lifecycle delete/de-index, audit trail을 검증하되 destructive 운영 삭제, UI 풀테스트, 30분/120분을 만들지 않음 |
| LAB-089 | V310-S07 optional vector search fixture | 비대상 | 필요 | 안정화 | `verify-v310-optional-vector-search`와 `verify-analysis-state`가 default-off embedding index, explicit opt-in, quality/dimension gate, face/identity embedding rejection, rebuild stale vector result guard를 검증하되 provider embedding call, 제품 UI, client/viewer 노출을 만들지 않음 |
| LAB-090 | V340 Step 4 staging restore validation harness | 비대상 | 필요 | 안정화 | `verify-v340-staging-restore-validation-harness`가 temporary staging runtime에서 JSON parse, duplicate sourceId, missing sourceId reference, auth store `0600`, checksum, viewer scope를 production write 없이 검증 |
| LAB-091 | V340 Step 10 real cloud/VLM provider condition gate | 비대상 | 필요 | 안정화 | `verify-v340-field-bridge-condition-gates`가 real cloud/VLM provider endpoint/credential/operator approval 조건을 field-smoke-needed/not-run으로 기록하고 fixture/local VLM PASS를 real provider PASS로 승격하지 않음을 확인 |
| LAB-092 | V350 Step 5 staging impact preview harness | 비대상 | 필요 | 안정화 | `verify-v350-staged-change-plan-impact-preview`가 command plan 후보를 before-apply impact preview와 blocker로 정적 검증하고 source/view/rule write, client notice 발송, runtime/media mutation을 수행하지 않음을 확인 |
| LAB-093 | V350 Step 11 cloud/VLM provider field evidence intake | 비대상 | 필요 | 안정화 | `verify-v350-field-evidence-intake`가 cloud/VLM provider 결과를 redacted intake/not-run 상태로만 표시하고 provider call, raw VLM prompt, raw provider response, credential material 저장을 수행하지 않음을 확인 |
| LAB-094 | V350 Step 12 default-off VLM ops explanation harness | 비대상 | 필요 | 안정화 | `verify-v350-vlm-assisted-ops-explanation`이 VLM-assisted Ops Explanation을 defaultEnabled=false, runtime/provider call 미수행, raw prompt/response 미포함 상태로 검증하고 실제 VLM/provider 실행을 PASS로 대체하지 않음을 확인 |
| LAB-095 | V360 Step 3 simulation run schema/envelope | 비대상 | 필요 | 안정화 | `verify-v360-operations-simulation-run-contract`가 simulation route family, simulation run schema, result envelope, not-run 상태를 검증하고 simulation run persist/execute 또는 provider/runtime/media 작업을 수행하지 않음을 확인 |
| LAB-096 | V360 Step 8 simulation run ledger comparison | 비대상 | 필요 | 안정화 | `verify-v360-simulation-run-ledger-comparison`이 simulation input/run/dry-run/impact/readiness fixture를 append-only ledger projection으로 조합하고 simulation run persist/execute 또는 operator note write를 수행하지 않음을 확인 |
| LAB-097 | V360 Step 10 Rule/VA what-if replay pack | 비대상 | 필요 | 안정화 | `verify-v360-rule-va-what-if-replay-pack`이 EventRecord/VA fixture와 simulation diff를 조합해 threshold/preset/scenario 후보를 비교하되 실제 replay execution, rule apply, EventRecord mutation을 수행하지 않음을 확인 |
| LAB-098 | V360 Step 11 simulation export bundle | 비대상 | 필요 | 안정화 | `verify-v360-simulation-export-bundle`이 simulation input/output, readiness blocker, handoff map refs를 redacted release-safe projection으로 조합하되 artifact export, file write, simulation execution, raw material 노출을 수행하지 않음을 확인 |
| LAB-099 | V360 Step 12 cloud/VLM simulation field evidence adapter | 비대상 | 필요 | 안정화 | `verify-v360-field-evidence-simulation-adapter`가 cloud/VLM provider 조건을 conditional/not-run simulation evidence로만 연결하고 provider call, raw VLM prompt, raw provider response, credential material 저장을 수행하지 않음을 확인 |
| LAB-100 | V360 Step 13 default-off VLM simulation explanation harness | 비대상 | 필요 | 안정화 | `verify-v360-vlm-assisted-simulation-explanation`이 VLM-assisted Simulation Explanation을 defaultEnabled=false, runtime/provider call 미수행, raw prompt/response 미포함 상태로 검증하고 실제 VLM/provider 실행을 PASS로 대체하지 않음을 확인 |
| LAB-101 | V370 Step 6 site simulation input/result envelope harness | 비대상 | 필요 | 안정화 | `verify-v370-site-simulation-input-pack`이 v3.6 simulation input summary와 result envelope를 site/source group pack에 read-only ref로 연결하되 simulation run, result persist, provider/runtime/media 작업을 수행하지 않음을 확인 |
| LAB-102 | V370 Step 7 cross-site readiness harness | 비대상 | 필요 | 안정화 | `verify-v370-cross-site-safe-apply-readiness`가 v3.6 dry-run/impact diff/safe readiness와 v3.7 site simulation input pack을 read-only readiness harness로 연결하되 safe apply, field smoke, provider/runtime/media 작업을 수행하지 않음을 확인 |
| LAB-103 | V370 Step 8 runbook template contract harness | 비대상 | 필요 | 안정화 | `verify-v370-runbook-template-contract`가 v3.5 command plan, v3.6 dry-run/readiness, v3.7 site input/readiness를 read-only runbook template contract로 연결하되 runbook instance persist, approval ticket write, provider/runtime/media 작업을 수행하지 않음을 확인 |
| LAB-104 | V370 Step 9 runbook instance ledger harness | 비대상 | 필요 | 안정화 | `verify-v370-runbook-instance-ledger`가 runbook template contract, cross-site readiness, v3.6 simulation run ledger를 read-only append-only ledger projection으로 연결하되 runbook instance persist, operator note write, approval ticket write, provider/runtime/media 작업을 수행하지 않음을 확인 |
| LAB-105 | V370 Step 10 approval ticket workflow harness | 비대상 | 필요 | 안정화 | `verify-v370-approval-ticket-workflow`가 runbook template contract, runbook instance ledger, cross-site readiness를 read-only approval ticket workflow projection으로 연결하되 approval ticket write, reviewer assignment write, approval decision persist, provider/runtime/media 작업을 수행하지 않음을 확인 |
| LAB-106 | V370 Step 13 Rule/VA what-if by site harness | 비대상 | 필요 | 안정화 | `verify-v370-rule-va-what-if-by-site`가 v3.6 dry-run/impact diff/Rule-VA replay refs와 v3.7 site projection/simulation/readiness를 read-only what-if harness로 연결하되 simulation run, rule apply, provider/runtime/media 작업을 수행하지 않음을 확인 |
| LAB-107 | V370 Step 14 Field Evidence Attachment harness | 비대상 | 필요 | 안정화 | `verify-v370-field-evidence-attachment`가 v3.4 field bridge condition gates, v3.5 field evidence intake, v3.6 field evidence simulation adapter, v3.7 runbook/approval refs를 read-only attachment harness로 연결하되 field smoke, endpoint/credential probe, provider/VLM call, runtime/media 작업을 수행하지 않음을 확인 |
| LAB-108 | V370 Step 15 Limited Safe Execution Pilot harness | 비대상 | 필요 | 안정화 | `verify-v370-limited-safe-execution-pilot`이 runbook ledger, approval ticket workflow, field evidence attachment, client notice preview refs를 approval-gated pilot harness로 연결하되 source recheck, notice queue write/send, runtime/media 작업을 수행하지 않음을 확인 |
| LAB-109 | V370 Step 16 Outcome Reconciliation harness | 비대상 | 필요 | 안정화 | `verify-v370-outcome-reconciliation`이 limited safe execution pilot, site simulation input pack, source/rule impact diff, site impact graph, client notice refs를 read-only reconciliation harness로 연결하되 pilot execution, source recheck, notice queue write/send, runtime/media 작업을 수행하지 않음을 확인 |
| LAB-110 | V370 Step 17 Export / Handoff Bundle harness | 비대상 | 필요 | 안정화 | `verify-v370-export-handoff-bundle`이 site registry projection, runbook ledger, field evidence attachment, approval workflow, outcome reconciliation refs를 redacted release-safe handoff bundle harness로 연결하되 file/artifact export, handoff persist, execution/runtime/media 작업을 수행하지 않음을 확인 |
| LAB-111 | V380 Step 2 action route boundary harness | 비대상 | 필요 | 안정화 | `verify-v380-ops-action-route-boundary`가 `/ops/api/actions/route-boundary`, future action route catalog, v3.5/v3.7 legacy projection refs를 read-only route boundary harness로 연결하되 action execution, readiness execution, source recheck, notice send, rule apply, request/approval/runbook/EventRecord/Ops audit write를 수행하지 않음을 확인 |
| LAB-112 | V380 Step 3 action capability contract harness | 비대상 | 필요 | 안정화 | `verify-v380-action-capability-contract`가 `/ops/api/actions/capability-contract`, allowed/denied action catalog, role/scope, idempotency, immutable schema boundary를 read-only capability contract harness로 연결하되 action execution, readiness execution, source recheck, notice send, rule apply, request/approval/runbook/EventRecord/Ops audit write를 수행하지 않음을 확인 |
| LAB-113 | V380 Step 4 action request ledger contract harness | 비대상 | 필요 | 안정화 | `verify-v380-action-request-ledger-contract`가 `/ops/api/actions/request-ledger`, actionRequestId/siteId/runbookId/requestedBy/status/createdAt/idempotencyKey, append-only/read-only policy를 contract harness로 연결하되 request write, action execution, readiness execution, source recheck, notice send, rule apply, request/approval/runbook/EventRecord/Ops audit write를 수행하지 않음을 확인 |
| LAB-114 | V380 Step 5 approval decision gate harness | 비대상 | 필요 | 안정화 | `verify-v380-approval-decision-gate`가 `/ops/api/actions/approval-decision-gate`, approve/hold/reject/field-needed decision state, reviewer, reason, auditRef, stale decision guard를 contract harness로 연결하되 decision write, action execution, readiness execution, source recheck, notice send, rule apply, request/approval/runbook/EventRecord/Ops audit write를 수행하지 않음을 확인 |
| LAB-115 | V380 Step 6 action readiness preflight harness | 비대상 | 필요 | 안정화 | `verify-v380-action-readiness-preflight`가 `/ops/api/actions/readiness-preflight`, capability/approval/field evidence/source health/client impact/duplicate request blocker, readiness state를 contract harness로 연결하되 readiness execution/result persist, action execution, source recheck, notice send, rule apply, request/approval/runbook/EventRecord/Ops audit write를 수행하지 않음을 확인 |
| LAB-116 | V380 Step 7 source recheck action pilot harness | 비대상 | 필요 | 안정화 | `verify-v380-source-recheck-action-pilot`가 `/ops/api/actions/source-recheck-pilot`, source health recheck request, dry execution result envelope, readiness refs, pilot blocker state를 contract harness로 연결하되 source recheck execution, source health write, action result persist, notice send, rule apply, request/approval/readiness/runbook/EventRecord/Ops audit write를 수행하지 않음을 확인 |
| LAB-117 | V380 Step 8 client notice draft queue harness | 비대상 | 필요 | 안정화 | `verify-v380-client-notice-draft-queue`가 `/ops/api/actions/client-notice-draft-queue`, viewer-safe notice draft, queue preview, delivery blocker, redaction boundary, readiness/pilot refs를 contract harness로 연결하되 client notice delivery, notice draft persist, notice queue write, viewer payload mutation, source/rule/runbook/EventRecord/Ops audit write를 수행하지 않음을 확인 |
| LAB-118 | V380 Step 9 rule draft action package harness | 비대상 | 필요 | 안정화 | `verify-v380-rule-draft-action-package`가 `/ops/api/actions/rule-draft-package`, rule threshold/scenario 후보, draft package, review checklist, apply blocker, readiness/notice refs를 contract harness로 연결하되 rule/scenario apply, rule draft persist, rule/profile registry write, source/runbook/EventRecord/Ops audit write를 수행하지 않음을 확인 |
| LAB-119 | V380 Step 12 Outcome Observer harness | 비대상 | 필요 | 안정화 | `verify-v380-outcome-observer-reconciliation`이 `/ops/api/actions/outcome-reconciliation`, readiness/candidate/observed refs, source/EventRecord/client/rule diff, no-store guard, backlog/stream verification/release records/inventory/server dispatch 연결을 확인하되 action execution과 write를 수행하지 않음을 확인 |
| LAB-120 | V380 Step 13 Action Receipt Bundle harness | 비대상 | 필요 | 안정화 | `verify-v380-action-receipt-bundle`이 `/ops/api/actions/receipt-bundle`, approval/request/readiness/candidate/outcome refs, redaction summary, handoff map, no-store guard, backlog/stream verification/release records/inventory/server dispatch 연결을 확인하되 artifact/file/handoff/action write를 수행하지 않음을 확인 |
| LAB-121 | V380 Step 14 Field Connector Evidence Package harness | 비대상 | 필요 | 안정화 | `verify-v380-field-connector-evidence-package`가 `/ops/api/actions/field-connector-evidence-package`, ONVIF/external WHEP-TURN/cloud provider connector evidence, credential/endpoint approval refs, no-store guard, backlog/stream verification/release records/inventory/server dispatch 연결을 확인하되 field smoke/endpoint/credential/provider/action/media 작업을 수행하지 않음을 확인 |
| LAB-122 | V380 Step 15 default-off action explanation harness | 비대상 | 필요 | 안정화 | `verify-v380-default-off-action-explanation`이 `/ops/api/actions/default-off-explanation`, approval/readiness/outcome/receipt/field connector refs, no-store guard, backlog/stream verification/release records/inventory/server dispatch 연결을 확인하되 VLM/provider/runtime/action/source/media 작업을 수행하지 않음을 확인 |
| LAB-123 | V390 VLM server-owned evaluation catalog binding | 비대상 | 필요 | 안정화 | `ValidateVlmEvaluationPromotion`과 `verify-v390-vlm-promotion-trust-boundary`가 동일 catalog에서 평가 API 응답과 profile canonical status/provenance를 만들고 known candidate revision/digest 및 option/model/prompt binding 성공·실패를 실제 HTTP로 확인 |
| LAB-124 | V390 Step 17 cloud/VLM provider field evidence bridge | 비대상 | 필요 | 안정화 | `verify-v390-conditional-field-ai-decisions`가 cloud/VLM provider field evidence를 approval-only minimal evidence bridge로만 분리하고 provider call, VLM prompt/response 저장, raw provider material 노출, release PASS 승격을 수행하지 않음을 확인 |
| LAB-125 | V390 Re-ID shared readiness evaluator matrix | 비대상 | 필요 | 안정화 | `InspectAppearanceModelReadiness`, `verify-v390-reid-readiness-consistency`, `verify-reid-advanced-tracking`, `verify-analysis-state`가 no-OpenSSL/no-ONNX C++ capability 2종과 실제 HTTP 10개 positive/negative case로 file/SHA/provenance/runtime gate 및 factory/API 동일 판정을 확인 |
| LAB-126 | V390 incident-to-rule provenance save/readback | 비대상 | 필요 | 안정화 | `/lab/analysis/rules/{id}` PUT/GET과 registry 저장 파일 readback에서 provenance schema, event/candidate/evaluation source, generated rule ID/save route를 보존하고 invalid/mismatched provenance를 no-write로 거부하는지 확인 |

## I. Safety, Boundary, Invariant Contract

| ID | 기능 | UI 필요 | 테스트 필요 | 테스트 영역 | PASS 기준 |
| --- | --- | --- | --- | --- | --- |
| SAFE-001 | Event POST payload schema 유지 | 비대상 | 필요 | 안정화 | payload field/type 호환과 freeze baseline SHA-256 유지 |
| SAFE-002 | WebRTC DataChannel schema 유지 | 비대상 | 필요 | 안정화 | 기존 client metadata consumer 호환과 freeze baseline 유지 |
| SAFE-003 | SSE metadata schema 유지 | 비대상 | 필요 | 안정화 | SSE event/schema 호환과 freeze baseline 유지 |
| SAFE-004 | WS metadata schema 유지 | 비대상 | 필요 | 안정화 | WS payload/schema 호환과 freeze baseline 유지 |
| SAFE-005 | 기존 Intrusion event type 유지 | 비대상 | 필요 | 안정화 | existing event type string 유지 |
| SAFE-006 | 기존 LineCrossing event type 유지 | 비대상 | 필요 | 안정화 | existing event type string 유지 |
| SAFE-007 | scenario 판단 로직 유지 | 비대상 | 필요 | 안정화 | replay/scenario fixture 결과 유지 |
| SAFE-008 | RTSP media path 유지 | 비대상 | 필요 | 안정화, 30분 | RTSP playback path 회귀 없음 |
| SAFE-009 | WebRTC media path 유지 | 비대상 | 필요 | 안정화, 30분 | WebRTC playback path 회귀 없음 |
| SAFE-010 | SourceRegistry API 계약 유지 | 비대상 | 필요 | 안정화 | registry schema/semantics 호환과 freeze baseline 유지 |
| SAFE-011 | PublishedView API 계약 유지 | 비대상 | 필요 | 안정화 | view schema/semantics 호환과 freeze baseline 유지 |
| SAFE-012 | Rule/Profile 저장 payload 계약 유지 | 비대상 | 필요 | 안정화 | 저장 payload/schema 호환과 freeze baseline 유지 |
| SAFE-013 | `vaRule=<id>` 호출 정책 유지 | 비대상 | 필요 | 안정화 | allowed rule/session policy 유지 |
| SAFE-014 | media pipeline non-blocking 정책 | 비대상 | 필요 | 안정화, 30분, 120분 | VA/metadata 실패가 media path를 막지 않음 |
| SAFE-015 | lab 개발 UI 제품 화면 embed 금지 | 필요 | 필요 | 안정화, UI | ops/client 제품 화면에 lab editor가 없음 |
| SAFE-016 | undefined route 404 처리 | 간접 | 필요 | 안정화, UI | 정의하지 않은 route가 404 처리됨 |
| SAFE-017 | 구 `/lab` 제품 UI route 404 처리 | 간접 | 필요 | 안정화, UI | `/lab` 구 UI route가 제품 UI로 열리지 않음 |
| SAFE-018 | client/viewer debug 정보 비노출 | 필요 | 필요 | 안정화, UI | client 화면/API에 debug/source/raw 정보 없음 |
| SAFE-019 | auth material 비노출 | 필요 | 필요 | 안정화, UI | password/token/session material이 artifact/UI/API에 없음 |
| SAFE-020 | 운영 UI와 client UI 권한 경계 분리 | 필요 | 필요 | 안정화, UI | ops/client nav, route, action guard가 role별로 분리 |
| SAFE-021 | UI blocking dialog policy | 필요 | 필요 | 안정화, UI | `verify-ui-blocking-dialog-policy`가 native alert/confirm/prompt와 blocking beforeunload 금지, allowlisted read-only dialog, 제품 화면 안 2회 확인 흐름만 허용하는 정책을 확인 |
| SAFE-022 | VLM 설치/연결 UI scope gate | 비대상 | 필요 | 안정화 | `verify-vlm-install-connection-scope-gate`가 Ops-only S04 UI 준비 허용, profile 저장/VLM runtime 호출/sidecar 저장/cloud provider API 호출/schema/media path 변경 금지, viewer/client 비노출 경계를 확인 |
| SAFE-023 | VLM profile 저장 scope gate | 비대상 | 필요 | 안정화 | `verify-vlm-profile-storage`가 S05 profile 저장만 허용하고 VLM runtime 호출, sidecar 저장, cloud provider API 호출, credential/prompt/raw response/source URL 저장, Event/WebRTC/SSE/WS schema와 media path 변경을 금지 |
| SAFE-024 | VLM Privacy/전송 guard | 필요 | 필요 | 안정화, UI | `verify-vlm-privacy-transfer-guard`와 Ops/Client UI leak guard가 cloud 외부 전송 경고, provider logging/retention accepted review, credential/prompt/raw response/source URL/raw frame bytes 비노출을 확인 |
| SAFE-025 | VLM default-off / no runtime auto-start | 비대상 | 필요 | 안정화 | `verify-vlm-runtime-opt-in-contract`와 `verify-v230-vlm-opt-in-operational-evidence`가 VLM profile이나 recommendation이 있어도 `defaultEnabled=false`, runtime call, queue start, provider API call이 자동으로 발생하지 않음을 확인 |
| SAFE-026 | VLM model/runtime bundle 금지 | 비대상 | 필요 | 안정화 | Qwen/Gemini/Gemma 등 model weight, GGUF/safetensors/ckpt, runtime package, credential, download token이 repo/release/bundle에 포함되지 않음 |
| SAFE-027 | VLM cloud external transfer opt-in 필수 | 비대상 | 필요 | 안정화 | cloud 후보는 privacy mode와 외부 전송 경고, provider logging/retention review, runtimeContract `cloud-provider`/`providerFieldSmokeRequired=true`, `verify-v230-vlm-opt-in-operational-evidence`의 provider not-run/releasePassEligible=false 경계가 충족되기 전 전송 가능 상태가 되지 않음 |
| SAFE-028 | VLM prompt/raw response/credential/source redaction | 필요 | 필요 | 안정화, UI | profile, sidecar, Ops review, debug details, viewer/client, Event POST/WebRTC/SSE/WS payload에 prompt/raw response/credential/source URL/raw frame bytes가 노출되지 않음 |
| SAFE-029 | VLM sidecar와 외부 event/metadata 분리 | 비대상 | 필요 | 안정화 | VLMObservation, summary search, rule suggestion 결과는 sidecar/candidate contract에만 있고 `verify-v230-vlm-opt-in-operational-evidence` 기준으로 Sidecar/EventRecord/API schema, Event POST, WebRTC DataChannel, SSE/WS metadata에 섞이지 않음 |
| SAFE-030 | VLM 자동 rule/profile 적용 금지 | 비대상 | 필요 | 안정화 | rule suggestion 후보가 있어도 Rule/Profile registry write, auto apply, viewer/client suggestion 노출이 발생하지 않음 |
| SAFE-031 | VLM viewer/client 비노출 | 필요 | 필요 | 안정화, UI | viewer/client route/nav/API/UI에 VLM model, prompt, raw response, provider, internal review card, source/debug JSON이 노출되지 않음 |
| SAFE-032 | VLM queue/media path non-blocking | 비대상 | 필요 | 안정화 | VLM disabled/missing-model/invalid-output/timeout 상태가 RTSP/WebRTC media path, VA metadata, Event POST dispatch 실패로 전파되지 않음 |
| SAFE-033 | VLM Ops-only debug details boundary | 필요 | 필요 | 안정화, UI | VLM diagnostic JSON과 dry-run raw details는 Ops debug details 접힘 영역 안에만 있으며 제품 client 화면과 public evidence에는 노출되지 않음 |
| SAFE-034 | VLM local runtime smoke side-effect boundary | 비대상 | 필요 | 안정화 | `verify-vlm-local-runtime-smoke`와 `verify-v230-vlm-opt-in-operational-evidence`가 local runtime request/response/timeout cleanup을 실행하되 credential/prompt/raw runtime response/source URL/raw frame bytes 저장, sidecar write, Event POST/WebRTC/SSE/WS schema 변경, RTSP/WebRTC media path 변경, viewer/client 노출을 만들지 않음 |
| SAFE-035 | VLM cloud provider credential/redaction boundary | 비대상 | 필요 | 안정화 | `verify-vlm-cloud-provider-field-smoke-gate`와 `verify-v230-vlm-opt-in-operational-evidence`가 credential material, raw prompt, raw provider response, source URL, raw frame bytes를 report/profile/sidecar/Event POST/WebRTC/SSE/WS/client에 저장하지 않고, provider call 미실행은 PASS가 아님, 미실행/실패를 release PASS로 기록하지 않음 |
| SAFE-036 | VLM queue/backpressure non-blocking stability | 비대상 | 필요 | 안정화, 30분 | `verify-vlm-queue-backpressure-stability`와 VA/Event/metadata verifier 묶음이 VLM disabled/missing-model/invalid-output/timeout 상태가 RTSP/WebRTC media path, EventRecord, metadata fanout, Event POST dispatch를 block하지 않고 payload/schema를 바꾸지 않음을 확인 |
| SAFE-037 | VLM review action external schema boundary | 비대상 | 필요 | 안정화 | VLM review action은 Ops review JSONL/audit에만 저장되고 EventRecord, Event POST, WebRTC DataChannel, SSE/WS metadata, RTSP/WebRTC media path, client/viewer, sidecar에 action field나 raw note를 노출하지 않음 |
| SAFE-038 | VLM rule suggestion draft no-auto-save boundary | 필요 | 필요 | 안정화, UI | `/ops/rules` draft 적용은 이벤트 템플릿 form field만 채우며 기존 저장 버튼 수동 조작 전 Rule/Profile registry write, automatic apply, EventRecord/Event POST/WebRTC/SSE/WS schema 변경, media path 변경, client/viewer 노출을 만들지 않음 |
| SAFE-039 | External TURN/WHEP credential and endpoint redaction boundary | 비대상 | 필요 | 안정화 | V230-S04 `verify-v230-conditional-field-evidence`와 `verify-external-turn-whep-field-gate`가 TURN credential material, raw TURN server, raw WHEP URL, raw ICE candidate, source URL을 report/profile/Event POST/WebRTC/SSE/WS/client에 저장하지 않고, 미실행/실패/credential-only PASS를 기본 release PASS로 기록하지 않음 |
| SAFE-040 | Runtime/model bundle release asset prohibition | 비대상 | 필요 | 안정화 | `verify-runtime-model-bundle-rc-rehearsal`과 bundle policy가 ONNX Runtime package, FFmpeg/GStreamer GPL-risk runtime, YOLO/Re-ID/VLM model binary, download token, binary/runtime/model release asset 업로드를 기본 release에서 차단하고 source-only default를 유지 |
| SAFE-041 | V240-S02 EventRecord/Event POST incident workflow boundary | 필요 | 필요 | 안정화, UI | incident/action workflow는 Ops review JSONL와 `/ops/api/audit`에만 저장되고 EventRecord storage, Event POST payload, WebRTC DataChannel, SSE/WS metadata, RTSP/WebRTC media path, client/viewer에 incident/action field나 raw note를 노출하지 않음 |
| SAFE-042 | V240-S03 alert dry-run external delivery boundary | 필요 | 필요 | 안정화, UI | alert dry-run은 payload preview와 delivery attempt log만 생성하고 webhook/email/slack 외부 전송, Event POST payload 변경, EventRecord/metadata/media path 변경, endpoint secret/client-viewer 노출을 만들지 않음 |
| SAFE-043 | V250-S01 incident projection redaction boundary | 비대상 | 필요 | 안정화 | projection JSON/searchable text가 source URL, Developer URL, raw JSON/debugCounters/BBox diagnostics, auth material, model/provider internals를 저장하지 않고 EventRecord/Event POST/WebRTC/SSE/WS/media path schema를 변경하지 않음 |
| SAFE-044 | V250-S02 incident memory index dependency boundary | 비대상 | 필요 | 안정화 | local incident memory index가 external embedding/model/provider credential/runtime call을 만들지 않고 EventRecord/Event POST/WebRTC/SSE/WS/media path schema를 변경하지 않으며 SQLite unavailable 시 JSONL+BM25 fallback으로 제한됨 |
| SAFE-045 | V250-S03 incident search UI redaction boundary | 필요 | 필요 | 안정화, UI | `/ops/events` semantic search는 Ops-only review response의 redacted projection/highlight만 표시하고 source URL, Developer URL, raw JSON/debugCounters/BBox diagnostics, auth/model/provider material, Event POST/WebRTC/SSE/WS/media path schema를 변경하지 않음 |
| SAFE-046 | V250-S04 incident timeline graph boundary | 필요 | 필요 | 안정화, UI | incident timeline graph는 Ops-only node/edge summary와 audit linkage만 표시하고 source URL, Developer URL, raw JSON/debugCounters/BBox diagnostics, auth/model/provider material, Event POST/WebRTC/SSE/WS/media path schema를 변경하지 않음 |
| SAFE-047 | V250-S05 explainable incident brief boundary | 필요 | 필요 | 안정화, UI | explainable incident brief는 redacted slot summary와 VLM default-off/provider opt-in guard만 표시하고 source URL, Developer URL, raw JSON/debugCounters/BBox diagnostics, auth/model/provider material, Event POST/WebRTC/SSE/WS/media path schema를 변경하지 않음 |
| SAFE-048 | V250-S06 similar incident lookup boundary | 필요 | 필요 | 안정화, UI | similar incident lookup은 rule/scenario/source/status/action target 기반 score와 explanation term만 표시하고 source URL, Developer URL, raw JSON/debugCounters/BBox diagnostics, auth/model/provider material, Event POST/WebRTC/SSE/WS/media path schema를 변경하지 않음 |
| SAFE-049 | V250-S07 client-safe incident digest boundary | 필요 | 필요 | 안정화, UI | client-safe incident digest는 viewer-safe summaryText/severity/event type/status/time만 표시하고 source locator, raw evidence, debug material, provider material, Event POST/WebRTC/SSE/WS/media path schema를 변경하지 않음 |
| SAFE-050 | V250-S08 redacted incident evidence bundle boundary | 필요 | 필요 | 안정화, UI | release-safe incident evidence bundle은 manifest/searchResults/timelineSummary/redactionPolicy만 포함하고 snapshot/clip raw evidence, source URL, credential, debug material, provider material, Event POST/WebRTC/SSE/WS/media path schema를 변경하지 않음 |
| SAFE-051 | V250-S09 릴리즈 준비 경계 | 비대상 | 필요 | 안정화 | owner decomposition/release readiness gate는 Event POST/WebRTC/SSE/WS/RTSP/WebRTC media path/Auth/Rule/Profile payload schema를 바꾸지 않고 UI 풀테스트/30분/120분/published metadata/tag/push/GitHub Release 미실행을 PASS로 승격하지 않음 |
| SAFE-052 | V260-S01 VLM summary candidate productization boundary | 필요 | 필요 | 안정화, UI | `/ops/events` VLM summary candidate review는 Ops-only manual review wrapper만 추가하고 viewer/client route, EventRecord/Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path, runtime VLM 호출, cloud provider 호출, 자동 Rule/Profile 적용을 만들지 않음 |
| SAFE-053 | V260-S02 incident-to-rule draft-only boundary | 필요 | 필요 | 안정화, UI | `/ops/events` incident-to-rule card는 matching rule suggestion을 표시하고 `/ops/rules` draft workflow로만 연결하며 Rule/Profile registry write, auto apply, client/viewer 노출, provider 호출, EventRecord/Event POST/WebRTC/SSE/WS/media path schema 변경을 만들지 않음 |
| SAFE-054 | V260-S03 ONVIF credential redaction boundary | 필요 | 필요 | 안정화, UI | ONVIF credential gate는 primary `none` provider와 fixture fallback만 허용하고 URL credential, credentialRef 원문, username/password/auth header/SOAP security header, SourceRegistry/PublishedView/client secret 노출, Event POST/WebRTC/SSE/WS/media path schema 변경을 만들지 않음 |
| SAFE-055 | V260-S04 runtime trend storage/schema boundary | 필요 | 필요 | 안정화, UI | runtime trend card는 현재 browser page session의 sample만 사용하고 localStorage/sessionStorage/indexedDB/server trend API, 장기 녹화, Event POST/WebRTC/SSE/WS schema 변경, RTSP/WebRTC media path 변경, client/viewer exposure를 만들지 않음 |
| SAFE-056 | V260-S05 scenario schema/media boundary | 필요 | 필요 | 안정화, UI | cross-zone re-entry 후보는 저장 rule scenario payload의 기존 field만 사용하고 새 event type, Event POST/WebRTC/SSE/WS schema 변경, RTSP/WebRTC media path 변경, client/viewer exposure를 만들지 않음 |
| SAFE-057 | V260-S06 릴리즈 준비 경계 | 비대상 | 필요 | 안정화 | release readiness gate는 UI 풀테스트 직접 조작, 30분/120분, `verify-release-metadata --published`, tag/push/GitHub Release, PR merge/main sync/후속 브랜치 생성을 local verifier PASS로 승격하지 않음 |
| SAFE-058 | V270-S01 incident triage board boundary | 필요 | 필요 | 안정화, UI | Incident Triage Board는 `/ops/events` Ops-only view model/UI만 추가하고 viewer/client route, EventRecord/Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path, runtime VLM 호출, cloud provider 호출, 자동 조치 적용을 만들지 않음 |
| SAFE-059 | V270-S02 decision scorecard boundary | 필요 | 필요 | 안정화, UI | Decision scorecard는 `/ops/events` Ops-only deterministic reason summary만 추가하고 provider 호출, raw JSON/source URL 표시, viewer/client route, EventRecord/Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path 변경을 만들지 않음 |
| SAFE-060 | V270-S03 operational action pack boundary | 필요 | 필요 | 안정화, UI | Operational Action Pack은 기존 수동 workflow link만 `/ops/events`에 표시하고 외부 실제 alert 발송, 자동 rule registry write, source registry write, viewer/client route, EventRecord/Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path 변경을 만들지 않음 |
| SAFE-061 | V270-S04 rule what-if preview boundary | 필요 | 필요 | 안정화, UI | Rule What-if Preview는 selected incident/EventRecord와 rule suggestion 후보의 저장 전 condition preview만 `/ops/events`와 `/ops/rules` draft context에 표시하고 full replay engine, 자동 rule/profile 저장, 자동 적용, viewer/client route, EventRecord/Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path 변경을 만들지 않음 |
| SAFE-062 | V270-S05 operator outcome memory boundary | 필요 | 필요 | 안정화, UI | Operator Outcome Memory는 기존 Ops review JSONL와 audit action reference만 읽어 accept/dismiss/review-needed history hint를 표시하고 새 persistent outcome store, 자동 학습/적용, viewer/client route, EventRecord/Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path 변경을 만들지 않음 |
| SAFE-063 | V270-S06 릴리즈 준비 경계 | 비대상 | 필요 | 안정화 | `verify-v270-owner-release-readiness`는 v2.7.0 S01~S05 feature inventory, manual UI criteria, release policy/evidence, close-out dry-run companion command를 연결하되 UI 풀테스트 직접 조작, 30분/120분, `verify-release-metadata --published`, tag/push/GitHub Release, PR merge/main sync/후속 브랜치 생성을 local verifier PASS로 승격하지 않음 |
| SAFE-064 | V280-S00/S01 2.x runway and source-of-truth boundary | 비대상 | 필요 | 안정화 | source `2.8.0`, latest published `v2.7.0`, 2.x는 `2.8.0`/`2.9.0`까지만 유지, `3.0.0` major-change line을 분리하되 3.0 설계 완료나 publish/tag evidence로 승격하지 않음 |
| SAFE-065 | V280-S02 incident action readiness queue boundary | 필요 | 필요 | 안정화, UI | readiness queue는 Ops-only 준비 상태만 표시하고 외부 실제 발송, 자동 action write, EventRecord/Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path, client/viewer 노출을 만들지 않음 |
| SAFE-066 | V280-S03 approval-gated rule draft boundary | 필요 | 필요 | 안정화, UI | staged rule draft readiness는 수동 approval 전 Rule/Profile registry write, 자동 저장, 자동 적용, full replay, EventRecord/Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path 변경을 만들지 않음 |
| SAFE-067 | V280-S04 evidence intake field readiness boundary | 필요 | 필요 | 안정화, UI | evidence intake와 field readiness는 redacted 준비 상태만 표시하고 endpoint/credential 없는 field PASS, credential/source/raw/debug/provider material 노출, Event POST/WebRTC/SSE/WS/media path 변경을 만들지 않음 |
| SAFE-068 | V280-S05 runtime evidence window boundary | 필요 | 필요 | 안정화, UI | runtime evidence window는 bounded Ops-only summary이며 장기 녹화, persistent archive, 30분/120분 PASS, Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path, client/viewer 노출을 만들지 않음 |
| SAFE-069 | V280-S06 client-safe follow-up digest boundary | 필요 | 필요 | 안정화, UI | client follow-up digest는 viewer-safe status/severity/time만 표시하고 source URL, raw evidence, debug material, provider material, rule editor/action controls를 노출하지 않음 |
| SAFE-070 | V280-S07 릴리즈 준비 경계 | 비대상 | 필요 | 안정화 | `verify-v280-owner-release-readiness`는 v2.8.0 feature inventory, manual UI criteria, release policy/evidence, close-out dry-run companion command를 연결하되 UI 풀테스트 직접 조작, 30분/120분, `verify-release-metadata --published`, tag/push/GitHub Release, PR merge/main sync/후속 브랜치 생성을 local verifier PASS로 승격하지 않음 |
| SAFE-071 | V290-S00 source-of-truth boundary | 비대상 | 필요 | 안정화 | source `2.9.0`, latest published `v2.8.0`, current roadmap `v2.9.0 Final 2.x Closure & Compatibility Baseline`을 분리 정렬하되 published metadata, tag/push/GitHub Release, UI 풀테스트, 30분/120분 PASS로 승격하지 않음 |
| SAFE-072 | V290-S01 2.x final contract freeze boundary | 비대상 | 필요 | 안정화 | `verify-v290-final-contract-freeze`가 Event POST/WebRTC/SSE/WS metadata, RTSP/WebRTC media path, Auth/Role/Scope, Rule/Profile payload의 2.x freeze 문서와 freeze-baseline hash 연결을 확인하되 runtime smoke, UI 풀테스트, 30분/120분, published metadata PASS로 승격하지 않음 |
| SAFE-073 | V290-S02 v2.8 기능군 회귀 묶음 boundary | 비대상 | 필요 | 안정화 | `verify-v290-v28-regression-bundle`이 v2.8 S02~S06 verifier를 v2.9 source tree에서 재실행하되 v2.8 완료 evidence 재사용, UI 직접 조작 PASS, 30분/120분, published metadata PASS로 승격하지 않음 |
| SAFE-074 | V290-S03 2.x compatibility baseline boundary | 비대상 | 필요 | 안정화 | `verify-v290-2x-compatibility-baseline`이 v2.5~v2.8 핵심 verifier와 v2.9 S01/S02 gate를 현재 source tree에서 재실행하되 각 하위 verifier 실행 범위만 PASS로 기록하고 UI/30분/120분/published metadata PASS로 승격하지 않음 |
| SAFE-075 | V290-S04 release test records enforcement boundary | 비대상 | 필요 | 안정화 | `verify-v290-release-test-records-enforcement`가 현행 기록 정책과 명시한 결과표의 pass/fail, 미실행/제외 분리, 임시 경로의 final evidence 금지, summary-only 금지, 원본 불변 및 cleanup/token 기록 경계를 확인. 입력 없는 정책 검사나 결과 구조 검사를 실제 UI/30분/120분/published metadata PASS로 대체하지 않음 |
| SAFE-076 | V290-S05 UI fulltest criteria freeze boundary | 비대상 | 필요 | 안정화 | `verify-v290-ui-fulltest-criteria-freeze`가 현행 route/control/action/role/viewport/theme·Policy v4와 raw JSON/API-only/static smoke/screenshot-only 비승격을 확인. 실제 자동화는 Policy v4 적격 판정이 별도 필요하며 이 정의 검사는 실제 UI PASS가 아님 |
| SAFE-077 | V290-S06 release evidence hygiene boundary | 비대상 | 필요 | 안정화 | `verify-v290-release-evidence-hygiene`가 현행 기록 정책, 기능 정의, script inventory 명령, 실제 UI 기준 연결과 PASS/FAIL vs 미실행/제외/manual-not-run/미확인 경계를 확인하되 실제 UI 풀테스트, 30분/120분, published metadata, tag/push/GitHub Release PASS로 대체하지 않음 |
| SAFE-078 | V290-S07 public docs/assets refresh boundary | 비대상 | 필요 | 안정화 | `verify-v290-public-docs-assets-refresh`가 README/README.en/docs index/UI guide/docs asset policy/release-version policy와 managed asset set을 확인하되 대표 이미지 직접 재캡처, 직접 브라우저 검수 PASS, UI 풀테스트, 30분/120분, published metadata, tag/push/GitHub Release PASS로 대체하지 않음 |
| SAFE-079 | V290-S08 final stabilization run boundary | 비대상 | 필요 | 안정화 | `verify-v290-final-stabilization-run`가 build/auth/Ops-Client UI/rule/event/metadata/media-schema/docs-inventory 안정화 실행 기록과 미실행 경계를 확인하되 UI 풀테스트 직접 조작, 30분/120분 longrun, published metadata, field smoke, tag/push/GitHub Release PASS로 대체하지 않음 |
| SAFE-080 | V290-S09 owner release readiness boundary | 비대상 | 필요 | 안정화 | `verify-v290-owner-release-readiness`가 v2.9.0 local readiness, release close-out dry-run, evidence/records/policy 연결을 확인하되 UI 풀테스트 직접 조작, 30분/120분 longrun, `verify-release-metadata --published`, PR/main/tag/GitHub Release, field smoke PASS로 대체하지 않음 |
| SAFE-081 | V300-S00 v3.0 baseline boundary | 비대상 | 필요 | 안정화 | `verify-v300-entry-baseline`가 과거 회귀 입력의 source `3.0.0`, latest published `v3.0.0`, 당시 선택 roadmap `v3.0.0 Event Evidence Search MVP`, 1차 선택값/fallback/제외 대상, 출처 명시 회귀 입력, inventory 연결과 현행 VERSION/CMake/공개 문서 정합성을 확인하되 Event Evidence Contract, frame bundle, feature schema, search UI, UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release PASS로 대체하지 않음 |
| SAFE-082 | V300-S01 evidence contract boundary | 비대상 | 필요 | 안정화 | `verify-v300-event-evidence-contract`가 EvidenceManifest, FrameRef, 7일 retention, pin cleanup 제외, raw prompt/response non-retention, identity feature 금지, non-VMS boundary를 확인하되 frame extraction, encoded clip/playback, VMS archive API, Search DSL, `/ops/events` UI, UI 풀테스트, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-083 | V310-S02 encoded clip non-VMS boundary | 비대상 | 필요 | 안정화 | `verify-analysis-state`가 WebM/VP8 encoded clip artifact와 queue/status manifest의 bounded short segment, `continuousRecording=false`, `archiveApi=false`, partial cleanup 기록을 확인하되 24/7 recording, VMS/NVR archive API, replay UI, client viewer exposure, Event POST/WebRTC/SSE/WS schema 변경, RTSP/WebRTC media path 변경 evidence로 쓰지 않음 |
| SAFE-084 | V300-S02 frame bundle boundary | 비대상 | 필요 | 안정화 | `verify-analysis-state`가 V300-S02 EvidenceManifest와 frame bundle manifest의 eventFrame 필수, representativeImage selection 경계, bboxCrop reference, pre/event/post FrameRef, raw prompt/response non-retention, identity feature 금지, VMS/NVR archive API 금지, encoded clip/playback 비승격 경계를 확인하되 Search DSL, `/ops/events` UI, UI 풀테스트, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-085 | V300-S03 privacy and identity boundary | 비대상 | 필요 | 안정화 | `verify-v300-feature-schema-privacy`가 FeatureSet privacy guard에서 raw LLM/VLM prompt, raw provider response, face recognition, watchlist, face embedding, person/account identity, license plate searchable identity를 금지하고 EventRecord/Event POST/WebRTC/SSE/WS/media path 변경 없음과 UI/longrun/published 비승격 경계를 확인함 |
| SAFE-086 | V300-S04 VLM feature queue isolation boundary | 비대상 | 필요 | 안정화, 30분 | `verify-v300-vlm-feature-queue`가 missing-runtime, queue-timeout, invalid-output을 VLM-only failure로 닫고 media path, EventRecord, metadata fanout, Event POST dispatch, Event POST/WebRTC/SSE/WS schema, raw prompt/response retention으로 전파하지 않음을 확인함 |
| SAFE-087 | V300-S05 raw prompt/response non-retention boundary | 비대상 | 필요 | 안정화 | `verify-v300-feature-only-retention`가 raw prompt, raw provider response, provider request body, credential, source URL, raw frame bytes를 durable FeatureSet retention에서 거부하고 provider replay, Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path 변경으로 전파하지 않음을 확인함 |
| SAFE-088 | V300-S06 query convert privacy and boundary | 비대상 | 필요 | 안정화 | `verify-v300-search-dsl-query-convert`가 query conversion 중 raw prompt/raw provider response를 보존하지 않고 runtime provider call, vector search, Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path 변경으로 전파하지 않으며 identity/watchlist query를 거부함 |
| SAFE-089 | V300-S07 search index privacy and boundary | 비대상 | 필요 | 안정화 | `verify-v300-feature-search-index`가 Feature/Search Index projection 중 raw prompt/raw provider response, identity feature, provider call, vector search, Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path 변경, viewer/client 노출을 만들지 않음을 확인함 |
| SAFE-090 | V300-S08 Ops Events UI boundary | 비대상 | 필요 | 안정화 | `verify-v300-ops-events-ui`가 `/ops/events` UI shell/view model/script/CSS와 Ops-only redaction boundary를 확인하되 UI 풀테스트 직접 조작, 30분/120분, Retention/Pin/Cleanup lifecycle delete/dry-run/audit, Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path 변경 evidence로 쓰지 않음 |
| SAFE-091 | V300-S09 retention cleanup boundary | 비대상 | 필요 | 안정화 | `verify-v300-retention-pin-cleanup`가 cleanup plan에서 EventRecord, EvidenceManifest, FeatureSet revision, SearchIndex entry를 일관되게 삭제/de-index 대상으로 묶고 pinned event를 자동 cleanup에서 제외하며 Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path, viewer/client 노출을 만들지 않음을 확인함 |
| SAFE-092 | V300-S10 stabilization/release readiness boundary | 비대상 | 필요 | 안정화 | `verify-v300-stabilization-release-readiness`가 현행 릴리즈 metadata·서명·UI/검증 정책의 누락·완화를 거부하며 UI 풀테스트 직접 조작, 30분/120분, published metadata, release action PASS로 대체하지 않음을 확인함 |
| SAFE-093 | V310-S00 v3.1 baseline boundary | 비대상 | 필요 | 안정화 | `verify-v310-entry-baseline`가 과거 회귀 입력의 source `3.1.0`, latest published `v3.1.0`, 당시 선택 roadmap `v3.1.0 Encoded Event Clip and Safe Sharing Expansion`, 1차 선택값/fallback/제외 대상, license/provenance/privacy/운영 제약, 출처 명시 회귀 입력, inventory 연결과 현행 VERSION/CMake/공개 문서 정합성을 확인하되 encoded clip contract/pipeline/replay UI/client digest/scoped API/operator correction/vector search/export hardening, UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release PASS로 대체하지 않음 |
| SAFE-094 | V310-S01 encoded clip contract boundary | 비대상 | 필요 | 안정화 | `verify-v310-event-clip-contract`가 EncodedClipManifest, MP4/WebM format, FrameRef/PTS mapping, evidence links, 7일 retention, raw prompt/response non-retention, identity feature 금지, non-VMS boundary를 확인하되 encoder generation, replay UI, cleanup execution, client digest, scoped API, UI 풀테스트, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-095 | V310-S03 replay timeline UI boundary | 비대상 | 필요 | 안정화 | `verify-v310-replay-timeline-ui`가 `/ops/events` replayTimeline view model/UI shell/script/CSS에서 Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, viewer/client exposure, source URL/raw JSON/debug material을 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, client digest, scoped API, cleanup execution, published metadata PASS로 대체하지 않음 |
| SAFE-096 | V310-S04 client-safe event digest boundary | 비대상 | 필요 | 안정화 | `verify-v310-client-safe-event-digest`가 `/client/api/views/{id}/events`와 client live/dashboard/events에 viewer-safe digest만 추가하고 Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Auth/Role/Scope, Rule/Profile payload, source URL/raw JSON/debug/provider/feature provenance/encoded clip path 노출을 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, scoped API, cleanup execution, published metadata PASS로 대체하지 않음 |
| SAFE-097 | V310-S05 scoped integrator search redaction boundary | 비대상 | 필요 | 안정화 | `verify-v310-scoped-integrator-search-api`가 integrator-only search API에서 Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, source URL/raw JSON/debug/provider/feature provenance/internal evidence/encoded clip path 노출을 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, cleanup execution, vector search, published metadata PASS로 대체하지 않음 |
| SAFE-098 | V310-S06 operator correction boundary | 필요 | 필요 | 안정화, UI | `verify-v310-operator-feature-correction`가 operator correction/alias/reanalysis request가 Ops review state와 audit에만 저장되고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, client/viewer exposure, runtime provider replay, vector search를 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, cleanup execution, published metadata PASS로 대체하지 않음 |
| SAFE-099 | V310-S08 retention/export boundary | 비대상 | 필요 | 안정화 | `verify-v310-retention-export-hardening`이 release-safe export bundle에서 encoded clip media/path/material, source URL, raw evidence, provider/debug material을 제외하고 signed token expiry와 `export-bundle` audit coverage를 확인하되 UI 풀테스트 직접 조작, 30분/120분, vector search, destructive operational cleanup, published metadata PASS로 대체하지 않음 |
| SAFE-100 | V310-S07 optional vector search boundary | 비대상 | 필요 | 안정화 | `verify-v310-optional-vector-search`가 optional vector index/search를 기본 off로 유지하고 명시 opt-in에서도 raw prompt/raw provider response/runtime provider call/face embedding/identity embedding/Event POST/WebRTC/SSE/WS schema/RTSP-WebRTC media path/client-viewer 노출을 만들지 않음을 확인하되 provider embedding calls, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-101 | V310-S09 stabilization/release readiness boundary | 비대상 | 필요 | 안정화 | 현행 릴리즈 metadata·서명 정책·UI 증거 적격·검증 안내의 누락/완화를 거부한다. `verify-v310-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| SAFE-102 | V320 Step 1 v3.2 baseline boundary | 비대상 | 필요 | 안정화 | `verify-v320-entry-baseline`가 과거 회귀 입력의 source `3.2.0`, latest published `v3.2.0`, 당시 선택 roadmap `v3.2.0 Operations Resolution Workspace`, 1차 선택값/fallback/제외 대상, license/provenance/privacy/운영 제약, 출처 명시 회귀 입력, inventory 연결과 현행 VERSION/CMake/공개 문서 정합성을 확인하되 resolution state contract/unified workspace/evidence quality/source reliability/AI review/operator flow/action checklist/client digest/search metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release PASS로 대체하지 않음 |
| SAFE-103 | V320 Step 2 resolution boundary | 비대상 | 필요 | 안정화 | `verify-v320-resolution-state-contract`가 resolution state contract가 Ops review state/audit에만 저장되고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata, RTSP/WebRTC media path, Rule/Profile payload, client/viewer exposure, operator assignment flow, search/metrics를 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-104 | V320 Step 3 unified workspace boundary | 필요 | 필요 | 안정화, UI | `verify-v320-unified-ops-events-workspace`가 `/ops/events`의 unifiedResolutionWorkspace UI/view model/script/CSS에서 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client exposure, source URL/raw JSON/debug material을 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, evidence quality, source reliability, AI review quality, operator assignment flow, client digest, search/metrics, published metadata PASS로 대체하지 않음 |
| SAFE-105 | V320 Step 4 evidence quality boundary | 필요 | 필요 | 안정화, UI | `verify-v320-evidence-quality-layer`가 evidenceQuality layer가 EventRecord evidence refs와 Ops review state를 deterministic hint로만 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client exposure, source URL/raw JSON/debug material, raw evidence material을 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, full replay engine, source reliability, AI review quality, operator assignment flow, client digest, search/metrics, published metadata PASS로 대체하지 않음 |
| SAFE-106 | V320 Step 5 source reliability boundary | 필요 | 필요 | 안정화, UI | `verify-v320-source-reliability-context`와 `verify-v320-source-reliability-runtime-sample`이 sourceReliability context가 SourceRegistry source health snapshot과 EventRecord source identifier를 deterministic hint로만 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client exposure, source URL/raw JSON/debug material, source registry write를 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, AI review quality, operator assignment flow, client digest, search/metrics, published metadata PASS로 대체하지 않음 |
| SAFE-107 | V320 Step 6 AI review quality boundary | 필요 | 필요 | 안정화, UI | `verify-v320-ai-review-quality-context`가 aiReviewQuality context가 기존 Ops review state, evidence quality, source reliability context를 deterministic hint로만 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client exposure, source URL/raw JSON/debug material, runtime provider call, raw provider material을 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, operator assignment flow, action checklist, client digest, search/metrics, published metadata PASS로 대체하지 않음 |
| SAFE-108 | V320 Step 7 operator resolution boundary | 필요 | 필요 | 안정화, UI | `verify-v320-operator-resolution-flow`가 operatorResolutionFlow context와 nested write payload가 Ops review JSONL/audit에만 저장되고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client exposure, source URL/raw JSON/debug material, 자동 조치를 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, action checklist, client digest, search/metrics, published metadata PASS로 대체하지 않음 |
| SAFE-109 | V320 Step 8 action readiness boundary | 필요 | 필요 | 안정화, UI | `verify-v320-action-readiness-checklist`가 actionReadinessChecklist context가 기존 EventRecord/source/AI/operator context를 deterministic checklist로만 요약하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client exposure, source URL/raw JSON/debug material, rule draft 생성, 자동 조치, external delivery를 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, client digest, search/metrics, published metadata PASS로 대체하지 않음 |
| SAFE-110 | V320 Step 9 client-safe resolution digest boundary | 필요 | 필요 | 안정화, UI | `verify-v320-client-safe-resolution-digest`가 `/client/api/views/{id}/events`와 client live/dashboard/events에 viewer-safe resolution digest만 추가하고 EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Auth/Role/Scope, Rule/Profile payload, source URL/raw JSON/debug/provider/feature provenance/internal evidence/operator note/action control 노출을 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, search/metrics, published metadata PASS로 대체하지 않음 |
| SAFE-111 | V320 Step 10 resolution search metrics boundary | 필요 | 필요 | 안정화, UI | `verify-v320-resolution-search-metrics`가 resolutionSearchMetrics context가 기존 EventRecord/Ops review/v3.2 context를 deterministic search/metric view로만 요약하고 saved view write, client digest, source URL/raw JSON/debug material, EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Auth/Role/Scope, Rule/Profile payload를 변경하지 않음을 확인하되 Stabilization and Release Readiness, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-112 | V320 Step 11 stabilization/release readiness boundary | 비대상 | 필요 | 안정화 | 현행 릴리즈 metadata·서명 정책·UI 증거 적격·검증 안내의 누락/완화를 거부한다. `verify-v320-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| SAFE-113 | V330 Step 1 v3.3 baseline boundary | 비대상 | 필요 | 안정화 | `verify-v330-entry-baseline`가 과거 회귀 입력의 source `3.3.0`, latest published `v3.2.0`, 당시 선택 roadmap `v3.3.0 Live Source Reliability Workspace`, 1차 선택값/fallback/제외 대상, license/provenance/privacy/운영 제약, 출처 명시 회귀 입력, inventory 연결과 현행 VERSION/CMake/공개 문서 정합성을 확인하되 source registry snapshot/onboarding quality/reliability timeline/incident correlation/recovery queue/client digest/search metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release PASS로 대체하지 않음 |
| SAFE-114 | V330 Step 2 source registry snapshot boundary | 비대상 | 필요 | 안정화 | `verify-v330-source-registry-snapshot-identity`가 SourceViewRegistry의 Ops-only snapshot identity read model과 `/ops/api/source-registry/snapshot` route가 sourceId/source kind/PublishedView/canonical source key/owner context를 읽기 전용으로 조합하고 source registry write, PublishedView write, EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client output을 변경하지 않음을 확인하되 onboarding quality, reliability timeline, incident correlation, recovery queue, client digest, search/metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-115 | V330 Step 3 source onboarding quality boundary | 비대상 | 필요 | 안정화 | `verify-v330-source-onboarding-quality-summary`가 SourceViewRegistry의 Ops-only onboarding quality read model, `/ops/api/source-registry/onboarding-quality` route, `/ops/sources` 요약 UI가 저장 전 validation/중복/누락/ready/input quality를 읽기 전용으로 요약하고 source registry write, PublishedView write, EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client output, raw locator/credential 노출을 변경하지 않음을 확인하되 reliability timeline, incident correlation, recovery queue, client digest, search/metrics, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-116 | V330 Step 4 reliability timeline boundary | 비대상 | 필요 | 안정화 | `verify-v330-reliability-timeline-health-history`가 current source health snapshot과 `source-health-state-change` Ops audit history를 Ops-only timeline으로 요약하고 source registry write, PublishedView write, EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client output, raw locator/credential 노출을 변경하지 않음을 확인하되 incident correlation, recovery queue, client digest, search/metrics, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-117 | V330 Step 5 incident source correlation boundary | 필요 | 필요 | 안정화, UI | `verify-v330-incident-source-correlation-layer`가 incidentSourceCorrelation context가 기존 resolution detail/sourceReliability/source health audit handoff를 deterministic hint로만 요약하고 source registry write, PublishedView write, EventRecord write, EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, recovery queue, client digest, search/metrics, viewer/client output, source URL/raw JSON/debug/raw locator/credential 노출을 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-118 | V330 Step 6 operator recheck recovery boundary | 필요 | 필요 | 안정화, UI | `verify-v330-operator-recheck-recovery-queue`가 operatorRecheckRecoveryQueue context가 기존 resolution detail/sourceReliability/incidentSourceCorrelation/operator note 상태를 deterministic queue hint로만 요약하고 source registry write, PublishedView write, EventRecord write, EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, persistent recovery queue write, client digest, search/metrics, viewer/client output, source URL/raw JSON/debug/raw locator/credential 노출, 자동 recovery를 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-119 | V330 Step 7 client-safe source status digest boundary | 필요 | 필요 | 안정화, UI | `verify-v330-client-safe-source-status-digest`가 `/client/api/views/{id}/events`와 client live/dashboard/events에 viewer-safe sourceStatusDigest만 추가하고 source registry write, PublishedView write, EventRecord write, EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, search/metrics, source URL/raw locator/raw JSON/debug/credential/operator material/action control 노출을 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-120 | V330 Step 8 operator runbook reliability handoff boundary | 비대상 | 필요 | 안정화 | `verify-v330-operator-runbook-reliability-handoff`가 runbook의 dry-run·SourceRegistry/PublishedView 경계 안내와 독립 검증 정책 연결을 검사함. 문서 정적 검사 결과와 제품 API/UI·EventRecord/Event POST/WebRTC/SSE/WS·RTSP 미디어, automatic recovery, real backup/restore, search/metrics, UI 풀테스트, 30분/120분, published 실행 결과를 구분함. 자체검사는 src/include/test/fixtures의 해시 불변, 대상 코드가 사용하는 동기 파일 변경 함수·자식 프로세스·fetch 차단과 실패 전파를 확인하며 범용 I/O 격리 보장은 아님 |
| SAFE-121 | V330 Step 9 source reliability search metrics boundary | 필요 | 필요 | 안정화, UI | `verify-v330-source-reliability-search-metrics`가 sourceReliabilitySearchMetrics context가 기존 source health snapshot과 source-health-state-change audit history를 deterministic search/metric view로만 요약하고 source registry write, PublishedView write, saved view write, EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client output, source URL/raw JSON/debug/raw locator/credential 노출, 자동 recovery를 변경하지 않음을 확인하되 Ops Backup and Recovery Source Handoff, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-122 | V330 Step 10 backup recovery source handoff boundary | 필요 | 필요 | 안정화, UI | `verify-v330-ops-backup-recovery-source-handoff`가 backupRecoverySourceHandoff context가 기존 SourceRegistry/PublishedView snapshot과 source health snapshot을 deterministic recovery validation plan 입력으로만 요약하고 source registry write, PublishedView write, source health snapshot persistence, recovery validation plan persistence, real backup/restore, EventRecord/Event POST/WebRTC DataChannel/SSE/WS metadata schema, RTSP/WebRTC media path, Rule/Profile payload, viewer/client output, source URL/raw JSON/debug/raw locator/credential 노출, 자동 recovery를 변경하지 않음을 확인하되 UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| SAFE-123 | V330 Step 11 stabilization/release readiness boundary | 비대상 | 필요 | 안정화 | 현행 릴리즈 metadata·서명 정책·UI 증거 적격·검증 안내의 누락/완화를 거부한다. `verify-v330-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| SAFE-124 | V340 Step 1 v3.4 baseline boundary | 비대상 | 필요 | 안정화 | `verify-v340-entry-baseline`가 과거 회귀 입력의 source `3.4.0`, latest published `v3.4.0`, 선택 roadmap `v3.4.0 Operations Continuity Drill Workspace`, 출처 명시 회귀 입력, inventory, server dispatch 연결과 현행 VERSION/CMake/공개 문서 정합성을 확인하되 v3.4 기능 구현, UI 풀테스트 직접 조작, 30분/120분, PR/main/tag/GitHub Release PASS로 대체하지 않음 |
| SAFE-125 | V340 Step 2 continuity drill contract boundary | 비대상 | 필요 | 안정화 | `verify-v340-continuity-drill-contract`가 recovery drill contract를 Ops-only read-only/no-write/no-secret/no-media-path-change 입력으로 노출하고 SourceRegistry/PublishedView/EventRecord/Ops audit write, automatic recovery, viewer/client exposure, schema/media path 변경이 없음을 확인 |
| SAFE-126 | V340 Step 3 recovery candidate redaction boundary | 비대상 | 필요 | 안정화 | `verify-v340-recovery-candidate-package`가 redacted recovery candidate package에 source locator, credential material, raw audit body, media path, client/viewer material을 포함하지 않고 EventRecord/Event POST/WebRTC/SSE/WS/media schema를 변경하지 않음을 확인 |
| SAFE-127 | V340 Step 4 staging restore no-production-write boundary | 비대상 | 필요 | 안정화 | `verify-v340-staging-restore-validation-harness`가 temporary staging runtime validation만 수행하고 production registry, PublishedView, auth store, media path write를 수행하지 않음을 확인 |
| SAFE-128 | V340 Step 5 source health replay drift diff boundary | 비대상 | 필요 | 안정화 | `verify-v340-source-health-replay-drift-diff`가 source health replay drift를 read-only 요약으로만 노출하고 SourceRegistry/PublishedView/Ops audit write, source health persistence, recovery plan persistence, automatic recovery, EventRecord/Event POST/WebRTC/SSE/WS/media schema 변경, source URL/raw locator/debug/credential 노출을 수행하지 않음을 확인 |
| SAFE-129 | V340 Step 6 Ops continuity drill UI boundary | 필요 | 필요 | 안정화, UI | `/ops/sources` Step 6 workspace가 drill package, validation status, blocked/ready 상태만 read-only로 표시하고 source URL/raw locator/raw JSON/debug/credential material, automatic recovery, source registry/PublishedView/Ops audit write를 수행하지 않음을 확인 |
| SAFE-130 | V340 Step 7 approval-gated recovery no-auto boundary | 필요 | 필요 | 안정화, UI | `verify-v340-approval-gated-recovery-checklist-audit`가 operator note, readiness status, dry-run result, Ops audit linkage를 read-only로 표시하되 automatic recovery, SourceRegistry/PublishedView/Ops audit write, EventRecord/Event POST/WebRTC/SSE/WS/media schema 변경, source URL/raw locator/raw JSON/debug/credential material 노출을 수행하지 않음을 확인 |
| SAFE-131 | V340 Step 8 client-safe maintenance digest boundary | 필요 | 필요 | 안정화, UI | `verify-v340-client-safe-maintenance-digest`가 client maintenance digest에서 source URL/raw locator/raw JSON/debug/credential material/operator note/Ops audit/dry-run/recovery action을 숨기고 source registry/PublishedView/EventRecord/Event POST/schema/media/search 변경을 수행하지 않음을 확인 |
| SAFE-132 | V340 Step 9 drill evidence export cleanup boundary | 필요 | 필요 | 안정화, UI | `verify-v340-drill-evidence-export-cleanup-manifest`가 redacted drill artifact manifest, minimum retained evidence, /tmp cleanup manifest, sensitive material scan boundary를 기록하되 artifact export 실행, cleanup 실행, SourceRegistry/PublishedView/EventRecord/Ops audit write, Event POST/WebRTC/SSE/WS/media schema 변경, source URL/raw locator/raw JSON/debug/credential material/raw audit body 노출을 수행하지 않음을 확인 |
| SAFE-133 | V340 Step 10 source-only PASS and credential boundary | 비대상 | 필요 | 안정화 | `verify-v340-field-bridge-condition-gates`가 sourceOnlyPassAccepted=false, localVerifierPassSubstitutesFieldSmoke=false, fieldSmokeExecuted=false를 고정하고 endpoint URL, credential material, raw locator/raw JSON/debug/provider material, raw TURN credential, raw VLM prompt/response를 노출하지 않음을 확인 |
| SAFE-134 | V340 Step 11 stabilization/release readiness boundary | 비대상 | 필요 | 안정화 | 현행 릴리즈 metadata·서명 정책·UI 증거 적격·검증 안내의 누락/완화를 거부한다. `verify-v340-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| SAFE-135 | V350 Step 1 v3.5 baseline boundary | 비대상 | 필요 | 안정화 | `verify-v350-entry-baseline`가 과거 회귀 입력의 source `3.5.0`, latest published `v3.4.0`, 선택 roadmap `v3.5.0 Live Operations Control Plane`, 출처 명시 회귀 입력, inventory, server dispatch 연결과 현행 VERSION/CMake/공개 문서 정합성을 확인하되 v3.5 기능 구현, UI 풀테스트 직접 조작, 30분/120분, PR/main/tag/GitHub Release PASS로 대체하지 않음 |
| SAFE-136 | V350 Step 2 live operations graph redaction boundary | 비대상 | 필요 | 안정화 | `verify-v350-live-operations-graph-contract`가 EventRecord, SourceRegistry, PublishedView, source health, continuity drill, client impact graph를 Ops-only read-only redacted model로 노출하고 source locator, credential, raw diagnostic JSON, media path, client/viewer material을 노출하지 않음을 확인 |
| SAFE-137 | V350 Step 3 command plan no-execution boundary | 비대상 | 필요 | 안정화 | `verify-v350-operations-command-plan-contract`가 source recheck, recovery, maintenance, client notice, rule follow-up 후보를 draft-only로 표시하되 실행, source/view/rule/client/EventRecord/Ops audit/media mutation을 수행하지 않음을 확인 |
| SAFE-138 | V350 Step 4 handoff read-only boundary | 필요 | 필요 | 안정화, UI | `verify-v350-incident-to-command-handoff`가 `/ops/events` selected detail handoff를 read-only/draft-only로 표시하고 command execution, source/view/rule/EventRecord/Ops audit/client/media mutation과 raw locator/credential 노출을 수행하지 않음을 확인 |
| SAFE-139 | V350 Step 5 staged change no-apply boundary | 비대상 | 필요 | 안정화 | `verify-v350-staged-change-plan-impact-preview`가 source/view/rule follow-up 후보를 staging-only impact preview로만 표시하고 sourceChangeApplied, publishedViewChangeApplied, ruleFollowUpApplied, commandPlanExecuted, source/view/rule/EventRecord/Ops audit/client/media mutation을 수행하지 않음을 확인 |
| SAFE-140 | V350 Step 6 Ops command workspace UI boundary | 필요 | 필요 | 안정화, UI | `verify-v350-ops-command-workspace-ui`가 `/ops` command workspace에서 incident/source/drill/staged plan/client impact를 read-only로 묶어 표시하고 commandPlanExecuted, source/view/rule/EventRecord/Ops audit/client/media mutation과 raw locator/credential/debug 노출을 수행하지 않음을 확인 |
| SAFE-141 | V350 Step 7 drill run ledger boundary | 비대상 | 필요 | 안정화 | `verify-v350-drill-run-ledger-plan-comparison`이 drill run ledger를 append-only/read-only projection으로 산출하고 drillRunWritePerformed, operatorNoteWritePerformed, commandPlanExecuted, source/view/rule/EventRecord/Ops audit/client/media mutation과 raw locator/credential/debug 노출을 수행하지 않음을 확인 |
| SAFE-142 | V350 Step 8 client impact forecast boundary | 비대상 | 필요 | 안정화 | `verify-v350-client-impact-forecast`가 clientImpactForecast를 viewer-safe PublishedView-scoped digest로만 표시하고 source URL/raw locator/raw JSON/debug/credential/operator material, command plan details/action controls, source/view/rule/EventRecord/Ops audit/client/media mutation을 수행하지 않음을 확인 |
| SAFE-143 | V350 Step 9 client-safe operations notice boundary | 비대상 | 필요 | 안정화 | `verify-v350-client-safe-operations-notice`가 clientOperationsNotice를 viewer-safe PublishedView-scoped notice로만 표시하고 operationsStatus/timelineHint 외 source URL/raw locator/raw JSON/debug/credential/operator material, command plan detail, incident detail/action controls, source/view/rule/EventRecord/Ops audit/client/media mutation을 수행하지 않음을 확인 |
| SAFE-144 | V350 Step 10 operations export bundle boundary | 비대상 | 필요 | 안정화 | `verify-v350-operations-export-bundle-handoff-map`이 release-safe export bundle과 handoff map을 route/id refs만으로 구성하고 artifactExportExecuted, handoffWritePerformed, fieldEvidenceExecutionPerformed, commandPlanExecuted, source/view/EventRecord/Ops audit/client/media mutation, raw locator/credential/provider/VLM/client viewer material 노출을 수행하지 않음을 확인 |
| SAFE-145 | V350 Step 11 field evidence redaction boundary | 비대상 | 필요 | 안정화 | `verify-v350-field-evidence-intake`가 redacted field evidence와 execution conditions/not-run 상태만 산출하고 fieldEvidenceWritePerformed, fieldSmokeExecuted, endpointProbePerformed, credentialProbePerformed, onvifDeviceContacted, externalWhepTurnContacted, cloudProviderContacted, vlmProviderCalled, source/view/EventRecord/Ops audit/client/media mutation, raw endpoint/credential/provider/VLM material 노출을 수행하지 않음을 확인 |
| SAFE-146 | V350 Step 12 VLM-assisted ops explanation boundary | 비대상 | 필요 | 안정화 | `verify-v350-vlm-assisted-ops-explanation`이 default-off VLM 보조 설명을 산출하면서 defaultEnabled=false, vlmProviderCallPerformed=false, vlmRuntimeCallPerformed=false, rawVlmPromptIncluded=false, rawProviderResponseIncluded=false, credentialMaterialIncluded=false, commandPlanExecuted=false, operatorReviewWritePerformed=false, source/view/EventRecord/Ops audit/client/media mutation 미수행을 확인 |
| SAFE-147 | V350 Step 13 stabilization/release readiness boundary | 비대상 | 필요 | 안정화 | 현행 릴리즈 metadata·서명 정책·UI 증거 적격·검증 안내의 누락/완화를 거부한다. `verify-v350-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| SAFE-148 | V360 Step 1 v3.6 baseline boundary | 비대상 | 필요 | 안정화 | `verify-v360-entry-baseline`가 과거 회귀 입력의 source `3.6.0`, latest published `v3.6.0`, 선택 roadmap `v3.6.0 Operations Simulation and Safe Apply Readiness`, 출처 명시 회귀 입력, inventory, server dispatch 연결과 현행 VERSION/CMake/공개 문서 정합성을 확인하되 v3.6 기능 구현, UI 풀테스트 직접 조작, 30분/120분, PR/main/tag/GitHub Release PASS로 대체하지 않음 |
| SAFE-149 | V360 Step 2 simulation input no-write boundary | 비대상 | 필요 | 안정화 | `verify-v360-simulation-input-contract`가 EventRecord, SourceRegistry, PublishedView, command plan, staged plan을 read-only input pack으로 묶되 source/view/rule/EventRecord/Ops audit/client/media mutation, credential/raw locator 노출, schema/media path 변경을 수행하지 않음을 확인 |
| SAFE-150 | V360 Step 3 simulation run no-execution boundary | 비대상 | 필요 | 안정화 | `verify-v360-operations-simulation-run-contract`가 simulation run schema/result envelope를 not-run 상태로 정의하고 simulationRunPersisted=false, simulationRunExecuted=false, resultEnvelopePersisted=false, automaticApplyPerformed=false를 확인 |
| SAFE-151 | V360 Step 4 dry-run no-execution boundary | 비대상 | 필요 | 안정화 | `verify-v360-command-plan-dry-run-simulator`가 source recheck, recovery, maintenance, client notice, rule follow-up 후보를 dry-runOnly로 계산하고 실행, write, client notice 발송, media path 변경을 수행하지 않음을 확인 |
| SAFE-152 | V360 Step 5 impact diff no-apply boundary | 비대상 | 필요 | 안정화 | `verify-v360-source-rule-impact-diff`가 source health/event risk/client impact diff를 diffOnly로 표시하고 sourceHealthChangedPersisted=false, sourceChangeApplied=false, ruleFollowUpApplied=false, automaticApplyPerformed=false를 확인 |
| SAFE-153 | V360 Step 6 safe apply readiness no-auto-apply boundary | 비대상 | 필요 | 안정화 | `verify-v360-safe-apply-readiness-gate`가 ready/blocked/approval-needed/field-needed/not-run 상태와 blocker를 산출하되 automaticApplyPerformed=false, safeApplyPerformed=false, clientNoticeSent=false, fieldSmokeExecuted=false를 확인 |
| SAFE-154 | V360 Step 7 simulation workspace UI boundary | 비대상 | 필요 | 안정화 | `verify-v360-ops-simulation-workspace-ui`가 `/ops` simulation workspace shell/renderer/CSS/client 비노출을 확인하되 source URL/raw locator/raw JSON/debug/credential material, command execution, source/view/rule/EventRecord/Ops audit/client/media mutation을 UI 경로에서 추가하지 않음을 확인 |
| SAFE-155 | V360 Step 8 simulation ledger boundary | 비대상 | 필요 | 안정화 | `verify-v360-simulation-run-ledger-comparison`이 simulation run ledger를 append-only/read-only projection으로 산출하고 simulationRunPersisted=false, simulationRunExecuted=false, operatorNoteWritePerformed=false, resultDiffPersisted=false, clientNoticeSent=false를 확인 |
| SAFE-156 | V360 Step 9 client notice preview boundary | 비대상 | 필요 | 안정화 | `verify-v360-client-notice-preview`가 notice preview를 viewer-safe/previewOnly로 산출하고 clientNoticeSent=false, clientNoticePersisted=false, viewerClientPayloadChanged=false, sourceUrlIncluded=false, rawLocatorIncluded=false, credentialMaterialIncluded=false를 확인 |
| SAFE-157 | V360 Step 10 Rule/VA what-if boundary | 비대상 | 필요 | 안정화 | `verify-v360-rule-va-what-if-replay-pack`이 whatIfOnly=true로 산출하고 ruleRegistryWritePerformed=false, ruleThresholdApplied=false, presetApplied=false, scenarioApplied=false, eventRecordWritePerformed=false, rtspOrWebrtcMediaPathChanged=false를 확인 |
| SAFE-158 | V360 Step 11 simulation export boundary | 비대상 | 필요 | 안정화 | `verify-v360-simulation-export-bundle`이 releaseSafe=true, redacted=true로 산출하고 artifactExportExecuted=false, bundlePersisted=false, fileWritePerformed=false, handoffWritePerformed=false, rawLocatorIncluded=false, credentialMaterialIncluded=false, rawProviderResponseIncluded=false를 확인 |
| SAFE-159 | V360 Step 12 field evidence simulation boundary | 비대상 | 필요 | 안정화 | `verify-v360-field-evidence-simulation-adapter`가 conditionalNotRunEvidence=true로 산출하고 fieldSmokeExecuted=false, endpointProbePerformed=false, credentialProbePerformed=false, onvifDeviceContacted=false, externalWhepTurnContacted=false, cloudProviderContacted=false, vlmProviderCalled=false, raw endpoint/credential/provider material 미포함을 확인 |
| SAFE-160 | V360 Step 13 VLM-assisted simulation explanation boundary | 비대상 | 필요 | 안정화 | `verify-v360-vlm-assisted-simulation-explanation`이 default-off VLM 보조 설명을 산출하면서 defaultEnabled=false, vlmProviderCallPerformed=false, vlmRuntimeCallPerformed=false, rawVlmPromptIncluded=false, rawProviderResponseIncluded=false, credentialMaterialIncluded=false, simulationRunExecuted=false, operatorReviewWritePerformed=false, source/view/EventRecord/Ops audit/client/media mutation 미수행을 확인 |
| SAFE-161 | V360 Step 14 stabilization/release readiness boundary | 비대상 | 필요 | 안정화 | 현행 릴리즈 metadata·서명 정책·UI 증거 적격·검증 안내의 누락/완화를 거부한다. `verify-v360-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| SAFE-162 | V370 Step 1 v3.7 baseline boundary | 비대상 | 필요 | 안정화 | `verify-v370-entry-baseline`가 과거 회귀 입력의 source `3.7.0`, latest published `v3.7.0`, 선택 roadmap `v3.7.0 Site-Aware Operations and Safe Runbook Control Plane`, 출처 명시 회귀 입력, inventory, server dispatch 연결과 현행 VERSION/CMake/공개 문서 정합성을 확인하되 v3.7 기능 구현, UI 풀테스트 직접 조작, 30분/120분, PR/main/tag/GitHub Release PASS로 대체하지 않음 |
| SAFE-163 | V370 Step 2 site/source group no-write boundary | 비대상 | 필요 | 안정화 | `verify-v370-site-source-group-contract`가 site/source group 계약을 read model로만 정의하고 SourceRegistry/PublishedView write, viewer/client exposure, EventRecord/Event POST/WebRTC/SSE/WS/media schema 변경, rule/profile payload 변경을 수행하지 않음을 확인 |
| SAFE-164 | V370 Step 3 source projection redaction boundary | 비대상 | 필요 | 안정화 | `verify-v370-site-aware-source-registry-projection`이 source/view projection에 raw locator, credential material, client viewer material을 포함하지 않고 source registry/PublishedView write와 media/schema 변경을 수행하지 않음을 확인 |
| SAFE-165 | V370 Step 4 site health rollup no-recovery boundary | 비대상 | 필요 | 안정화 | `verify-v370-site-health-rollup`이 health rollup을 read-only로 계산하고 source health persistence, automatic recovery, field smoke, source/view write, client exposure, media/schema 변경을 수행하지 않음을 확인 |
| SAFE-166 | V370 Step 5 site impact graph redaction boundary | 비대상 | 필요 | 안정화 | `verify-v370-site-impact-graph`가 site impact graph를 read-only/redacted로 계산하고 source/view/EventRecord/Ops audit/client/media mutation, viewer/client exposure, raw locator/credential/debug material 노출, media/schema 변경을 수행하지 않음을 확인 |
| SAFE-167 | V370 Step 6 site simulation input no-run boundary | 비대상 | 필요 | 안정화 | `verify-v370-site-simulation-input-pack`이 site simulation input pack을 read-only로 계산하고 simulation input persist/run/result persist, source/view/rule/EventRecord/Ops audit/client/media mutation, viewer/client exposure, raw locator/credential material 노출을 수행하지 않음을 확인 |
| SAFE-168 | V370 Step 7 cross-site safe apply no-apply boundary | 비대상 | 필요 | 안정화 | `verify-v370-cross-site-safe-apply-readiness`가 cross-site readiness를 read-only로 계산하고 automatic/safe apply, field smoke, client notice send, source/view/rule/EventRecord/Ops audit/client/media mutation, viewer/client exposure, raw locator/credential material 노출을 수행하지 않음을 확인 |
| SAFE-169 | V370 Step 8 runbook template no-write boundary | 비대상 | 필요 | 안정화 | `verify-v370-runbook-template-contract`가 runbook template contract를 read-only로 정의하고 runbook instance persist, approval ticket write, operator note write, source/view/rule/EventRecord/Ops audit/client/media mutation, client notice send, field smoke, viewer/client exposure, raw locator/credential material 노출을 수행하지 않음을 확인 |
| SAFE-170 | V370 Step 9 runbook ledger append-only boundary | 비대상 | 필요 | 안정화 | `verify-v370-runbook-instance-ledger`가 runbook instance ledger를 append-only/read-only projection으로 산출하고 runbook instance persist, operator note write, approval ticket write, result diff persist, source/view/rule/EventRecord/Ops audit/client/media mutation, viewer/client exposure를 수행하지 않음을 확인 |
| SAFE-171 | V370 Step 10 approval ticket workflow no-write boundary | 비대상 | 필요 | 안정화 | `verify-v370-approval-ticket-workflow`가 approval ticket workflow를 read-only로 산출하고 approval ticket write, reviewer assignment write, approval decision persist, runbook instance persist, operator note write, result diff persist, source/view/rule/EventRecord/Ops audit/client/media mutation, viewer/client exposure를 수행하지 않음을 확인 |
| SAFE-172 | V370 Step 11 site operations workspace boundary | 비대상 | 필요 | 안정화 | `verify-v370-site-operations-workspace-ui`가 `/ops` site operations workspace를 read-only로 표시하고 source/view/runbook/approval write, client notice send, source URL/raw locator/raw JSON/debug/credential material, viewer/client exposure, media mutation을 수행하지 않음을 확인 |
| SAFE-173 | V370 Step 12 client notice by site/view group boundary | 비대상 | 필요 | 안정화 | `verify-v370-client-notice-by-site-view-group`가 site/view group viewer-safe notice preview와 delivery queue를 preview-only로 표시하고 client notice send/persist, viewer client payload 변경, source/view/rule/EventRecord/Ops audit/client/media mutation, raw locator/credential/operator material 노출을 수행하지 않음을 확인 |
| SAFE-174 | V370 Step 13 Rule/VA what-if by site boundary | 비대상 | 필요 | 안정화 | `verify-v370-rule-va-what-if-by-site`가 site-scoped what-if를 read-only로 산출하고 rule/profile registry write, rule apply, EventRecord/Ops audit/source/view/client/media mutation, raw locator/credential/debug material 노출을 수행하지 않음을 확인 |
| SAFE-175 | V370 Step 14 Field Evidence Attachment boundary | 비대상 | 필요 | 안정화 | `verify-v370-field-evidence-attachment`가 field evidence attachment를 conditional/not-run read model로만 산출하고 field smoke, endpoint/credential probe, provider/VLM call, source/view/runbook/approval/EventRecord/Ops audit/client/media mutation, raw endpoint/credential/provider material 노출을 수행하지 않음을 확인 |
| SAFE-176 | V370 Step 15 Limited Safe Execution Pilot boundary | 비대상 | 필요 | 안정화 | `verify-v370-limited-safe-execution-pilot`이 source recheck/notice queue pilot을 approval-gated preview로만 산출하고 pilot execution, source recheck, notice queue write/send, source/view/runbook/approval/EventRecord/Ops audit/client/media mutation, raw locator/credential/operator material 노출을 수행하지 않음을 확인 |
| SAFE-177 | V370 Step 16 Outcome Reconciliation boundary | 비대상 | 필요 | 안정화 | `verify-v370-outcome-reconciliation`이 pre-simulation/post-execution source/event/client impact reconciliation을 pending/not-run read model로만 산출하고 pilot execution, source recheck, notice queue write/send, source/view/runbook/approval/EventRecord/Ops audit/client/media mutation, raw locator/credential/operator material 노출을 수행하지 않음을 확인 |
| SAFE-178 | V370 Step 17 Export / Handoff Bundle boundary | 비대상 | 필요 | 안정화 | `verify-v370-export-handoff-bundle`이 redacted release-safe handoff bundle만 산출하고 artifact export/file write/handoff write, pilot/source recheck/notice queue write/send, source/view/runbook/approval/EventRecord/Ops audit/client/media mutation, raw locator/endpoint/credential/provider/diagnostic/client raw material 노출을 수행하지 않음을 확인 |
| SAFE-179 | V370 Step 18 stabilization/release readiness boundary | 비대상 | 필요 | 안정화 | 현행 릴리즈 metadata·서명 정책·UI 증거 적격·검증 안내의 누락/완화를 거부한다. `verify-v370-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| SAFE-180 | V380 Step 1 v3.8 baseline boundary | 비대상 | 필요 | 안정화 | `verify-v380-entry-baseline`이 과거 회귀 입력의 source `3.8.0`, latest published `v3.8.0`, 선택 roadmap `v3.8.0 Operator-Gated Action Pilot & Outcome Loop`, 출처 명시 회귀 입력, inventory, server dispatch 연결과 현행 VERSION/CMake/공개 문서 정합성을 확인하되 v3.8 기능 구현, UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release PASS로 대체하지 않음 |
| SAFE-181 | V380 Step 2 Ops Action Route Boundary no-mutation boundary | 비대상 | 필요 | 안정화 | `verify-v380-ops-action-route-boundary`가 v3.8 action namespace를 `/ops/api/actions`로 분리하고 action execution, action request persist, approval decision persist, readiness check execution, source recheck, notice send/write, rule/source/view/runbook/EventRecord/Ops audit write, viewer/client payload, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경, raw locator/credential 노출을 수행하지 않음을 확인 |
| SAFE-182 | V380 Step 3 Action Capability Contract no-mutation boundary | 비대상 | 필요 | 안정화 | `verify-v380-action-capability-contract`가 allowed/denied action catalog, required role/scope, idempotency policy, immutable schema boundary를 산출하되 action execution, action request persist, approval decision persist, readiness check execution, source recheck, notice send/write, rule/source/view/runbook/EventRecord/Ops audit write, viewer/client payload, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경, raw locator/credential 노출을 수행하지 않음을 확인 |
| SAFE-183 | V380 Step 4 Action Request Ledger Contract no-mutation boundary | 비대상 | 필요 | 안정화 | `verify-v380-action-request-ledger-contract`가 action request ledger fields, append-only policy, read-only projection을 산출하되 request write, action execution, action request persist, approval decision persist, readiness check execution, source recheck, notice send/write, rule/source/view/runbook/EventRecord/Ops audit write, viewer/client payload, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경, raw locator/credential 노출을 수행하지 않음을 확인 |
| SAFE-184 | V380 Step 5 Approval Decision Gate no-mutation boundary | 비대상 | 필요 | 안정화 | `verify-v380-approval-decision-gate`가 approve/hold/reject/field-needed state, reviewer, reason, auditRef, stale decision guard를 산출하되 decision write, action execution, action request persist, approval decision persist, readiness check execution, source recheck, notice send/write, rule/source/view/runbook/EventRecord/Ops audit write, viewer/client payload, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경, raw locator/credential 노출을 수행하지 않음을 확인 |
| SAFE-185 | V380 Step 6 Action Readiness Preflight no-mutation boundary | 비대상 | 필요 | 안정화 | `verify-v380-action-readiness-preflight`가 capability/approval/field evidence/source health/client impact/duplicate request blocker와 readiness state를 산출하되 readiness execution/result persist, action execution, action request persist, approval decision persist, source recheck, notice send/write, rule/source/view/runbook/EventRecord/Ops audit write, viewer/client payload, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경, raw locator/credential 노출을 수행하지 않음을 확인 |
| SAFE-186 | V380 Step 7 Source Recheck Action Pilot no-mutation boundary | 비대상 | 필요 | 안정화 | `verify-v380-source-recheck-action-pilot`가 source health recheck request, dry execution result envelope, readiness refs, pilot blocker state를 산출하되 source recheck execution, source health write, action result persist, action request persist, approval/readiness persist, notice send/write, rule/source/view/runbook/EventRecord/Ops audit write, viewer/client payload, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경, raw locator/credential 노출을 수행하지 않음을 확인 |
| SAFE-187 | V380 Step 8 Client Notice Draft Queue no-send/no-leak boundary | 비대상 | 필요 | 안정화 | `verify-v380-client-notice-draft-queue`가 viewer-safe notice draft, queue preview, delivery blocker, redaction boundary를 산출하되 client notice delivery, notice draft persist, notice queue write, operator-only blocker client exposure, action request persist, approval/readiness persist, source recheck, rule/source/view/runbook/EventRecord/Ops audit write, viewer/client payload, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경, raw locator/credential 노출을 수행하지 않음을 확인 |
| SAFE-188 | V380 Step 9 Rule Draft Action Package no-apply/no-write boundary | 비대상 | 필요 | 안정화 | `verify-v380-rule-draft-action-package`가 rule threshold/scenario 후보, draft package, review checklist, apply blocker를 산출하되 rule/scenario apply, rule draft persist, rule/profile registry write, action request persist, approval/readiness persist, source recheck, notice send/write, source/view/runbook/EventRecord/Ops audit write, viewer/client payload, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경, raw locator/credential 노출을 수행하지 않음을 확인 |
| SAFE-189 | V380 Step 10 Ops Action Control Workspace UI no-action/no-leak boundary | 비대상 | 필요 | 안정화 | `verify-v380-ops-action-control-workspace-ui`가 `/ops` action control workspace가 기존 `/ops/api/actions/*` read-only contracts를 읽기만 하고 action execution, action request persist, approval decision persist, readiness result persist, source recheck, client notice send, notice queue write, rule apply/registry write, viewer/client payload, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경, raw locator/credential 노출을 수행하지 않음을 확인 |
| SAFE-190 | V380 Step 11 Client-safe Action Notice Preview redaction boundary | 비대상 | 필요 | 안정화 | `verify-v380-client-safe-action-notice-preview`가 client action notice preview에 maintenance/degraded/recovering/available status와 timeline만 남기고 internal blocker, approval decision detail, readiness blocker detail, source URL/raw locator/raw JSON/debug/credential/operator material, Ops-only action route/detail, action controls, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경을 포함하지 않음을 확인 |
| SAFE-191 | V380 Step 12 Outcome Observer boundary | 비대상 | 필요 | 안정화 | `verify-v380-outcome-observer-reconciliation`이 readiness/candidate/observed outcome diff를 산출하되 action execution, source recheck execution, client notice send/queue write, rule apply/registry write, source/view/EventRecord/Ops audit write, action result persist, viewer client payload, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경을 수행하지 않음을 확인 |
| SAFE-192 | V380 Step 13 Action Receipt Bundle boundary | 비대상 | 필요 | 안정화 | `verify-v380-action-receipt-bundle`이 redacted release-safe receipt bundle과 handoff map을 산출하되 bundle persist, artifact/file write, handoff write, action execution, source recheck execution, client notice send/queue write, rule apply/registry write, source/view/EventRecord/Ops audit write, raw locator/credential/raw diagnostic inclusion, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경을 수행하지 않음을 확인 |
| SAFE-193 | V380 Step 14 Field Connector Evidence Package boundary | 비대상 | 필요 | 안정화 | `verify-v380-field-connector-evidence-package`가 connector evidence package를 conditional/not-run read model로만 산출하고 field smoke, endpoint/credential probe, provider/cloud call, ONVIF device contact, external WHEP contact, TURN credential use, source/view/EventRecord/Ops audit write, raw endpoint/locator/credential/provider/debug material inclusion, Event POST/EventRecord/WebRTC/SSE/WS/media schema 변경을 수행하지 않음을 확인 |
| SAFE-194 | V380 Step 15 Default-off Action Explanation boundary | 비대상 | 필요 | 안정화 | `verify-v380-default-off-action-explanation`이 default-off explanation hint를 산출하면서 defaultEnabled=false, vlmProviderCallPerformed=false, vlmRuntimeCallPerformed=false, rawVlmPromptIncluded=false, rawProviderResponseIncluded=false, credentialMaterialIncluded=false, actionExecutionPerformed=false, source/view/EventRecord/Ops audit/client/media mutation 미수행을 확인 |
| SAFE-195 | V380 Step 16 stabilization/release readiness boundary | 비대상 | 필요 | 안정화 | 현행 릴리즈 metadata·서명 정책·UI 증거 적격·검증 안내의 누락/완화를 거부한다. `verify-v380-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| SAFE-196 | V390 Step 0 source baseline no-overclaim boundary | 비대상 | 필요 | 안정화 | `verify-v390-entry-baseline`이 현행 VERSION/CMake·릴리즈 문서·dispatch·정의 연결과 출처 있는 과거 source `3.9.0` / published `v3.8.0` / roadmap 입력을 구분한다. 종료 원장·완료 표를 요구하지 않으며 feature discovery/dev·UI·장시간·공개 실행 PASS로 승격하지 않는다 |
| SAFE-197 | V390 Step 1 feature completion inventory review boundary | 비대상 | 필요 | 안정화 | `verify-v390-feature-completion-inventory`가 feature completion inventory scaffold, discovery source groups, disposition vocabulary, user review gate, project inventory/release records/evidence 연결을 확인하되 실제 discovery 완료, 기능 구현, 구조 안정화 구현, 테스트 방식 전환 구현, UI 풀테스트, 30분/120분, published metadata, release action PASS로 대체하지 않음 |
| SAFE-198 | V390 Step 3 user review approval boundary | 비대상 | 필요 | 안정화 | `verify-v390-user-review-gate`가 출처 있는 역사 입력의 pending/blocked와 후속 approved/closed를 구분하고, 과거 closure나 회귀 PASS를 현재 작업 승인·개발 완료·UI·장시간·공개·릴리즈 실행 PASS로 승격하지 않음 |
| SAFE-199 | V390 Step 7 UI wrapper result schema truthfulness boundary | 비대상 | 필요 | 안정화 | `verify-v390-evidence-test-gate-prep`가 `verify-ui-fulltest-one-shot` summary의 `wrapperResult`, `resultScope`, `uiFulltestEvidenceStatus`, `manualResultStatus`, `longrunStatus`, `evidenceBoundary`를 확인하되 wrapper PASS를 UI 풀테스트 직접 조작, 30분/120분, manual result, published metadata PASS로 대체하지 않음 |
| SAFE-200 | V390 Step 8 feature coverage wording truthfulness boundary | 비대상 | 필요 | 안정화 | `verify-v390-evidence-test-gate-prep`와 `verify-feature-inventory-coverage`가 per-feature report를 `coverageStatus: covered/missing`, `executionEvidenceStatus: not-execution-evidence`로 기록하는지 확인하되 coverage mapping을 실행 PASS로 대체하지 않음 |
| SAFE-201 | V390 R1/V390-ADD1-10 longrun runner first-fail boundary | 비대상 | 필요 | 안정화 | `verify-v390-server-longrun-runner-contract`와 `verify-v390-server-longrun` fixture가 one command, fixed phase/case order, delegated ID/order/uniqueness/count, 첫 실패 즉시 중단, later phase/case `not-run`, context, 분리 stderr tail, 재현 명령, cleanup/artifact policy를 확인하되 실제 30분/120분 longrun 실행 evidence가 아닙니다 |
| SAFE-202 | V390 UI automation / Policy v4 false-PASS boundary | 비대상 | 필요 | 안정화 | `verify-v390-evidence-test-gate-prep`, `verify-ui-fulltest-evidence-policy-v4`, `verify-ui-fulltest-evidence-policy-v4-contract`가 fixture/wrapper/static/API/screenshot-only/legacy replay, 부분 coverage, pre-existing marker, role·viewport·theme drift, artifact path/hash/type/redaction/visual/replay/cleanup 결함을 `automation-equivalent-pass`로 승격하지 않고 policy verifier PASS와 `uiFulltestPass`를 분리함 |
| SAFE-203 | V390 Step 11 ONVIF credential provider redaction boundary | 비대상 | 필요 | 안정화 | `verify-v390-onvif-credential-provider-status`가 credential lookup, credential reference value inclusion, secret material storage/exposure, product persistent secret store, external secret manager, SourceRegistry/PublishedView secret fields, client/viewer exposure, Auth/Role/Scope/schema/media 변경이 모두 false임을 확인 |
| SAFE-204 | V390 ONVIF partial-save rollback boundary | 비대상 | 필요 | 안정화 | `verify-v390-onvif-source-view-atomicity`가 invalid pair zero-write, first/second-write failure, rollback fault, prepared/source-replaced/view-replaced/committed process crash를 주입하고 bytes·existence·mode·API readback·restart·retry를 대조하며 marker/snapshot/temp artifact 0을 확인함 |
| SAFE-205 | V390 Step 13 VLM rule suggestion no-auto-apply boundary | 비대상 | 필요 | 안정화 | `verify-v390-vlm-rule-suggestion-draft-bridge`가 rule/profile registry write, EventRecord write, auto-apply, provider/runtime call, client/viewer exposure, Event POST/WebRTC/SSE/WS schema, RTSP/WebRTC media path 변경이 모두 false이고 기존 `/ops/rules` manual save 전까지 draft-only임을 확인 |
| SAFE-206 | V390 VLM client-forged promotion rejection boundary | 비대상 | 필요 | 안정화 | `verify-v390-vlm-promotion-trust-boundary`가 client-declared passed, unknown/stale candidate, digest/option/model/prompt mismatch, non-passed active 요청을 거부하고 rejected update 원본을 보존하며 restart 시 canonical provenance 불일치 profile을 quarantine하고 runtime/provider/sidecar/client/media/schema 불변을 확인 |
| SAFE-207 | V390 Step 15 no-production-restore boundary | 비대상 | 필요 | 안정화 | `verify-v390-backup-recovery-handoff-validation`이 staging restore validation handoff route가 read-only이고 resultArtifactPersistedByRoute=false, sourceRegistryWritePerformed=false, publishedViewWritePerformed=false, productionRestorePerformed=false, automaticRecoveryPerformed=false, viewerClientExposureAdded=false, media/schema 변경 false임을 확인 |
| SAFE-208 | V390 Step 16 no-action-execution boundary | 비대상 | 필요 | 안정화 | `verify-v390-action-execution-deferral-decision`이 action execution deferral route가 read-only이고 approvalGatedExecutionEnabled=false, actionExecutionPerformed=false, sourceRecheckExecuted=false, clientNoticeSent=false, ruleApplyPerformed=false, ruleRegistryWritePerformed=false, externalDeliveryPerformed=false, media/schema 변경 false임을 확인 |
| SAFE-209 | V390 Step 17 no-field-execution boundary | 비대상 | 필요 | 안정화 | `verify-v390-conditional-field-ai-decisions`가 field evidence bridge route가 read-only이고 fieldSmokeExecuted=false, endpointProbePerformed=false, credentialProbePerformed=false, provider calls false, raw endpoint/credential/provider material false, fieldPassClaimed=false, media/schema 변경 false임을 확인 |
| SAFE-210 | V390 Re-ID false-ready/privacy boundary | 비대상 | 필요 | 안정화 | `verify-v390-reid-readiness-consistency`가 incomplete gate에서 preflight=false/no-op을 강제하고 route session-load/execution claim을 false로 유지하며 raw model path/SHA/provenance, embedding/crop/identity material, client/viewer/media/schema 변경을 노출하지 않음을 확인 |
| SAFE-211 | V390 Step 19 structure handoff no-behavior-change boundary | 비대상 | 필요 | 안정화 | `verify-v390-structure-stabilization-handoff`가 `V390-STRUCT-001`~`V390-STRUCT-005`를 behavior-preserving plan으로 이관하고 Event POST/WebRTC DataChannel/SSE/WS metadata/RTSP/WebRTC media path/Auth/Role/Scope/SourceRegistry/PublishedView/Rule/Profile payload 변경을 수행하지 않았음을 확인 |
| SAFE-212 | V390 actual acceptance no-overclaim boundary | 비대상 | 필요 | 안정화 | `verify-v390-test-acceptance-bundle`이 clean worktree에서 throwaway server/ports/account/role-state/browser dependency와 PID/listener/artifact cleanup을 자체 생성·검증하고 build→feature gate→30분→exact 424→Policy v4→조건부 120분→final integrity를 stop-on-first-fail로 연결합니다. Legacy 8-case, 외부 runtime/summary, fixture/dry-run을 actual/UI fulltest/published/release PASS로 승격하지 않습니다 |
| SAFE-213 | V390 incident-to-rule provenance contract guard | 비대상 | 필요 | 안정화 | optional provenance가 없던 기존 rule payload는 유지하고, provenance가 있으면 required source fields, manual-review/no-auto-apply, generated rule ID/save route, raw credential/source URL/frame/prompt/response 비포함을 검증합니다. EventRecord/Event POST/WebRTC/SSE/WS/media schema/path는 변경하지 않습니다 |
| SAFE-214 | V390 deferred owner decision false-PASS boundary | 비대상 | 필요 | 안정화 | `verify-v390-deferred-product-owner-signoff`와 `verify-v390-truthfulness-status-vocabulary`가 CODEOWNERS effective 실제 owner `@dhseo90`, `repository-code-owner`, exact 5개 중 production restore 포함/field smoke 제외, current source SHA·route·schema·UI·false boundary, mixed capability truth와 `post-v3.9-unassigned` dependency를 검증합니다. Re-ID를 전체 미구현으로 낮추거나 역할명-only, 임의 owner, 임의 future version, field/UI/longrun/release PASS로 승격하지 않습니다 |
| SAFE-215 | V390 structure stabilization contract-preservation boundary | 비대상 | 필요 | 안정화 | `verify-v390-structure-stabilization-readiness`가 actual 148-file/declared 74·default active 73 cpp/9-owner/single-target graph, 25 target-violation direction, 8-owner SCC와 6 slice binding을 고정하고 REVIEW4-51 approval과 implementation `not-executed`를 분리합니다. 새 edge/SCC/target drift를 거부하며 9개 contract는 `changeAllowed=false`입니다 |
| SAFE-216 | V390 external field smoke no-device false-PASS boundary | 비대상 | 필요 | 안정화 | `verify-v390-external-field-smoke-no-device-closure`와 `verify-v390-truthfulness-status-vocabulary`가 external network, endpoint probe, credential access, device contact, provider call, artifact 생성이 모두 false이고 TURN/WHEP·ONVIF·external VLM target status가 `conditional-not-run`, field/release PASS claim이 false임을 확인합니다. 외부 실행 evidence가 아닙니다 |
| SAFE-217 | V390 Analysis Registry failed-write no-publish boundary | 비대상 | 필요 | 안정화 | 직접 C++ 제품 owner `WriteAnalysisRegistryFileAtomically`과 `PersistAndPublishLocked`가 profile/rule/VA rule/VLM profile create·update·delete의 candidate를 durable 저장 성공 전 publish하지 않습니다. `verify-v390-analysis-registry-durable-write`는 parent/open/short-write/flush/rename 실패의 HTTP 500, memory GET·registry file bytes·restart GET 불변, `.tmp.*` 0을 확인하며 fault stage는 safe token만 응답하고 storage path/body를 노출하지 않습니다 |

## J. Ops Evidence And Release Readiness

| ID | 기능 | UI 필요 | 테스트 필요 | 테스트 영역 | PASS 기준 |
| --- | --- | --- | --- | --- | --- |
| OPS-035 | v2.3.0 S06 Ops backup/recovery evidence lifecycle | 비대상 | 필요 | 안정화 | 비대상: UI 없어야 정상. `verify-v230-ops-backup-recovery-lifecycle`이 staging drill manifest/checksum/restore-validation-plan, redacted evidence bundle, retention cleanup dry-run/apply/audit를 확인하고 30분/120분/UI 실행 PASS로 대체하지 않음 |
| OPS-036 | V250-S09 incident memory route owner 분리 게이트 | 비대상 | 필요 | 안정화 | `verify-v250-owner-release-readiness`가 event memory/search route owner catalog, release-safe evidence bundle route matcher, release readiness 문서 연결을 확인하되 PR/tag/push/GitHub Release 실행 PASS로 대체하지 않음 |
| OPS-037 | V260-S06 릴리즈 준비 게이트 | 비대상 | 필요 | 안정화 | `verify-v260-owner-release-readiness`가 v2.6.0 feature inventory, UI criteria, release policy/evidence, close-out dry-run companion command를 연결하되 release publish, PR/main/tag/push, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-038 | V270-S06 릴리즈 준비 게이트 | 비대상 | 필요 | 안정화 | `verify-v270-owner-release-readiness`가 v2.7.0 S01~S05 feature inventory, manual UI criteria, release policy/evidence, close-out dry-run companion command를 연결하되 release publish, PR/main/tag/push, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-039 | V280-S00/S01 source-of-truth와 2.x runway 게이트 | 비대상 | 필요 | 안정화 | source `2.8.0`, latest published `v2.7.0`, next source tag `v2.8.0`, 2.x runway/3.0 major boundary 문서가 서로 일치하는지 확인하되 release publish, PR/main/tag/push, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-040 | V280-S07 릴리즈 준비 게이트 | 비대상 | 필요 | 안정화 | `verify-v280-owner-release-readiness`가 v2.8.0 S02~S06 feature inventory, manual UI criteria, release policy/evidence, close-out dry-run companion command를 연결하되 release publish, PR/main/tag/push, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-041 | V290-S00 source-of-truth와 latest published 분리 게이트 | 비대상 | 필요 | 안정화 | `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets`가 source `2.9.0`, latest published `v2.8.0`, current roadmap `v2.9.0 Final 2.x Closure & Compatibility Baseline`을 확인하되 published metadata, PR/main/tag/push, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-042 | V290-S01 2.x final contract freeze 게이트 | 비대상 | 필요 | 안정화 | `verify-v290-final-contract-freeze`가 contract freeze 문서, server command, stream verification, feature inventory, release test records, integrator freeze-baseline 연결을 확인하되 PR/main/tag/push/GitHub Release, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-043 | V290-S02 v2.8 기능군 회귀 묶음 게이트 | 비대상 | 필요 | 안정화 | `verify-v290-v28-regression-bundle`이 `verify-v280-incident-action-readiness-queue`, `verify-v280-approval-gated-rule-draft`, `verify-v280-evidence-intake-field-readiness`, `verify-v280-runtime-evidence-window`, `verify-v280-client-safe-followup-digest`를 현재 source tree에서 재실행하되 release publish, PR/main/tag/push, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-044 | V290-S03 2.x compatibility baseline 게이트 | 비대상 | 필요 | 안정화 | `verify-v290-2x-compatibility-baseline`이 v2.5/v2.6/v2.7 핵심 feature verifier와 `verify-v290-final-contract-freeze`, `verify-v290-v28-regression-bundle`을 현재 source tree에서 재실행하되 owner release readiness, PR/main/tag/push/GitHub Release, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-045 | V290-S04 release test records enforcement 게이트 | 비대상 | 필요 | 안정화 | `verify-v290-release-test-records-enforcement`가 현행 테스트 정의와 버전/실행별 결과의 분리·보존·cleanup/token 정책 및 선택 `--result` 입력의 결과/미실행 구조를 확인. 종료 원장의 존재를 강제하지 않고 deprecated 정의·과거 실패의 보존 의무는 유지하며 실제 안정화/UI/30분/120분/published metadata 실행 완료로 대체하지 않음 |
| OPS-046 | V290-S05 UI fulltest criteria freeze 게이트 | 비대상 | 필요 | 안정화 | `verify-v290-ui-fulltest-criteria-freeze`와 `verify-manual-ui-evidence`가 현행 UI 기준·체크리스트·결과 템플릿 연결을 확인. 정의·결과 구조 검사를 실제 UI 실행, 30분/120분, published metadata, tag/push/GitHub Release 완료로 대체하지 않음 |
| OPS-047 | V290-S06 release evidence hygiene 게이트 | 비대상 | 필요 | 안정화 | `verify-v290-release-evidence-hygiene`, `verify-release-evidence-index`, `verify-script-inventory`가 현행 기록 정책/기능 정의/명령/실제 UI 기준 연결과 PASS/FAIL vs 미실행/제외 경계를 확인하되 release publish, PR/main/tag/push, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-048 | V290-S07 public docs/assets refresh 게이트 | 비대상 | 필요 | 안정화 | `verify-v290-public-docs-assets-refresh`, `verify-docs-ui-assets`, `verify-docs-links`가 공개 첫 화면, docs index, UI guide, docs asset policy, release/version policy를 확인하되 image recapture, release publish, PR/main/tag/push, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-049 | V290-S08 final stabilization run 게이트 | 비대상 | 필요 | 안정화 | `verify-v290-final-stabilization-run`가 release 순서의 build/auth/Ops-Client UI/rule/event/metadata/media-schema/docs-inventory 결과 기록을 확인하되 release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-050 | V290-S09 owner release readiness 게이트 | 비대상 | 필요 | 안정화 | `verify-v290-owner-release-readiness`가 v2.9.0 S00~S09 local readiness, release close-out dry-run, policy/evidence/records/manual UI criteria 연결을 확인하되 release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-051 | V300-S00 v3.0 baseline 게이트 | 비대상 | 필요 | 안정화 | `verify-v300-entry-baseline`가 현행 VERSION/CMake/공개 문서 정합성과 과거 회귀 입력의 source `3.0.0`, latest published `v3.0.0`, 당시 선택 roadmap `v3.0.0 Event Evidence Search MVP` 구분 및 inventory/dispatch 연결을 확인하되 v3.0 기능 구현, release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-052 | V300-S01 Event Evidence Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v300-event-evidence-contract`가 docs/event-evidence-contract.md, sample manifest fixture, stream verification, roadmap, release records, feature inventory, server dispatch 연결을 확인하되 runtime frame capture, encoded clip/playback, VMS archive API, Search DSL, `/ops/events` UI, release publish, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-053 | V300-S03 feature schema privacy 게이트 | 비대상 | 필요 | 안정화 | `verify-v300-feature-schema-privacy`가 docs/event-feature-schema-privacy.md, FeatureSet fixture, stream verification, roadmap, release records, feature inventory, server dispatch 연결을 확인하되 VLM queue/runtime/provider success, Search DSL, `/ops/events` UI, release publish, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-054 | V300-S04 VLM feature queue 게이트 | 비대상 | 필요 | 안정화 | `verify-v300-vlm-feature-queue`가 docs/v300-vlm-feature-queue.md, fixture, analysis smoke, stream verification, roadmap, release records, feature inventory, server dispatch 연결을 확인하되 provider success, Search DSL, `/ops/events` UI, release publish, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-055 | V300-S05 feature-only retention 게이트 | 비대상 | 필요 | 안정화 | `verify-v300-feature-only-retention`가 docs/v300-feature-only-retention.md, fixture, analysis smoke, stream verification, roadmap, release records, feature inventory, server dispatch 연결을 확인하되 Search DSL, Retention/Pin/Cleanup, `/ops/events` UI, release publish, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-056 | V300-S06 search DSL/query convert 게이트 | 비대상 | 필요 | 안정화 | `verify-v300-search-dsl-query-convert`가 docs/v300-search-dsl-query-convert.md, fixture, analysis smoke, stream verification, roadmap, release records, feature inventory, server dispatch 연결을 확인하되 Feature/Search Index, `/ops/events` UI, vector search, release publish, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-057 | V300-S07 feature/search index 게이트 | 비대상 | 필요 | 안정화 | `verify-v300-feature-search-index`가 docs/v300-feature-search-index.md, fixture, analysis smoke, stream verification, roadmap, release records, feature inventory, server dispatch 연결을 확인하되 `/ops/events` UI, vector search, semantic provider rerank, retention cleanup execution, release publish, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-058 | V300-S08 Ops Events UI 게이트 | 비대상 | 필요 | 안정화 | `verify-v300-ops-events-ui`가 `/ops/events` UI shell, eventEvidenceSearch view model, script rendering, CSS, ops smoke, backlog/stream verification/release records/server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, 30분/120분, cleanup execution, release publish 실행 PASS로 대체하지 않음 |
| OPS-059 | V300-S09 retention/pin/cleanup 게이트 | 비대상 | 필요 | 안정화 | `verify-v300-retention-pin-cleanup`가 docs/v300-retention-pin-cleanup.md, fixture, analysis smoke, stream verification, roadmap, release records, feature inventory, server dispatch 연결을 확인하되 destructive 운영 cleanup 실행, UI 풀테스트 직접 조작, 30분/120분, release publish 실행 PASS로 대체하지 않음 |
| OPS-060 | V300-S10 stabilization/release readiness 게이트 | 비대상 | 필요 | 안정화 | `verify-v300-stabilization-release-readiness`가 현행 기능 정의·독립 명령·local companion 안내와 실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, 30분/120분, published metadata, PR/main/tag/GitHub Release 실행 PASS로 대체하지 않음 |
| OPS-061 | V310-S00 v3.1 baseline 게이트 | 비대상 | 필요 | 안정화 | `verify-v310-entry-baseline`가 현행 VERSION/CMake/공개 문서 정합성과 과거 회귀 입력의 source `3.1.0`, latest published `v3.1.0`, 당시 선택 roadmap `v3.1.0 Encoded Event Clip and Safe Sharing Expansion` 구분 및 inventory/dispatch 연결을 확인하되 v3.1 기능 구현, release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-062 | V310-S01 Encoded Event Clip Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v310-event-clip-contract`가 docs/v310-encoded-event-clip-contract.md, sample encoded clip manifest fixture, 현행 검증 안내, feature inventory, server dispatch 연결을 확인하되 runtime encoder generation, replay UI, VMS archive API, cleanup execution, release publish, UI/longrun 실행 PASS로 대체하지 않음 |
| OPS-063 | V310-S03 Replay Timeline UI 게이트 | 비대상 | 필요 | 안정화 | `verify-v310-replay-timeline-ui`가 `/ops/events` UI shell, replayTimeline view model, script rendering, CSS, ops smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, 30분/120분, client digest, scoped API, cleanup execution, release publish 실행 PASS로 대체하지 않음 |
| OPS-064 | V310-S05 Scoped Integrator Search API 게이트 | 비대상 | 필요 | 안정화 | `verify-v310-scoped-integrator-search-api`가 `/client/api/views/{id}/events/search` route, integrator role guard, `event:read:{viewId}` scope gate, redacted digest payload, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, 30분/120분, cleanup execution, vector search, release publish 실행 PASS로 대체하지 않음 |
| OPS-065 | V310-S06 Operator Feature Correction 게이트 | 비대상 | 필요 | 안정화 | `verify-v310-operator-feature-correction`가 `/ops/events` correction UI shell, review state persistence, alias/reanalysis request fields, product script/CSS, ops smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, 30분/120분, cleanup execution, vector search, release publish 실행 PASS로 대체하지 않음 |
| OPS-066 | V310-S08 Retention/Export Hardening 게이트 | 비대상 | 필요 | 안정화 | `verify-v310-retention-export-hardening`가 encoded clip lifecycle cleanup, release-safe export bundle encoded media exclusion, `export-bundle` audit coverage, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, 30분/120분, vector search, destructive operational cleanup, release publish 실행 PASS로 대체하지 않음 |
| OPS-067 | V310-S07 Optional Vector Search 게이트 | 비대상 | 필요 | 안정화 | `verify-v310-optional-vector-search`가 optional vector fixture, EventFeatureSearchIndex optional vector API/report, analysis-state smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 provider embedding calls, UI 풀테스트 직접 조작, 30분/120분, client/viewer 노출, release publish 실행 PASS로 대체하지 않음 |
| OPS-068 | V310-S09 stabilization/release readiness 게이트 | 비대상 | 필요 | 안정화 | 현행 기능 정의·독립 명령 및 기존 동반 검증/close-out dry-run의 안내·server dispatch 연결을 확인한다. `verify-v310-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| OPS-069 | V320 Step 1 v3.2 baseline 게이트 | 비대상 | 필요 | 안정화 | `verify-v320-entry-baseline`가 현행 VERSION/CMake/공개 문서 정합성과 과거 회귀 입력의 source `3.2.0`, latest published `v3.2.0`, 당시 선택 roadmap `v3.2.0 Operations Resolution Workspace` 구분 및 inventory/dispatch 연결을 확인하되 v3.2 기능 구현, release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-070 | V320 Step 2 Resolution State Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v320-resolution-state-contract`가 `/ops/api/events/reviews`의 `media-server.ops.resolution-state.v1`, status/reason/close-reopen lifecycle catalog, review JSONL persistence, resolution audit, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 Unified Ops Events Workspace, UI 풀테스트 직접 조작, 30분/120분, operator assignment flow, client digest, search/metrics, published metadata PASS로 대체하지 않음 |
| OPS-071 | V320 Step 3 Unified Ops Events Workspace 게이트 | 비대상 | 필요 | 안정화 | `verify-v320-unified-ops-events-workspace`가 `/ops/events` UI shell, unifiedResolutionWorkspace view model, resolution queue/detail/timeline script rendering, CSS, ops smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 Evidence Quality Layer, Source Reliability Context, AI Review Quality Context, Operator Resolution Flow, Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| OPS-072 | V320 Step 4 Evidence Quality Layer 게이트 | 비대상 | 필요 | 안정화 | `verify-v320-evidence-quality-layer`가 `/ops/events` evidence quality UI, `unifiedResolutionWorkspace.evidenceQuality` view model, completeness/confidence/replay coverage hint, CSS, ops smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 Source Reliability Context, AI Review Quality Context, Operator Resolution Flow, Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| OPS-073 | V320 Step 5 Source Reliability Context 게이트 | 비대상 | 필요 | 안정화 | `verify-v320-source-reliability-context`가 `/ops/events` source reliability UI, `unifiedResolutionWorkspace.sourceReliability` view model, source health/recent failure/operator recheck hint, CSS, ops smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하고, `verify-v320-source-reliability-runtime-sample`이 실행 중인 서버에서 fixture EventRecord item의 개별 `sourceReliability` 샘플과 cleanup을 확인하되 AI Review Quality Context, Operator Resolution Flow, Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| OPS-074 | V320 Step 6 AI Review Quality Context 게이트 | 비대상 | 필요 | 안정화 | `verify-v320-ai-review-quality-context`가 `/ops/events` AI review quality UI, `unifiedResolutionWorkspace.aiReviewQuality` view model, correction/review signal, uncertainty reason, quality badge, CSS, ops smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 Operator Resolution Flow, Action Readiness Checklist, Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| OPS-075 | V320 Step 7 Operator Resolution Flow 게이트 | 비대상 | 필요 | 안정화 | `verify-v320-operator-resolution-flow`가 `/ops/events` operator resolution UI, `unifiedResolutionWorkspace.operatorResolutionFlow` view model, nested write payload, `operator-resolution-flow-update` audit, CSS, ops smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 Action Readiness Checklist, Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| OPS-076 | V320 Step 8 Action Readiness Checklist 게이트 | 비대상 | 필요 | 안정화 | `verify-v320-action-readiness-checklist`가 `/ops/events` action readiness UI, `unifiedResolutionWorkspace.actionReadinessChecklist` view model, rule draft/evidence bundle/notification readiness checklist, CSS, ops smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 Client-safe Resolution Digest, Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| OPS-077 | V320 Step 9 Client-safe Resolution Digest 게이트 | 비대상 | 필요 | 안정화 | `verify-v320-client-safe-resolution-digest`가 `/client/api/views/{id}/events` `resolutionDigest`, client live/dashboard/events renderer, CSS, ops/client smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 Resolution Search & Metrics, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| OPS-078 | V320 Step 10 Resolution Search & Metrics 게이트 | 비대상 | 필요 | 안정화 | `verify-v320-resolution-search-metrics`가 `/ops/events` resolution search metrics UI, unifiedResolutionWorkspace.resolutionSearchMetrics view model, active filters/saved view presets/operations metrics, CSS, ops smoke, 현행 기능 정의/검증 안내/server dispatch 연결을 확인하되 Stabilization and Release Readiness, UI 풀테스트 직접 조작, 30분/120분, published metadata PASS로 대체하지 않음 |
| OPS-079 | V320 Step 11 Stabilization and Release Readiness 게이트 | 비대상 | 필요 | 안정화 | 현행 기능 정의·독립 명령 및 기존 동반 검증/close-out dry-run의 안내·server dispatch 연결을 확인한다. `verify-v320-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| OPS-080 | V330 Step 1 v3.3 baseline 게이트 | 비대상 | 필요 | 안정화 | `verify-v330-entry-baseline`가 현행 VERSION/CMake/공개 문서 정합성과 과거 회귀 입력의 source `3.3.0`, latest published `v3.2.0`, 당시 선택 roadmap `v3.3.0 Live Source Reliability Workspace` 구분 및 inventory/dispatch 연결을 확인하되 v3.3 기능 구현, release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-081 | V330 Step 2 Source Registry Snapshot and Identity 게이트 | 비대상 | 필요 | 안정화 | `verify-v330-source-registry-snapshot-identity`가 SourceViewRegistry read model, `/ops/api/source-registry/snapshot` Ops-only route, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 source registry write, PublishedView write, viewer/client 노출, onboarding quality, reliability timeline, incident correlation, recovery queue, client digest, search/metrics, release publish, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-082 | V330 Step 3 Source Onboarding Quality Summary 게이트 | 비대상 | 필요 | 안정화 | `verify-v330-source-onboarding-quality-summary`가 SourceViewRegistry read model, `/ops/api/source-registry/onboarding-quality` Ops-only route, `/ops/sources` summary hook, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 source registry write, PublishedView write, viewer/client 노출, reliability timeline, incident correlation, recovery queue, client digest, search/metrics, release publish, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-083 | V330 Step 4 Reliability Timeline and Health History 게이트 | 비대상 | 필요 | 안정화 | `verify-v330-reliability-timeline-health-history`가 `/ops/api/source-registry/reliability-timeline` Ops-only route, `/ops/sources` timeline/history UI, current source health snapshot, source-health-state-change Ops audit history, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 source registry write, PublishedView write, viewer/client 노출, incident correlation, recovery queue, client digest, search/metrics, release publish, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-084 | V330 Step 5 Incident-to-Source Correlation Layer 게이트 | 비대상 | 필요 | 안정화 | `verify-v330-incident-source-correlation-layer`가 `/ops/api/events/reviews` incidentSourceCorrelation view model, `/ops/events` source cause/closure impact/source handoff UI, CSS, ops smoke, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 source registry write, PublishedView write, viewer/client 노출, EventRecord/Event POST/API/schema/media 변경, recovery queue, client digest, search/metrics, release publish, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-085 | V330 Step 6 Operator Recheck and Recovery Queue 게이트 | 비대상 | 필요 | 안정화 | `verify-v330-operator-recheck-recovery-queue`가 `/ops/api/events/reviews` operatorRecheckRecoveryQueue view model, `/ops/events` failed-only recheck/retry candidate/recovery checklist/dry-run/operator note UI, CSS, ops smoke, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 source registry write, PublishedView write, viewer/client 노출, EventRecord/Event POST/API/schema/media 변경, persistent recovery queue write, client digest, search/metrics, release publish, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-086 | V330 Step 7 Client-safe Source Status Digest 게이트 | 비대상 | 필요 | 안정화 | `verify-v330-client-safe-source-status-digest`가 `/client/api/views/{id}/events` sourceStatusDigest, client live/dashboard/events renderer, CSS, ops/client smoke, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 source registry write, PublishedView write, viewer/client 범위 밖 노출, EventRecord/Event POST/API/schema/media 변경, search/metrics, release publish, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-087 | V330 Step 8 Operator Runbook and Reliability Handoff 게이트 | 비대상 | 필요 | 안정화 | `verify-v330-operator-runbook-reliability-handoff`가 `docs/live-source-health.md`의 현행 계약·UI/config/backup 인계·검증 정책·기능 정의·실제 명령 연결을 확인하며, 색인 도달성은 `verify-docs-links`로 별도 확인함. 종료된 backlog/실행 원장을 요구하지 않고 search/metrics, real backup/restore, release publish, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-088 | V330 Step 9 Source Reliability Search and Metrics 게이트 | 비대상 | 필요 | 안정화 | `verify-v330-source-reliability-search-metrics`가 `/ops/api/source-registry/reliability-search-metrics` Ops-only route, `/ops/sources` source health filters/saved reliability views/reconnect-stale-offline metrics UI, CSS, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 source registry write, PublishedView write, saved view write, viewer/client 노출, API/schema/media 변경, Ops Backup and Recovery Source Handoff, release publish, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-089 | V330 Step 10 Ops Backup and Recovery Source Handoff 게이트 | 비대상 | 필요 | 안정화 | `verify-v330-ops-backup-recovery-source-handoff`가 `/ops/api/source-registry/backup-recovery-handoff` Ops-only route, `/ops/sources` handoff input/recovery validation plan UI, CSS, backup guide, backlog/stream verification/release records/feature inventory/server dispatch 연결을 확인하되 source registry write, PublishedView write, backup artifact persistence, real backup/restore, automatic recovery, viewer/client 노출, API/schema/media 변경, release publish, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-090 | V330 Step 11 Stabilization and Release Readiness 게이트 | 비대상 | 필요 | 안정화 | 현행 기능 정의·독립 명령 및 기존 동반 검증/close-out dry-run의 안내·server dispatch 연결을 확인한다. `verify-v330-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| OPS-091 | V340 Step 1 v3.4 baseline 게이트 | 비대상 | 필요 | 안정화 | `verify-v340-entry-baseline`가 현행 VERSION/CMake/공개 문서 정합성과 과거 회귀 입력의 source `3.4.0`, latest published `v3.4.0`, 선택 roadmap `v3.4.0 Operations Continuity Drill Workspace` 구분 및 inventory/dispatch 연결을 확인하되 v3.4 기능 구현, release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-092 | V340 Step 2 Continuity Drill Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v340-continuity-drill-contract`가 `/ops/api/source-registry/continuity-drill/contract` Ops-only route, recovery drill schema, v3.3 handoff 입력, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 Recovery Candidate Package, Staging Restore Validation Harness, release publish, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-093 | V340 Step 3 Recovery Candidate Package 게이트 | 비대상 | 필요 | 안정화 | `verify-v340-recovery-candidate-package`가 `/ops/api/source-registry/recovery-candidate-package` Ops-only route, SourceRegistry/PublishedView/source health/EventRecord/audit context read model, redaction, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 production restore, release publish, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-094 | V340 Step 4 Staging Restore Validation Harness 게이트 | 비대상 | 필요 | 안정화 | `verify-v340-staging-restore-validation-harness`가 temporary staging runtime validation, package marker, backlog/stream verification/release records/inventory/server dispatch 연결을 확인하되 production write, release publish, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-095 | V340 Step 5 Source Health Replay and Drift Diff 게이트 | 비대상 | 필요 | 안정화 | `verify-v340-source-health-replay-drift-diff`가 `/ops/api/source-registry/source-health-replay-drift-diff` Ops-only route, handoff source health, fresh source health, stale/offline/reconnect/warning drift summary, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 Ops UI, automatic recovery, evidence export, release publish, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-096 | V340 Step 6 Ops Continuity Drill Workspace UI 게이트 | 비대상 | 필요 | 안정화 | `verify-v340-ops-continuity-drill-workspace-ui`가 `/ops/sources` read-only workspace, renderer/CSS, client 비노출, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 approval-gated checklist, client digest, evidence export, release publish, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-097 | V340 Step 7 Approval-Gated Recovery Checklist and Audit 게이트 | 비대상 | 필요 | 안정화 | `verify-v340-approval-gated-recovery-checklist-audit`가 `/ops/api/source-registry/approval-gated-recovery-checklist` Ops-only route, `/ops/sources` checklist UI, renderer/CSS, client 비노출, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 automatic recovery, client digest, evidence export, release publish, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-098 | V340 Step 8 Client-safe Maintenance Digest 게이트 | 비대상 | 필요 | 안정화 | `verify-v340-client-safe-maintenance-digest`가 client maintenance digest API/UI, renderer/CSS, ops/client smoke, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 evidence export, field bridge, release publish, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-099 | V340 Step 9 Drill Evidence Export and Cleanup Manifest 게이트 | 비대상 | 필요 | 안정화 | `verify-v340-drill-evidence-export-cleanup-manifest`가 `/ops/api/source-registry/drill-evidence-export-cleanup-manifest` Ops-only route, `/ops/sources` redacted manifest UI, CSS, ops/client smoke, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 cleanup 실행, artifact export 실행, field bridge, release publish, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-100 | V340 Step 10 Field Bridge Condition Gates 게이트 | 비대상 | 필요 | 안정화 | `verify-v340-field-bridge-condition-gates`가 `/ops/api/source-registry/field-bridge-condition-gates` Ops-only route, `/ops/sources` condition gate UI, CSS, ops/client smoke, 현행 기능 정의/계약 식별자/검증 안내/server dispatch 연결을 확인하되 ONVIF 실기기, external WHEP/TURN, real cloud/VLM provider field smoke 실행, endpoint probe, provider call, release publish, UI 풀테스트, 30분/120분을 PASS로 대체하지 않음 |
| OPS-101 | V340 Step 11 Stabilization and Release Readiness 게이트 | 비대상 | 필요 | 안정화 | 현행 기능 정의·독립 명령 및 기존 동반 검증/close-out dry-run의 안내·server dispatch 연결을 확인한다. `verify-v340-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| OPS-102 | V350 Step 1 v3.5 baseline 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-entry-baseline`가 현행 VERSION/CMake/공개 문서 정합성과 과거 회귀 입력의 source `3.5.0`, latest published `v3.4.0`, 선택 roadmap `v3.5.0 Live Operations Control Plane` 구분 및 inventory/dispatch 연결을 확인하되 v3.5 기능 구현, release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-103 | V350 Step 2 Live Operations Graph Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-live-operations-graph-contract`가 `/ops/api/live-operations/graph` Ops-only route, EventRecord/SourceRegistry/PublishedView/source health/continuity drill/client impact graph, redaction boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 command plan, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-104 | V350 Step 3 Operations Command Plan Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-operations-command-plan-contract`가 `/ops/api/live-operations/command-plan` Ops-only route, source recheck/recovery/maintenance/client notice/rule follow-up 후보, draft-only/no-execution boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 incident handoff, staged change apply, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-105 | V350 Step 4 Incident-to-Command Handoff 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-incident-to-command-handoff`가 `/ops/api/events/reviews` selected detail handoff, `/ops/events` renderer marker, source cause/continuity drill/command plan draft, read-only boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 staged change apply, UI 풀테스트 직접 조작, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-106 | V350 Step 5 Staged Change Plan and Impact Preview 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-staged-change-plan-impact-preview`가 `/ops/api/live-operations/staged-change-plan-impact-preview` Ops-only route, source/view/rule follow-up staging candidates, impact preview, blockers, no-apply boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 source/view/rule write, client notice 발송, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-107 | V350 Step 6 Ops Command Workspace UI 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-ops-command-workspace-ui`가 `/ops` dashboard command workspace shell, renderer/CSS, graph/command/staged/review read model 연결, client 비노출, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 command execution, UI 풀테스트 직접 조작, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-108 | V350 Step 7 Drill Run Ledger and Plan Comparison 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-drill-run-ledger-plan-comparison`이 `/ops/api/live-operations/drill-run-ledger` route, `/ops` ledger UI, drill run id/operator note/blocker/evidence refs/previous run diff, append-only boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 drill run write, command execution, UI 풀테스트 직접 조작, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-109 | V350 Step 8 Client Impact Forecast 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-client-impact-forecast`가 client impact forecast API/UI/schema, viewer-safe redaction boundary, Ops/Client smoke marker, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 notice 상태 노출, command execution, UI 풀테스트 직접 조작, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-110 | V350 Step 9 Client-safe Operations Notice 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-client-safe-operations-notice`가 client operations notice API/UI/schema, status/timeline-only redaction boundary, Ops/Client smoke marker, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 export bundle, field evidence, command execution, UI 풀테스트 직접 조작, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-111 | V350 Step 10 Operations Export Bundle and Handoff Map 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-operations-export-bundle-handoff-map`이 `/ops/api/live-operations/export-bundle-handoff-map` Ops-only route, `/ops` dashboard export bundle/handoff map UI, release-safe boundary, CSS, ops/client smoke, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 artifact export 실행, handoff write, field smoke/provider call, command execution, UI 풀테스트 직접 조작, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-112 | V350 Step 11 Field Evidence Intake 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-field-evidence-intake`가 `/ops/api/live-operations/field-evidence-intake` Ops-only route, `/ops` dashboard field evidence intake UI, redaction/not-run boundary, CSS, ops/client smoke, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 field smoke 실행, endpoint probe, credential probe, provider call, command execution, UI 풀테스트 직접 조작, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-113 | V350 Step 12 VLM-assisted Ops Explanation 게이트 | 비대상 | 필요 | 안정화 | `verify-v350-vlm-assisted-ops-explanation`이 `/ops/api/live-operations/vlm-assisted-explanation` Ops-only route, `/ops` dashboard VLM-assisted Ops Explanation UI, default-off/no-call boundary, CSS, ops/client smoke, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 VLM/provider 실행, command execution, operator review write, UI 풀테스트 직접 조작, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-114 | V350 Step 13 Stabilization and Release Readiness 게이트 | 비대상 | 필요 | 안정화 | 현행 기능 정의·독립 명령 및 기존 동반 검증/close-out dry-run의 안내·server dispatch 연결을 확인한다. `verify-v350-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| OPS-115 | V360 Step 1 v3.6 baseline 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-entry-baseline`가 현행 VERSION/CMake/공개 문서 정합성과 과거 회귀 입력의 source `3.6.0`, latest published `v3.6.0`, 선택 roadmap `v3.6.0 Operations Simulation and Safe Apply Readiness` 구분 및 inventory/dispatch 연결을 확인하되 v3.6 기능 구현, release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-116 | V360 Step 2 Simulation Input Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-simulation-input-contract`가 `/ops/api/live-operations/simulation/input-pack` Ops-only route, EventRecord/SourceRegistry/PublishedView/command plan/staged plan input pack, no-write boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 simulation run, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-117 | V360 Step 3 Operations Simulation Run Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-operations-simulation-run-contract`가 `/ops/api/live-operations/simulation/run-contract` Ops-only route, simulation route family, run schema, result envelope, no-run boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 dry-run 실행 결과, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-118 | V360 Step 4 Command Plan Dry-run Simulator 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-command-plan-dry-run-simulator`가 `/ops/api/live-operations/simulation/command-plan-dry-run` Ops-only route, source recheck/recovery/maintenance/client notice/rule follow-up dry-run, no-execution boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 command execution, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-119 | V360 Step 5 Source/Rule Impact Diff 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-source-rule-impact-diff`가 `/ops/api/live-operations/simulation/impact-diff` Ops-only route, source health/event risk/client impact diff, no-apply boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 source/rule apply, client notice 발송, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-120 | V360 Step 6 Safe Apply Readiness Gate 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-safe-apply-readiness-gate`가 `/ops/api/live-operations/simulation/safe-apply-readiness` Ops-only route, ready/blocked/approval-needed/field-needed/not-run 상태와 blocker, no-auto-apply boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 automatic apply, field smoke, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-121 | V360 Step 7 Ops Simulation Workspace UI 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-ops-simulation-workspace-ui`가 `/ops` dashboard simulation workspace shell, renderer/CSS, input/run/dry-run/impact/readiness read model 연결, client 비노출, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, command execution, safe apply, client notice 발송, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-122 | V360 Step 8 Simulation Run Ledger and Comparison 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-simulation-run-ledger-comparison`이 `/ops/api/live-operations/simulation/run-ledger` Ops-only route, `/ops` ledger UI, simulation run id/input ref/result diff/operator note/previous run comparison, append-only boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 simulation execution, operator note write, client notice 발송, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-123 | V360 Step 9 Client Notice Preview 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-client-notice-preview`가 `/ops/api/live-operations/simulation/client-notice-preview` Ops-only route, `/ops` preview UI, maintenance/degraded/recovering viewer-safe notice preview, preview-only boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 client notice send/persist, viewer payload 변경, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-124 | V360 Step 10 Rule/VA What-if Replay Pack 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-rule-va-what-if-replay-pack`이 `/ops/api/live-operations/simulation/rule-va-what-if-replay-pack` Ops-only route, `/ops` what-if UI, EventRecord/VA fixture 기반 threshold/preset/scenario 후보 비교, no-apply boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 rule apply, EventRecord write, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-125 | V360 Step 11 Simulation Export Bundle 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-simulation-export-bundle`이 `/ops/api/live-operations/simulation/export-bundle` Ops-only route, `/ops` export bundle UI, simulation input/output/blocker/handoff refs, redacted release-safe boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 artifact export/file write/handoff write, field smoke/provider call, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-126 | V360 Step 12 Field Evidence Simulation Adapter 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-field-evidence-simulation-adapter`가 `/ops/api/live-operations/simulation/field-evidence-adapter` Ops-only route, `/ops` adapter UI, ONVIF/external WHEP-TURN/cloud-VLM conditional/not-run evidence, no-field-execution boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 field smoke, endpoint/credential probe, provider call, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-127 | V360 Step 13 VLM-assisted Simulation Explanation 게이트 | 비대상 | 필요 | 안정화 | `verify-v360-vlm-assisted-simulation-explanation`이 `/ops/api/live-operations/simulation/vlm-assisted-explanation` Ops-only route, `/ops` simulation workspace VLM-assisted Simulation Explanation UI, default-off/no-call boundary, CSS, ops/client smoke, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 VLM/provider 실행, simulation 실행, operator review write, UI 풀테스트 직접 조작, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-128 | V360 Step 14 Stabilization and Release Readiness 게이트 | 비대상 | 필요 | 안정화 | 현행 기능 정의·독립 명령 및 기존 동반 검증/close-out dry-run의 안내·server dispatch 연결을 확인한다. `verify-v360-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| OPS-129 | V370 Step 1 v3.7 baseline 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-entry-baseline`가 현행 VERSION/CMake/공개 문서 정합성과 과거 회귀 입력의 source `3.7.0`, latest published `v3.7.0`, 선택 roadmap `v3.7.0 Site-Aware Operations and Safe Runbook Control Plane` 구분 및 inventory/dispatch 연결을 확인하되 v3.7 기능 구현, release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-130 | V370 Step 2 Site / Source Group Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-site-source-group-contract`가 `/ops/api/site-operations/source-group-contract` Ops-only route, site/sourceGroup/zone/viewGroup read model, no-write boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 source/view write, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-131 | V370 Step 3 Site-Aware Source Registry Projection 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-site-aware-source-registry-projection`가 `/ops/api/site-operations/source-registry-projection` Ops-only route, SourceRegistry/PublishedView site projection, redaction boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 source/view write, viewer/client 노출, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-132 | V370 Step 4 Site Health Rollup 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-site-health-rollup`이 `/ops/api/site-operations/health-rollup` Ops-only route, source health site/group rollup, offline/degraded/recovering/field-needed 상태, no-recovery boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 field smoke, automatic recovery, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-133 | V370 Step 5 Site Impact Graph 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-site-impact-graph`가 `/ops/api/site-operations/impact-graph` Ops-only route, EventRecord/source health/PublishedView/client impact site graph, redaction boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 source/view/EventRecord/Ops audit/client/media mutation, viewer/client 노출, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-134 | V370 Step 6 Site Simulation Input Pack 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-site-simulation-input-pack`이 `/ops/api/site-operations/simulation-input-pack` Ops-only route, v3.6 simulation input/result envelope와 site projection/impact graph 연결, no-run/no-persist boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 simulation 실행, source/view/rule/EventRecord/Ops audit/client/media mutation, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-135 | V370 Step 7 Cross-Site Safe Apply Readiness 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-cross-site-safe-apply-readiness`가 `/ops/api/site-operations/cross-site-safe-apply-readiness` Ops-only route, affected clients/blocker/approval-needed/field-needed 상태, no-apply/no-client-exposure boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 safe apply, field smoke, client notice, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-136 | V370 Step 8 Runbook Template Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-runbook-template-contract`가 `/ops/api/site-operations/runbook-template-contract` Ops-only route, source recheck/maintenance/rule draft/client notice template contract, no-write boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 runbook instance persist, approval ticket write, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-137 | V370 Step 9 Runbook Instance Ledger 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-runbook-instance-ledger`가 `/ops/api/site-operations/runbook-instance-ledger` Ops-only route, runbookId/siteId/status/operator note/previous run comparison append-only ledger projection, no-write boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 runbook instance persist, operator note write, approval ticket write, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-138 | V370 Step 10 Approval Ticket Workflow 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-approval-ticket-workflow`가 `/ops/api/site-operations/approval-ticket-workflow` Ops-only route, approval/hold/reject/field-needed 상태, reviewer/reason/audit link read-only projection, no-write boundary, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 approval ticket write, reviewer assignment write, approval decision persist, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-139 | V370 Step 11 Site Operations Workspace UI 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-site-operations-workspace-ui`가 `/ops` dashboard site operations workspace shell, renderer/CSS, site list/health rollup/runbook queue/impact detail read model 연결, client 비노출, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, source/view/runbook/approval write, client notice send, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-140 | V370 Step 12 Client Notice by Site/View Group 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-client-notice-by-site-view-group`가 `/ops/api/site-operations/client-notice-by-site-view-group` Ops-only route, site/view group notice preview, delivery queue preview, no-send/no-persist boundary, dashboard renderer/CSS, client 비노출, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, client notice 발송, viewer payload 변경, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-141 | V370 Step 13 Rule/VA What-if by Site 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-rule-va-what-if-by-site`가 `/ops/api/site-operations/rule-va-what-if-by-site` Ops-only route, site-scoped rule threshold/scenario 후보, EventRecord/VA fixture refs, no-apply/no-write boundary, dashboard renderer/CSS, client 비노출, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, rule apply, EventRecord write, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-142 | V370 Step 14 Field Evidence Attachment 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-field-evidence-attachment`가 `/ops/api/site-operations/field-evidence-attachment` Ops-only route, ONVIF/external WHEP/TURN/cloud/VLM conditional evidence attachment, runbook/approval refs, no-execution/no-write boundary, dashboard renderer/CSS, client 비노출, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, field smoke, endpoint/provider 실행, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-143 | V370 Step 15 Limited Safe Execution Pilot 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-limited-safe-execution-pilot`가 `/ops/api/site-operations/limited-safe-execution-pilot` Ops-only route, source recheck/notice queue lowest-risk pilot 후보, approval gate state, execution preview, no-execution/no-write boundary, dashboard renderer/CSS, client 비노출, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, source recheck 실행, notice queue write/send, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-144 | V370 Step 16 Outcome Reconciliation 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-outcome-reconciliation`가 `/ops/api/site-operations/outcome-reconciliation` Ops-only route, pre-simulation/post-execution source/event/client impact diff, pending/not-run boundary, dashboard renderer/CSS, client 비노출, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, pilot execution, source recheck 실행, notice queue write/send, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-145 | V370 Step 17 Export / Handoff Bundle 게이트 | 비대상 | 필요 | 안정화 | `verify-v370-export-handoff-bundle`가 `/ops/api/site-operations/export-handoff-bundle` Ops-only route, site/runbook/evidence/approval/outcome refs, redacted release-safe bundle, handoff map, dashboard renderer/CSS, client 비노출, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, artifact/file/handoff write, execution, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-146 | V370 Step 18 Stabilization and Release Readiness 게이트 | 비대상 | 필요 | 안정화 | 현행 기능 정의·독립 명령 및 기존 동반 검증/close-out dry-run의 안내·server dispatch 연결을 확인한다. `verify-v370-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| OPS-147 | V380 Step 1 v3.8 baseline 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-entry-baseline`가 현행 VERSION/CMake/공개 문서 정합성과 과거 회귀 입력의 source `3.8.0`, latest published `v3.8.0`, 선택 roadmap `v3.8.0 Operator-Gated Action Pilot & Outcome Loop` 구분 및 inventory/dispatch 연결을 확인하되 v3.8 기능 구현, release publish, PR/main/tag/push, UI 풀테스트, 30분/120분, field smoke 실행 PASS로 대체하지 않음 |
| OPS-148 | V380 Step 2 Ops Action Route Boundary 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-ops-action-route-boundary`가 `/ops/api/actions/route-boundary` Ops-only route, v3.8 action route catalog, v3.5 live-operations/v3.7 site-operations projection 분리, no-store guard, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 action execution, request/approval/readiness persist, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-149 | V380 Step 3 Action Capability Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-action-capability-contract`가 `/ops/api/actions/capability-contract` Ops-only route, allowed/denied action catalog, required role/scope, idempotency policy, immutable schema boundary, no-store guard, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 action execution, request/approval/readiness persist, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-150 | V380 Step 4 Action Request Ledger Contract 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-action-request-ledger-contract`가 `/ops/api/actions/request-ledger` Ops-only route, actionRequestId/siteId/runbookId/requestedBy/status/createdAt/idempotencyKey, append-only/read-only policy, no-store guard, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 request write, action execution, request/approval/readiness persist, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-151 | V380 Step 5 Approval Decision Gate 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-approval-decision-gate`가 `/ops/api/actions/approval-decision-gate` Ops-only route, approve/hold/reject/field-needed state, reviewer, reason, auditRef, stale decision guard, no-store guard, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 decision write, action execution, request/approval/readiness persist, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-152 | V380 Step 6 Action Readiness Preflight 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-action-readiness-preflight`가 `/ops/api/actions/readiness-preflight` Ops-only route, capability/approval/field evidence/source health/client impact/duplicate request blocker, readiness state, no-store guard, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 readiness execution/result persist, action execution, request/approval persist, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-153 | V380 Step 7 Source Recheck Action Pilot 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-source-recheck-action-pilot`가 `/ops/api/actions/source-recheck-pilot` Ops-only route, source health recheck request, dry execution result envelope, readiness refs, pilot blocker state, no-store guard, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 source recheck execution, source health write, action result persist, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-154 | V380 Step 8 Client Notice Draft Queue 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-client-notice-draft-queue`가 `/ops/api/actions/client-notice-draft-queue` Ops-only route, viewer-safe notice draft, queue preview, delivery blocker, redaction boundary, readiness/pilot refs, no-store guard, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 client notice delivery, notice draft persist, notice queue write, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-155 | V380 Step 9 Rule Draft Action Package 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-rule-draft-action-package`가 `/ops/api/actions/rule-draft-package` Ops-only route, rule threshold/scenario 후보, draft package, review checklist, apply blocker, readiness/notice refs, no-store guard, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 rule/scenario apply, rule draft persist, rule/profile registry write, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-156 | V380 Step 10 Ops Action Control Workspace UI 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-ops-action-control-workspace-ui`가 `/ops` dashboard shell, `renderV380OpsActionControlWorkspace`, `refreshV380OpsActionControlWorkspace`, action route refs, CSS, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, action execution, request/approval/readiness persist, source recheck, notice send, rule apply, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-157 | V380 Step 11 Client-safe Action Notice Preview 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-client-safe-action-notice-preview`가 client events/dashboard payload, `renderClientActionNoticePreview`, client live/dashboard/events renderer, CSS, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, client notice send/persist/queue write, action execution, source recheck, rule apply, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-158 | V380 Step 12 Outcome Observer 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-outcome-observer-reconciliation`이 `/ops/api/actions/outcome-reconciliation`, `renderV380OutcomeObserverReconciliation`, source/EventRecord/client/rule outcome diff UI, CSS, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, action execution, source recheck, client notice send, rule apply, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-159 | V380 Step 13 Action Receipt Bundle 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-action-receipt-bundle`이 `/ops/api/actions/receipt-bundle`, `renderV380ActionReceiptBundle`, redacted receipt bundle/handoff map/redaction review UI, CSS, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, artifact/file/handoff write, action execution, source recheck, client notice send, rule apply, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-160 | V380 Step 14 Field Connector Evidence Package 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-field-connector-evidence-package`가 `/ops/api/actions/field-connector-evidence-package`, `renderV380FieldConnectorEvidencePackage`, connector evidence package/condition refs UI, CSS, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, field smoke, endpoint/credential probe, provider/cloud call, action execution, source/view/EventRecord/Ops audit write, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-161 | V380 Step 15 Default-off Action Explanation 게이트 | 비대상 | 필요 | 안정화 | `verify-v380-default-off-action-explanation`이 `/ops/api/actions/default-off-explanation`, `renderV380DefaultOffActionExplanation`, default-off explanation summary UI, CSS, 현행 기능 정의·계약 식별자·검증 안내·실제 server dispatch 연결을 확인하되 UI 풀테스트 직접 조작, VLM/provider/runtime call, action execution, source/view/EventRecord/Ops audit write, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-162 | V380 Step 16 Stabilization and Release Readiness 게이트 | 비대상 | 필요 | 안정화 | 현행 기능 정의·독립 명령 및 기존 동반 검증/close-out dry-run의 안내·server dispatch 연결을 확인한다. `verify-v380-stabilization-release-readiness`는 종료 기록을 요구하지 않는 정적 준비 검사이며 UI 풀테스트·30분/120분·published metadata·release action·field smoke 실행 PASS를 대신하지 않는다. |
| OPS-163 | V390 Step 0 Source Baseline Alignment 게이트 | 비대상 | 필요 | 안정화 | `verify-v390-entry-baseline`이 현행 문서 정합성과 v3.9 source / v3.8 published 회귀 입력·기능 ID·실제 명령 연결을 확인한다. `verify-release-metadata`, `verify-docs-links`, `verify-docs-ui-assets`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`의 개별 검사 책임을 유지하며 discovery/dev·UI·장시간·공개 실행을 대체하지 않는다 |
| OPS-164 | V390 Step 2 Feature Completion Inventory/Discovery Gate | 비대상 | 필요 | 안정화 | `verify-v390-feature-completion-inventory`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 v3.9 feature completion inventory scaffold와 user review gate를 연결하되 실제 discovery 완료, 기능 구현, 구조 안정화 구현, 테스트 방식 전환 구현, UI 풀테스트, 30분/120분, published metadata, PR/main/tag/GitHub Release 실행 PASS로 대체하지 않음 |
| OPS-165 | V390 Step 3 User Review Gate / 개발 순서 확정 | 비대상 | 필요 | 안정화 | `verify-v390-user-review-gate`가 역사 회귀 입력과 현행 기능 정의·명령 dispatch·정책 연결을 검사하며 현재 작업 승인·개발 완료는 not-assessed로 보고하고 실제 UI·장시간·공개·릴리즈 실행 PASS를 주장하지 않음 |
| OPS-166 | V390 Step 7 UI wrapper/result schema 오판 방지 gate | 비대상 | 필요 | 안정화 | `verify-v390-evidence-test-gate-prep`, `verify-ui-fulltest-one-shot`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 wrapper result schema와 manual UI 문서 경계를 연결하되 wrapper PASS를 UI 풀테스트 직접 조작, 30분/120분, manual result, release 실행 PASS로 대체하지 않음 |
| OPS-167 | V390 Step 8 feature inventory coverage wording gate | 비대상 | 필요 | 안정화 | `verify-v390-evidence-test-gate-prep`, `verify-feature-inventory-coverage`, `verify-project-inventory`, `verify-script-inventory`가 coverage mapping을 `covered/missing`으로 기록하고 `not-execution-evidence` 경계를 확인하되 기능 실행/테스트 PASS로 대체하지 않음 |
| OPS-168 | V390 R1/V390-ADD1-10 AI-minimized server longrun first-fail gate | 비대상 | 필요 | 안정화 | `verify-v390-server-longrun`, `verify-v390-server-longrun-runner-contract`, `verify-v390-evidence-test-gate-prep`, `verify-runtime-media-longrun-trigger-matrix`, `verify-longrun-separation`, `verify-rc-release-gate`가 delegated exact phase/case manifest, global ID/order/uniqueness/count, 첫 실패 즉시 중단, later case `not-run`, context/stderr/reproduction failure report를 runner/fixture contract로 확인하되 실제 30분/120분 longrun 실행 evidence가 아닙니다 |
| OPS-169 | V390 UI automation / Policy v4 evidence qualification gate | 비대상 | 필요 | 안정화 | exact native runner/coverage와 `verify-ui-fulltest-evidence-policy-v4`가 423 positive+1 negative route의 provenance, completion oracle, role·viewport·theme, artifact integrity/redaction/visual/replay/cleanup을 판정합니다. Unsupported 0 readiness와 pass 0/not-run 424 execution은 분리되며 actual 전수와 교차 의무가 닫히기 전 전체 UI PASS가 아님 |
| OPS-170 | V390 Step 11 ONVIF provider status gate | 비대상 | 필요 | 안정화 | `verify-v390-onvif-credential-provider-status`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 `/ops/api/onvif/credential-provider-status`, `/ops/sources` 상태 표시, roadmap/release records/inventory/server dispatch 연결을 확인하되 ONVIF 실기기 credential success, persistent secret store, source/view persist, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-171 | V390 ONVIF source/view atomicity gate | 비대상 | 필요 | 안정화 | `verify-v390-onvif-source-view-atomicity`, `verify-v390-onvif-live-import-persist-decision`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 paired route, recoverable journal, crash/restart/retry 행렬, byte/existence/mode 보존, UI/roadmap/release/dispatch를 확인하되 one-shot import persist, ONVIF 실기기 success, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-172 | V390 Step 13 VLM draft bridge decision gate | 비대상 | 필요 | 안정화 | `verify-v390-vlm-rule-suggestion-draft-bridge`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 `/ops/api/vlm/rule-suggestion-draft-bridge`, `/ops/rules` bridge status, roadmap/release records/inventory/server dispatch 연결을 확인하되 rule/profile write, auto-apply, provider/runtime call, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-173 | V390 VLM promotion trust boundary gate | 비대상 | 필요 | 안정화 | `verify-v390-vlm-promotion-trust-boundary`, `verify-v390-vlm-evaluation-promotion-guard`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 14개 HTTP promotion, 7개 structural save rejection, 13개 restart full-contract/structure quarantine, canonical provenance readback, no-write-on-reject를 확인하되 runtime/provider 호출, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-174 | V390 Step 15 backup/recovery validation handoff gate | 비대상 | 필요 | 안정화 | `verify-v390-backup-recovery-handoff-validation`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 `/ops/api/source-registry/staging-restore-validation-handoff`, `/ops/sources` checklist/result artifact status, roadmap/release records/inventory/server dispatch 연결을 확인하되 production restore, automatic recovery, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-175 | V390 Step 16 action execution deferral gate | 비대상 | 필요 | 안정화 | `verify-v390-action-execution-deferral-decision`, `verify-v380-ops-action-control-workspace-ui`, `verify-v380-default-off-action-explanation`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 `/ops/api/actions/execution-deferral-decision`, `/ops` deferral decision UI, roadmap/release records/inventory/server dispatch 연결을 확인하되 action execution, source recheck, client notice send, rule apply, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-176 | V390 Step 17 field evidence bridge gate | 비대상 | 필요 | 안정화 | `verify-v390-conditional-field-ai-decisions`, `verify-v380-field-connector-evidence-package`, `verify-v350-field-evidence-intake`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 `/ops/api/field-evidence/bridge-decision`, `/ops` field evidence bridge UI, roadmap/release records/inventory/server dispatch 연결을 확인하되 field smoke, endpoint/provider execution, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-177 | V390 Re-ID readiness consistency gate | 비대상 | 필요 | 안정화 | `verify-v390-reid-readiness-consistency`, `verify-v390-conditional-field-ai-decisions`, `verify-reid-advanced-tracking`, `verify-analysis-state`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 공용 readiness owner, C++ capability 2종, HTTP 10개 case, Ops UI, roadmap/release records/dispatch를 확인하되 실제 ONNX session 성공, identity search, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-178 | V390 Step 19 Structure Stabilization Handoff 게이트 | 비대상 | 필요 | 안정화 | `verify-v390-structure-stabilization-handoff`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 structure handoff plan, backlog, v390 inventory, stream verification, release records/evidence 연결을 확인하되 실제 route/API/UI extraction, manual UI archive split, VLM contract index implementation, UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |
| OPS-179 | V390 actual acceptance bundle 실행 게이트 | 비대상 | 필요 | 안정화, 30분 | Current canonical command는 output root만 받아 throwaway server/ports/account/role-state/browser dependency를 자체 준비하고 build, current feature commands, 실제 30분, exact 424 v4 producer, owned server/artifact cleanup, Policy qualification, 조건부 120분, final integrity/report를 실행합니다. Contract fixture는 actual duration/UI evidence가 아니며 published metadata/release action을 실행하지 않습니다 |
| OPS-180 | V390 incident-to-rule provenance closure gate | 비대상 | 필요 | 안정화 | `verify-v390-vlm-incident-rule-provenance`가 candidate API→Ops draft→generated rule payload→save/readback/restart chain, duplicate/nested scope 거부, reload 시 current EventRecord/observation 재대조를 검증합니다. 실제 provider evaluation 실행이나 auto rule apply evidence가 아닙니다 |
| OPS-181 | V390 deferred product owner sign-off gate | 비대상 | 필요 | 안정화 | `verify-v390-deferred-product-owner-signoff`와 `verify-v390-truthfulness-status-vocabulary`가 machine-readable `accountable-owner-decision-record`, 실제 owner `@dhseo90`, production restore와 model-backed Re-ID capability truth, source evidence, 구조화 후속 dependency를 대조합니다. Current execution은 `not-executed`이고 owner sign-off는 구현·field/UI/longrun/release 실행 PASS가 아닙니다 |
| OPS-182 | V390 structure stabilization readiness gate | 비대상 | 필요 | 안정화 | `verify-v390-structure-stabilization-readiness`가 실제 source/CMake와 승인된 파일별 의존 정책에서 관측한 production·C++·owner·CMake target을 current graph·execution ledger와 대조하고, target violation 0·SCC 0·internal separation true를 검증합니다. 과거 completion snapshot은 별도로 보존합니다 |
| OPS-183 | V390 external field smoke no-device closure gate | 비대상 | 필요 | 안정화 | `verify-v390-external-field-smoke-no-device-closure`와 `verify-v390-truthfulness-status-vocabulary`가 field `conditional-not-run`과 field/release claim false를 대조합니다. 실제 external field smoke나 field/release PASS evidence가 아닙니다 |
| OPS-184 | V390 Analysis Registry durable write gate | 비대상 | 필요 | 안정화 | 직접 C++ 제품 owner `AnalysisRegistryMutationErrorResponse`와 `verify-v390-analysis-registry-durable-write`, `verify-analysis-state`, `verify-project-inventory`, `verify-feature-inventory-coverage`, `verify-script-inventory`가 mode-preserving temp write/file fsync/rename/parent fsync, typed persistence error, HTTP 500, 12×9 fault 및 12×3 crash/restart/stale-temp recovery 계약을 확인하되 UI 풀테스트, 30분/120분, release publish PASS로 대체하지 않음 |

## Completed Exact-ID Coverage Review

2026-07-11에 기존 984개 기능 행을 대조했고 V390-REVIEW2-21에서 `SAFE-217`/`OPS-184`를 추가해 현재 986개 기능 행을 `test/fixtures/project_feature_implementation_evidence.json`
`media-server.feature-implementation-evidence.v2` manifest와 1:1 대조했습니다. 이 완료는
content-addressed owner/route-control/action/state/readback 5-edge와 verifier assertion,
reviewer-bound semantic digest 확인이며
제품 테스트 실행 PASS가 아닙니다. 현행 manifest 갱신은
[검증 정책](stream-verification.md#검증-정책)의 독립 REVIEW4 승인 경로를 따릅니다.
일반 `--refresh-manifest`는 승인 정보를 잃을 수 있어 거부하며 새 승인을 만들지 않습니다.
기본 verifier는 read-only로 source context와 relation drift를 검사합니다.

| 대조 항목 | exact-ID 결과 | 검증 경계 |
| --- | ---: | --- |
| 기능 ID 집합 | 986/986 | inventory와 manifest의 ID, section, feature, UI 필요, 테스트 영역이 완전 일치 |
| 코드 로직 owner/route-control/action/state/readback | 986/986 | exact file/symbol/content context hash와 5-edge chain, 행별 고유 semantic digest/reason; 실행 PASS 아님 |
| 제품 UI route/control/state anchor | 441/441 | UI 필요/간접 또는 UI absence boundary 행별 screen route, product UI action owner, exact selector 또는 비대상 사유; 직접 클릭 PASS 아님 |
| manual UI exact case | 424/424 | 테스트 영역 `UI` 행별 동일 `manualUiCaseId`; 실행 결과 없이 PASS 아님 |
| 안정화 semantic verifier assertion | 986/986 | `validateSemanticItem`/`validateReview3CallChain`이 5개 role/edge, content locator, reviewer/chain digest를 검증하며 missing edge, ID-only, generic/unrelated owner를 거부 |
| 30분 mapping | 50/50 | `verify-v390-server-longrun --duration-minutes 30`, current 986-row manifest에서 자동 산출, 사용자 명시 승인 전 미실행 |
| 120분 mapping | 7/7 | `verify-v390-server-longrun --duration-minutes 120`, 사용자 명시 승인 전 조건부 미실행 |
| manifest negative fixture | 15/15 | 기존 11개와 missing reviewed chain, duplicate bulk reason, unrelated SAFE-140, generic RULE-017 owner를 거부 |
| semantic closure contract | 19/19 | 986 reviewed/unique reason, 알려진 2건 교정, 자동 selector 봉쇄와 wrong role/anchor/edge/digest/reviewer/generic owner negative를 독립 확인 |

정적 대조는 `./server.sh verify-feature-implementation-evidence`와
`./server.sh verify-feature-inventory-coverage`로 수행합니다. `coverageStatus=covered`는
mapping coverage만 뜻하고 `executionEvidenceStatus=not-execution-evidence`를 유지합니다.
누락 ID, 존재하지 않는 source/UI/verifier anchor, legacy `verify-predev` current mapping은
release gate에서 FAIL합니다. 네 테스트 영역 밖 분류도 거부합니다.

## Script Inventory Boundary

이 문서는 기능별 UI 필요 여부와 테스트 영역을 관리합니다. `server.sh` command dispatch, `scripts/internal/*`, `scripts/examples/*`, helper script 전체 목록은 `./server.sh verify-script-inventory`가 전용 검증 기준입니다. script 파일 하나하나를 기능 row로 다시 나열하지 않습니다.

## S10 3C-5.3b 실제 파일·복구 사전등록

| 기능 ID | 기능/경계 | 안정화 | 30분 | 120분 | UI | 합격 기준 |
| --- | --- | --- | --- | --- | --- | --- |
| S10-F01 | 실제 정상 완료 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 기존 H264 fixture→writer→selector→Intent→실제2출력→Ready→publish→원자commit→Complete, 파일hash·출처·자원해제 |
| S10-F02 | 출력 독립 시간축·출처 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | output PTS/duration 독립epoch·ns timebase·Event class·unknown UTC, AU/VCL/visible hash/90k 잔차 및 요청/실제/미충족 그대로 보존 |
| S10-F03 | Intent 생성 전 중단 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 생성 전 재시작은 소유 파일 없음 확인 후 Failed, 렌더 재시도 없음 |
| S10-F04 | create/receipt 사이 중단 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 파일 존재만으로 소유 추정 금지; Unknown blocker·보호/예약 유지·자동 삭제 없음 |
| S10-F05 | receipt 후 중단 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 정확한 root/parents/dev/inode/attempt 및 nlink1·상한 확인 후 소유partial 정리→Failed |
| S10-F06 | Ready 중단 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 실제 검증 Ready 재시작은 재렌더 없이 hash 대조·게시·원자commit·정리 수렴 |
| S10-F07 | 각 output link 중단 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 두 출력 각각 linkat 직후 nlink2 동일inode 쌍 재시작·양 부모fsync·나머지publish 수렴 |
| S10-F08 | 게시 내구 후 중단 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 모든 게시 뒤 commit 전 재시작은 동일 검증파일만 commit |
| S10-F09 | Committed 중단 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 출력/출처/job 단일mutation과 source/output 보호 유지·임시정리 후 Complete |
| S10-F10 | cleanup 중단 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 각 temp unlink·attempt/job 디렉터리 삭제·terminal 저장 직전 중단을 포함하며 Complete/Failed cleanup 모두 부재를 안전하게 증명해 재시작 수렴 |
| S10-F11 | hash/누락/foreign 파일 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | Ready hash변경·누락·동명foreign·symlink·FIFO·추가hardlink·root/parent교체는 비차단 regular 검사와 overwrite/unlink금지·blocker |
| S10-F12 | 엄격 원장 전이 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | receipt/Ready/Commit/Complete strict parser·unknown/불완전/ID충돌·중첩 output order 위조 거부 및SQLite/fallback/checkpoint 동등 |
| S10-F13 | terminal tombstone | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | Complete output 보존삭제 후 재시작/Run은 재생성하지 않음 |
| S10-F14 | 취소·용량·기록 상한 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 취소·30초budget·출력합계 cap·4MiB provenance 초과는 성공절단 금지, 소유cleanup 확인 후Failed |
| S10-F15 | 단일 실행·동시 호출 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 같은 catalog service 소유1개·동시Run 거부·active snapshot 최대8개와 초과 명시, 중복 상태 멱등 |
| S10-F16 | 복구 시작 순서 | 승인 focused/영향 회귀 | S11 최종 cut | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | catalogOpen 보호·예약 복원→service Reconcile→후속 retention/producer 순서만fixture검증; production기본연결 제외 |

## S10 3C-5.4 opt-in 이벤트 통합 사전등록

| 기능 ID | 기능 | 안정화 | 30분 | 120분 | UI | 독립 oracle |
| --- | --- | --- | --- | --- | --- | --- |
| S10-E01 | 실제 H264 decoder 이벤트 2출력 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 실제 encoder/writer와 RawVideoDecoder callback 직접 증거→DispatchEventRecords→reference→job Complete→2개 output ID/file decode·출처; packet 합성 증거와 구분 |
| S10-E02 | 정상 단일 출력 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 단일 원본 요청의 실제 파일과 job/output 목록·전체 요청 충족 |
| S10-E03 | 부분 출력 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 일부 confirmed와 외부 unknown을 보존한 partial job/output; verified와 fully 분리 |
| S10-E04 | post-roll 증거 갱신 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 동일 source/channel/ns/generation provider의 후행 직접 증거와 finalize snapshot 갱신으로 완전 출력 |
| S10-E05 | 대기 timeout | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 유한 steady/시도 예산 종료는 unknown이며 시간 경과를 coverage로 사용하지 않음 |
| S10-E06 | namespace/generation 경계 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 새 namespace·세대·track 불일치 provider를 합성/재라벨링하지 않고 미확인 보존 |
| S10-E07 | immutable 요청 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | start/end/pre/post·원본 generation·namespace와 media/UTC 축을 reference/job까지 그대로 보존 |
| S10-E08 | 동일 snapshot UTC 선택 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 원본 snapshot에서 순수 range helper를 사용하며 unknown/unplaced/복수 후보를 숨기지 않음 |
| S10-E09 | 멱등/선택 갱신 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 같은 reference/selection은 동일 job/output ID; 선택 갱신은 새 job·이전 결과 목록 유지 |
| S10-E10 | continuous 원본 adapter | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 같은 source/channel의 continuous만 포함; 자신의 derived Event output 재선택 제외 |
| S10-E11 | 삭제/손상/unindexed | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 동일 catalog 잠금의 segment/binding/lifecycle/deleted 대조; 삭제·손상·결박부재를 숨겨 complete로 만들지 않음 |
| S10-E12 | 원자 quota/disk admission | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 양수 총 예약과 기존 retention admission; 부족·provider 실패 시 파일 생성 없음 |
| S10-E13 | 큐 포화/접수 종료 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 유한 queue/evidence 상한과 stop 이후 신규 reference Put/Submit 금지, 기존 managed 보존·대기 상태 명시 |
| S10-E14 | 실행 중 stop 취소 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 단일 worker service Run 취소→join, cleanup 전 자원 release 금지·무한 재시도 없음 |
| S10-E15 | 재시작 Ready/소실 대기 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 내구 Ready는 기존 파일로 복구하고 Intent 전 메모리 증거 소실은 발명/재렌더 없이 unknown |
| S10-E16 | terminal tombstone 현재 가용성 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | historical Complete와 현재 output availability 분리·삭제 파일 재생성 없음 |
| S10-E17 | clip/fallback/공개 불변 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | managed 내부 기본 false flag로 접수된 요청만 clip fallback/실패 집계/RecordFallback 억제, snapshot hook 유지. 서비스 미주입 재생성 및 accepted 후 resolver nullopt/불일치/예외/미주입에서도 기존 내구 소유권 유지(신규 Put/접수 없음). reference link ID·내부 전체 목록·EventRecord 작성 당시 상태 분리; 공개 필드 추가/사후 재작성 없음 |
| S10-E18 | provider/입력 상한 오류 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 다른 source/channel·과대 증거·provider 예외 거부; 누적 원본256초과/관련소수 성공과 실제 관련256초과 거부를 구분 |
| S10-E19 | 직접 영향 회귀 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 기존 legacy event·consumer connection/reference·관측·writer·retention 및 build. C414/C418/C422/C423의 승인된 미주입 error/영속 reference link/managed=false 예상값으로 변경하며 기존 저장·공개·fallback assertions 유지. bridge 직접 링크 runner 4개에 신규 내부 worker 의존 cpp와 기존 gst-video 연결; 5.3b 전수는 인계만으로 재실행하지 않음 |
| S10-E20 | 내구 accepted 소유권 | 승인 focused/직접 영향 | S11 최종 cut·미실행 | 조건부·이번 미승인 | 비대상: UI 없어야 정상 | 실제 slot 확보→canonical reference accepted mutation→worker 공개; 확인된 미접수는 managed=false, 원장 비권위/소유권 조회 불가면 unknown+legacy 억제(접수 성공 아님). 중복/충돌·SQLite/fallback/rebuild·재시작 no-job unknown 및 legacy 비반환 |

## S10 3D-2 D01 숫자 참조

| 기능 ID | 기능/검증 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| D01-10 | 128/129 및 문자·경로 제약 | focused | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |
| D01-11 | 실제 metadata 생성 ID 위조 거부 | focused | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |
| D01-01 | consumer 숫자 참조: 007 source/channel 원문 serialize/parse 왕복 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 최종 cut 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |
| D01-02 | 잘못된 참조: 빈 값·slash/backslash·경로 이탈 거부 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 최종 cut 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |
| D01-03 | 생성 ID 구분: reference/owner/namespace 숫자-only 거부 유지 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 최종 cut 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |
| D01-04 | order 참조: journal 예약과 strict parser 숫자 channel 왕복 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 최종 cut 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |
| D01-05 | 생성 order ID: request/segment 숫자-only 거부 유지 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 최종 cut 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |
| D01-06 | 실제 writer: 자체 H264 입력→관리 writer finalized segment/binding 숫자 원문 보존 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 최종 cut 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |
| D01-07 | catalog consumer: 숫자 channel 저장·목록 조회 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 최종 cut 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |
| D01-08 | range/location: 숫자 channel media/UTC 입력 허용, 공백 상태를 미디어 있음으로 승격하지 않음 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 최종 cut 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |
| D01-09 | 내구 재개방: 새 journal/catalog에서 원본 segment 및 consumer 숫자 참조 유지 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 최종 cut 조건부, 이번 미승인 | 비대상: UI 없어야 정상 |

## S10 3D-2 D02 기본 구성

| 기능 ID | 기능/검증 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| D02-10 | 실제 default 후행 finalize와16s/cap60s/초기null provider | focused/build | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |
| D02-11 | canonical raw key→numeric context, 공개 원문 보존·모순 거부 | focused | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |
| D02-01 | 자동 store identity: empty managed root 난수 ID 생성·다른 root 구별·재개방 ID 유지·명시 ID 계약 유지 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |
| D02-02 | marker/lease 안전성: 충돌 ID·손상/unknown marker·legacy nonempty 거부, lease 동시 소유 거부·init 복구 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |
| D02-03 | bounded 증거 cache: 실제 OnResult snapshot source/channel/ns 결박·4096/capacity·try-lock publication/query, stop namespace 삭제 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |
| D02-04 | 후행 event 증거: history의 초기 decoded null에서도 같은 namespace cache 갱신으로 실제 job 생성·후행 요청 충족 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |
| D02-05 | V2 startup 검사: finalized V2 열거→실제 미디어/hash 검사→손상 Mark, 경로/metadata 변경·job 보호 시 안전 거부 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |
| D02-06 | opt-in 구성: off 비녹화/on 실제 numeric channel managed writer·consumer observation/event→파일·catalog 결과. 기존 public timeline을 새 결과 oracle로 사용하지 않음 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |
| D02-07 | 복구 선행: catalog/보호·예약→ready/deletion→derived bounded reconcile 잔여 blocker 검사→producer 순서 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |
| D02-08 | 종료 수명: 신규 접수 차단→cancel/join→의존 해제, stop 중 작업·재시작과 소유 temp 정리 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |
| D02-09 | 직접 영향 회귀: managed journal/catalog/writer/consumer/provider/startup/retention 관련 focused와 build. D01 유효 증거는 인계만으로 반복하지 않음 | focused/build/직접 영향 회귀 | 미승인·미실행 | S11 조건부, 이번 미승인 | 비대상: 내부 구성 |

## S10 3D-3 C 화면 소비 사전 등록

각 oracle은 [C 실행 전 정의](release-artifacts/v4.1.0/s10-public-consumption/C-definition.md)에 보존한다. 실제 브라우저는 사용자 제외이며 아래 VM 검증으로 대체하지 않는다.

| 기능 ID | 기능/검증 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| D3C-01 | UTC 0 문자열 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-02 | null 시간 별도 목록 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-03 | 잘못된 날짜 경계 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-04 | 항목 독립 선택 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-05 | 부분 중첩 원본 보존 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-06 | 페이지 바깥 이벤트 우선 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-07 | 원본 보기 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-08 | 독립 페이지 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-09 | 요청 축 구별 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-10 | 추정 시각 안내 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-11 | 파일 시작 재생 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-12 | 미지원 형식 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-13 | 상태 분리 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-14 | 늦은 조회 응답 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-15 | known 빈·unknown 존재 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-16 | 잘못된 응답 수량 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| D3C-17 | 공개 정보 제한 | Node VM/DOM focused | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |
| I31-R01/R02 기존 7개 | metadata·조회 실패·빈 목록·불가 선택·늦은 metadata·무선택 error·선택 error | 동일 Node 회귀 | 미승인·미실행 | S11 최종 cut 조건부·이번 미승인 | 실제 브라우저 사용자 제외 |

### V420-L01/L02 카탈로그 어댑터 focused 기대값

R90 변경 범위: 실제 capture→재검증 사이의 다른 채널 확정/삭제는 선택 범위의 후보·부재·재생
의존성을 바꾸지 않을 때 준비를 유지한다. 관련 신규 관측/원본 상태·authority 변경은 재준비/거부한다.
유한 변경 추적의 coverage 유실은 성공/Absent가 아니며 rebuild 또는 거부다. `python3 scripts/internal/verify_recording_search_scope.py --output <새 소유 절대경로>`는
`recording_search_scope_smoke.cpp`의 고정 latch를 실제 application/reader 경로에만 연결한다. 원본 변경,
권한·cursor·resource 거부와 full phase off의 제한 실패 요약을 source/application 직접 검사에서 대조한다.
현재 600초 통합은 2녹화/4검색·A60초 최대10회·기존 예산을 유지하며 실제 반복 A까지 별도 판정한다.
120분/UI는 이 내부 변경의 직접 검사로 대체하지 않는다.


`recording_search_source_smoke.cpp`: 닫힌 카탈로그·빈 채널 거부 시 출력 보존, 빈 정상 결과, 저장 locator의 UTC/PTS, locator 없는 관측의 unknown 유지, 동일 revision 포인터 재사용, 관측만 추가한 delta, 1,024개 변화 이력 초과 시 재구축, 채널 집합 변경 시 이전 채널 제거를 검사한다. 손상 변경은 진행 중 batch를 무효화하고 새 모델 상태에 반영하되 보관 모델은 유지한다. 관련 신규 관측은 시간 해석뿐 아니라 후보 멤버십을 바꾸므로 진행 중 batch를 무효화한다. 재개방은 새 source identity로 재구축하고 SQLite 사용/미사용 모두 같은 원장 결과를 낸다. 검색 전후 원장 바이트 일치를 확인한다. 이 검사는 실제 파일 재생이나 generation backend 전체 검증을 대체하지 않는다.

V420-L02의 V2 경로는 겹치는 UTC mapping별 hit/PTS/uncertainty 보존, unknown UTC에서 미디어 축 유지, deletion-pending 반영, tombstone 후 모든 mapping 제거, SQLite 재개방에서 삭제 hit 부활 없음과 원장 바이트 불변을 독립 검사한다.

V420-L01/L02 generation 연결은 실제 generation 원장/카탈로그에 참조 관측을 기록하고 원본 sample의 PTS→UTC 점 구간(100,000,000ns, 길이 1ns), 없는 generation의 unknown, active 원장 바이트 불변, SQLite 사용/미사용 재개방 identity 변경과 기존 모델 보존을 검사한다. 기존 projection 값 fixture를 재사용하되 그 suite와 private probe는 실행하지 않는다.

V420-F01~10 모델 필터 focused는 동일 관측 AND/목록 OR, 채널 중복 정규화와 전역 정렬, 반개구간의 직전/시작/끝 표본, 분석 없는 녹화, namespace가 다른 같은 track ID, exact case, 연결 이벤트의 event+behaviour 동시 조건, scenario 이름과 rule ID 구분, unknown 별도 건수, 잘못된 시간/한도/빈 값/행동 namespace의 원자 거부를 검사한다. 실제 이벤트 저장소의 연결 검증은 별도 어댑터 검사에서 수행한다.

V420-F08~10 이벤트 저장소 통합: 실제 EventRecord 조회에서 최소 사실만 추출하고 기존 JSON 응답 유지, 연결 ID/channel/track/epoch 일치, scenario 필터 반영, catalog revision이 같아도 새 검색의 이벤트 갱신, 동일 중복 합치기·충돌 거부, 손상/부분 줄/10,000행 초과·행 한도 전 8MiB 초과의 원자 실패, 빈 원장의 근거 제거를 검사한다. 검색의 typed 읽기는 8MiB와 10,000행 중 먼저 도달하는 한도에서 incomplete다.

V420-C01~03 focused: 시간 동률/channel/ID/unknown 순서, 전체 known/unknown 건수 유지, 정규화 동치 질의, cursor 재요청의 동일 페이지, 다른 사용자/scope/limit/시간/필터/unknown 조건 거부, MAC 변조/schema/재시작 거부, 새 관측·제거 후 기존 멤버십 보존, 299초 허용/300초 만료, snapshot 수·합산 byte 축출/byte admission 원자 실패와 기존 snapshot 보존, 빈 결과, 만료 시간 산술 overflow 거부를 검사한다. OpenSSL 미지원은 서명 없는 cursor를 만들지 않고 명시 실패한다. 현재 권한·삭제/재생 건강도 재검사는 8단계 요청 경계가 담당한다.

V420-E01/E02 우선 선택 값 검사: 같은 source/store/epoch/segment/timebase 구간만 대체, partial 양쪽 잔여 원본 보존, 이벤트 중첩의 안정 ID 선택, 입력 순서/중복 불변, 원본 identity 불명·다른 원본·건강도/출처 미검증의 fallback, 관측 점의 시작/끝 반개구간, 전체 포함 clipping, invalid/candidate 4,096개 초과 원자 거부. 이 값 검사는 실제 파일 건강도/파생 job의 출처 읽기 검증을 대신하지 않는다.

V420-E01/E02 실제 미디어 연결: 기존 GStreamer 30-frame fixture의 원본과 파생 job을 생성하여 intent 제외, job 완료 전후 source revision 무효화, 현재 재생 가능한 출력과 검증된 원본 media-ns coverage, 부분 이벤트 밖 원본 tail 유지, 출력 파일 부재 제외/복구 후 재검사, 기존 timeline 1,000행 page 상한 불변을 확인한다. 격리 임시 저장소·동기 job 한 번만 사용하며 서버/포트 없이 종료 후 전체 소유 fixture를 제거한다.

V420-P01/P03 원본 seek focused: 30fps 12-frame/7초 source PTS 원점의 실제 MP4를 기록하고 현재 file evidence를 검증하여 6번째 frame의 파일 위치를 산출한다. 전체 독립 디코딩의 6번째 frame hash와 실제 accurate seek 뒤 frame hash를 비교하고 시각 오차가 한 frame duration 이내인지 확인한다. 표본 PTS 다음 1ns의 native 구간 소속도 확인한다. 다른 채널/표현 불가 시간/범위 밖/파일 부재는 원자 거부한다. 파생 출력 seek와 브라우저 UI는 별도 검사다.

V420-P03의 기본 10fps mux fixture는 현재 file-evidence profile 미지원 시 explicit seek-unavailable을 검사한다. 원인 진단은 생성된 MP4의 movie/track timescale을 직접 읽어 30fps 지원 fixture와 대조하며 원본이나 검증 정책을 수정하지 않는다.

V420-P02 파생 seek focused: 실제 Complete job의 원본 AU→출력 AU 대응을 현재 MP4 SHA/VCL/PTS와 대조하고 GStreamer stream time으로 변환한다. 서로 다른 원본 GOP의 출력마다 accurate seek frame hash를 별도로 디코딩한 원본 frame hash와 비교하며 한 frame duration 오차 이내를 확인한다. intent/다른 채널/다른 원본/미결박 출력/실제 범위 밖/파일 부재는 거부하고 복구 후 재확인한다. FD offset은 pread 기반 기존 media reader가 유지한다.


### V420-A01/A02 application 통합 기대값

실제 V2 원본·partial 파생 파일을 사용해 검색의 구간 분할 후 중복 없는 페이지 순회,
정규화 동치 질의, 다른 사용자/scope/조건 cursor 거부, snapshot 밖 hit 거부,
seek 응답의 실제 출력 URL·위치, 출력 소실 시 원본 fallback을 확인한다.
잘못된 필드·빈 cursor·범위·limit를 거부하고 혼합 무권한 채널은 source 읽기 전에 전체 거부한다.
공개 응답에 저장소 경로·source/store/epoch·job·인증 자료가 없는지 검사한다.
application 직접 호출은 실제 HTTP 역할 검증을 대신하지 않으며 HTTP는 별도 실행한다.

V420-A01/A02 HTTP 연결은 기존 격리 `--http-auth` fixture에서 admin/operator 정상,
viewer·ops/source scope 누락·미인증·혼합 채널 거부, cross-user cursor, 정확한 전체 페이지 건수,
비노출·no-store, hit membership와 실제 protected media Range 응답을 독립 확인한다.
기존 인증·녹화 HTTP 회귀도 같은 서버 실행에서 유지한다. 릴리즈 UI/장시간 검사가 아니다.

V420-C02/P03의 ResolveHit는 후속 페이지의 정상 hit, 다른 사용자/scope, 모델에는 있지만 질의에
포함되지 않은 hit, 299초/300초 만료 및 실패 출력 불변을 검사한다. V420-A01은 기존 정책이 허용하는
event/metadata scope를 가진 integrator의 실제 로그인 후 search/seek 두 경로 거부도 직접 확인한다.

### V420-U01 구조화 검색 UI 변경 영역

`/ops/events`의 `opsSearchForm`에서 카메라 복수 선택·현지 시간·6개 메타데이터 필터,
시간 미확인 포함·페이지 크기를 제출한다. 정상/빈 결과/잘못된 시간/권한/만료 상태와
다음 페이지를 확인한다. 결과 선택은 snapshot hit seek와 현재 media URL만 사용하며,
빠른 선택 변경·조건 변경 뒤 늦은 응답이나 loadedmetadata가 이전 위치를 적용하지 않아야 한다.
기존 녹화 타임라인·원본 보기와 primary nav는 유지한다. 390/1440 폭 light/dark에서
변경 폼·결과·플레이어 전체 표시와 실제 검색→선택→재생을 직접 확인한다.

V420-U01 비동기 경계는 실제 UI script 블록의 단기 VM 검사로 응답 순서를 제어한다.
이전 검색 응답이 새 결과를 덮지 않음, 오래된 seek가 새 파일 URL/위치를 덮지 않음,
입력 무효화 후 metadata가 위치를 복원하지 않음, 만료가 파일을 로드하지 않음을 확인한다.
이는 위 브라우저 직접 검증을 보완하며 실제 브라우저 실행으로 보고하지 않는다.

### V420-K01~03 최종 개발 회귀

기존 v1 golden fixture의 baseline Git blob과 현재 바이트를 대조하고 기존 contract reader 검사를
실행한다. 기존 public timeline/media 검사는 현재 runtime에 연결하여 시간·상태·권한·hold와
삭제 보호를 확인한다. 별도 concurrent fixture는 실제 30fps 90-frame managed writer에
검색 요청을 병행하고 packet 전진, 최종 3개 GOP 세그먼트·검색 결과·현재 파일 건강도를 확인한다.
동시 구조 변경의 503은 명시 미준비이며 성공으로 집계하지 않는다. 쓰기 종료 후 최종 검색은 반드시
200/3개여야 한다. 검색 코드가 media/source callback에 연결되거나 source worker를 생성하지
않는지는 누적 diff와 소비 경계로 별도 대조한다. 장시간 안정성·누수 검사의 대체가 아니다.

V420-K01은 수정하지 않은 v1 segments/observations golden을 현행 catalog/search reader에 입력해
녹화2구간, person/track/event/zone/rule 복합관측1건, 정확한 UTC2500ms/PTS315000/90000 timebase,
exclusive query end를 대조한다. metadata-only golden에 미디어가 있다고 주장하지 않는다.

### V420 후속 F08/U01/K03 직접 영향 검사

F08: 확인된 일치는 다른 참조 누락에도 유지한다. 일치가 없고 질의의 event 조건에 필요한
연결 사실이 빠졌으면 `search-event-evidence-incomplete`로 원자 실패한다. 충분한 불일치,
다른 채널/시간/객체/track/zone/rule로 제외된 관측, behaviour 없는 검색은 정상 처리한다.
동일 이벤트 AND, 잘못된 channel/track/epoch·epoch 부재, 권한 거부와 공개 503 안내를 검사한다.
불완전 최초 검색은 snapshot을 게시하지 않고 기존 cursor는 membership을 유지한다.

U01: currentTime 설정 직후 탐색 중, 지연 seeked와 현재 위치/readyState/seeking/error 확인 뒤
완료, 다른 선택·같은 URL의 다른 시점·취소/재검색 뒤 stale metadata/seeked/error 무시,
범위/잘못된 target/seek-unavailable/현재 위치와 같은 target을 VM에서 독립 검사한다.
실제 브라우저에서는 기존 원본/파생 fixture의 변경 검색 화면만 짧게 확인한다.
seeked 확인을 표시 frame hash 정확성 검증으로 간주하지 않는다.

K03: 실제 application Search를 1/1000/10000 관측과 실제 녹화 파일로 호출한다.
최초/불변 새 검색/관측 추가/녹화 확정 또는 삭제 후/기존 cursor를 같은 필터·page size로
비교하며 전체 건수와 독립 ID 기대값을 확인한다. 준비와 요청 시간, 모델 논리 bytes,
후보·실제 파일 수, 재구축 경계를 구분한다. 기존 수단으로 직접 관측 못한 파일 검사 횟수는
추정하지 않는다. 단기 writer 동시 진행은 packet 전진과 최종 파일 건강도로 확인한다.
릴리즈 장시간/전체 UI/acceptance는 이 후속 검사의 대상이 아니다.

후속 구조 연결 도구 자체검사: `--write-current-graph --bind-current-graph`는 현행 소스의
관측값을 기존 graph·current hash/metrics에 연결한다. 역사 승인/완료 필드는 바꾸지 않으며
금지 include·구조 정책 위반 시 쓰기 전에 거부한다. 격리 사본에서 실제 생성·보존·거부를 검사한다.

K03 추가 비용 조건: `V420_COST_VARIED=1`은 관측의 원본 표본 10개를 교차 참조하고
실제 원본 파일 32개를 추가한다. `V420_COST_EVENTS=1`은 1000 관측에서
실제 파생 job 16개를 추가하여 이벤트 후보 증가 조건을 확인한다. 기존 1/1000/10000 관측·동일 질의의 건수/ID/이벤트 우선
기대값을 유지하며 준비·검색 비용을 기본 조건과 비교한다. 복제 파일은 실제 읽을 수 있는
미디어지만 별도 카메라 촬영 증거가 아니다. application 잠금의 격리 계측은 대기/보유 시간을
분리하며 제품 응답이나 잠금 범위를 바꾸지 않는다. 안정화의 단기 검사이고 30분/120분/UI는 비대상이다.


## V450 검색 입력 마감

설계52의 첫 묶음에 사용한 실행 전 정의다. [52의 실제 결과](https://github.com/dhseo90/MediaServer/blob/d6cb44fca4fb057a2e931f008ee71d7bbf015b99/docs/release-artifacts/v4.5.0/52-validation.json)는
별도 보존하며 이번 문서 개정의 제품 실행 결과로 승계하지 않는다. 아래 표 자체는 PASS 기록이 아니다.
52 검색 입력의 중복 S01은 현행 `V450-T01`로 이동했다. 먼저 존재한 저장 `V450-S01`은 유지한다.
52 보존 원문에서 S01은 당시 검색 입력 의미이며 현재 저장 검사의 승인 근거로 재사용하지 않는다.

| ID | route/control/action·정상/오류/경계 기대값 | 직접 안정화 | 30분 | 120분 | 실제 UI |
| --- | --- | --- | --- | --- | --- |
| V450-T01 | InspectText와 기존 Tokenize/Encode: UTF-8/빈값 거부, Unicode lowercase·KO/EN/혼합·부정/수량/관계 보존, 실제 SP 본문62/63/64·짧은 다토큰, EOS/padding exact·기존 정상 token IDs/vector 허용치 유지 | encoder query probe; max abs1e-4/cos≥.99999/norm1e-5·기존16 crop/24한영 질의의 exact index 결과 대조 | 이번 미실행 | 이번 미실행 | 내부 기능 |
| V450-S02 | GET `/ops/api/recordings/visual-search`: 권한→본문63 초과400(추론/search/snapshot0), empty/UTF-8 400 구분·미준비503. 성공 appliedQuery는 실제 기본값/채널/UTC/threshold/limit. 한영 실제 검색·no-store·금지채널 비노출·seek/evidence 유지 | query-only application·실제 격리 HTTP | 후속 별도 승인 | 후속 영향 판정/승인 | 정상·초과·오류 복구·재생/증거 |
| V450-S03 | `/ops/events` opsVisualForm/Applied: 초과 사유, 실제 원문/encoder·UTC·필터 표시, 같으면 비중복, textContent, 변경/refresh/늦은 응답 무효화 | visual_search_ui_state.test.mjs | 이번 미실행 | 이번 미실행 | 변경 영역 데스크톱/모바일 light/dark·권한·조건 변경 |

52의 검증 범위는 실제 SigLIP2와 작은 격리 fixture다. Qwen/Ollama·새 모델 설치·전체 acceptance/UI는 비범위다.
이 검사는 자연어 필터 해석이나 부정/수량 의미 인식의 품질 증거가 아니다.

후속 묶음2는 실제 색인 범위/갱신 시점·실패·미확인을 구분하고 기존 화면의 조건 재사용·결과/재생/증거
연결을 확인한다. 관련 후보·명시 필터·재생 위치·지연을 검색 품질로 평가하며 C 영상 주장 판정과 합산하지 않는다.
묶음3은 신규 모델 실행 제한과 A/과거 조회 유지, 권한 회수·취소·실패 격리·호환과 최종 gate 정합을 확인한다.
구체적인 route/control/action·정상/오류/경계와 영역별 매핑은 각 묶음 구현 승인 후 실행 전에 등록한다.
현재 범위 표시는 v4.7 선언 coverage/규모 검증이나 v4.8 대화/revision/만료 검증의 대체가 아니다.
이번에는 실행기·fixture·예상값·독립 승인·VERSION/CMake를 변경하거나 제품 검사를 실행하지 않는다.


### v450 검색 범위·갱신 상태·조건 연결

묶음2의 신규 ID는 기존 문서·실행 소비자에서 미사용임을 확인했다. 아래 focused 검사는 상태/연결과
실제 SigLIP2 검색을 구분하며 전체 acceptance·UI 풀테스트·30분/120분을 대신하지 않는다.

| ID | route/control/action와 정상·오류·경계 기대 | 안정화 직접 검사 | 30분 | 120분 | 실제 UI |
| --- | --- | --- | --- | --- | --- |
| V450-R01 | worker ReadView: index/통계 동시 게시, 시작·갱신 중 이전본, collect 후 encode/build/save 실패의 이전본/최초 실패, 세대 교체·cache 복구 unknown·빈값·미지원·취소 | 임의 vector/실패 주입 worker 검사. 실패 후보 metadata 게시 금지, 불변 이전 view 유지 | 이번 미실행 | 이번 미실행 | 내부 기능 |
| V450-R02 | visual-search/status 및 search의 동일 view 통계·UTC unknown·표본 범위/top-k 분리·허가 채널만 노출. 구조화 search의 적용 조건/snapshot. 오류는 빈 결과가 아님 | 실제 기존 SigLIP2 작은 fixture·HTTP, 순위/점수/필터·63토큰·삭제/손상·no-store·seek/증거 영향 검사 | 이번 미실행 | 이번 미실행 | 허가 계정의 실제 검색·결과 정보·재생·증거 |
| V450-R03 | /ops/events 두 검색의 카메라·시간 명시 복사, 고유 조건 보존, UTC 적용·cursor 무효화·늦은 검색/상태 차단. 현재 상태 refresh가 이전 결과 세대를 바꾸지 않음 | 실제 UI script 상태 반례. 없음/미준비/실패/unknown을 구분하며 오류 원문 비노출 | 이번 미실행 | 이번 미실행 | 변경 영역 desktop/mobile light/dark 직접 확인. worker 실패 주입과 브라우저 실제 확인 구분 |


## V450 출시 실행 경계

54 묶음의 실행 전 정의다. 기존 모델 신규 Submit은 권한 확인 후 HTTP409
`review-model-not-adopted`로 거부한다. List의 `executionRestriction`은 같은 서버 정책이며
`canExecute=false`다. A 확인/실행과 과거 v1 조회·job 조회/취소는 기존 권한·수명을 유지한다.

| ID | route/control/action·정상/오류/경계 기대값 | 직접 안정화 | 30분 | 120분 | 실제 UI |
| --- | --- | --- | --- | --- | --- |
| V450-E01 | POST va-reviews: 유효 입력409·변조400·무권한403; enabled로 우회 불가; job/queue/PNG 준비/provider/publish 전 거부. 이력 원문 불변, 기존 job 취소/완료 경합·재시작/실패 유지 | verify_va_review.sh의 ReleaseAdmissionChecks·QueueChecks·RecordChecks 및 --http-only | 후속 별도 승인 | 기존 수명 영향 판정 후 승인 | E02 |
| V450-E02 | `/ops/events` 모델 capability/거부 사유·과거 결과·A 실행 보존, 선택 변경/늦은 응답/권한·오류 복구 | --http-only 및 변경 화면 | 후속 별도 승인 | 비대상 | 변경 영역만; 전체 UI 증거 아님 |
| V450-E03 | 출시 명령의 ID 유일성/owner/action/proof 연결, 검색/A/접수 거부 포함, 대역 안전 검사 유지, 실제 품질 실험 명시 분리; 자식 실패 전파·후속 not-run | verify_v390_test_acceptance_bundle_contract.mjs --v450-plan-only 및 coverage --v450-only | 실행 계획만 | 실행 계획만 | 비대상 |

현재 명령 계획은 `v450_release_checks.mjs`의 제한된 배열을 acceptance와 coverage가 같이 사용한다.
이는 실행 범위 정의이며 독립 승인이나 품질 PASS가 아니다. 모델 품질 실험은 기존 wrapper의
명시적인 local 모드에 남고 출시 계획에 넣지 않는다. 기본 native 검사는 격리 대역의
transport/decoder/취소/저장/실패 전파를 실행한다. 테스트 전용 C++ tag는 제품 HTTP/config에서 선택할 수 없다.


### V450 출시 필수 회귀의 역방향 결속 (56)

55의 기존 분류를 유지하고 Journal 사본 수명 회귀 M01을 안전/호환 범위에 추가한다.
아래 현행 분류에서 출시 필수 집합을 읽으며 명령 목록에서 역산하지 않는다.
<!-- v450-current-product: K05 K07 K08 K09 K11 A02 U02 A03 U03 T01 S02 S03 R01 R02 R03 E01 E02 E03 -->
<!-- v450-safety-compat: M01 I01 C01 S01 Q01 A01 U01 G01 N01 N02 N03 -->
<!-- v450-unassigned: K13 K14 K15 A04 U04 -->
<!-- v450-historical-experiment: K01 K02 K03 K04 K06 K10 K12 L01 -->

### v450 Readiness120 출시 적용 범위

2026-11-10 지원 범위 결정은 모델 신규 실행의 재편입이 아니다. 원래 Q01/N03 정의와
위 `safety-compat` 분류·기존 Native 검사는 그대로 유지하며, 실제 적용을 아래 두 층으로 나눈다.

| 적용 경로 | 현재 필수 확인 | 장시간 적용과 판정 |
| --- | --- | --- |
| 현재 출시의 거부·권한·호환 | E01/A01의 인증·채널 권한 선검사, 유효 Submit의 HTTP409 `review-model-not-adopted`, 관리자/설정 우회 거부, Job/Queue/Record·원격 전송/Child 미생성. A 검토·서버 자료 안내와 권한 있는 과거 결과/기존 Job 조회·취소, 녹화·검색·Evidence의 진행 유지 | 기존 직접 증거는 같은 Source 의미·수명 경계에 한해 재사용한다. 현재 거부 경로 검증을 활성 모델 Q01/N03 PASS로 승격하지 않는다. |
| 모델 재편입 후 활성 Q01/N03 | Worker1/Queue4/Job64, Wait30초/Run60초, 중복·포화·Cancel/Stop/권한 회수·Restart 만료, Connector/Child Reap/Worker Join·미게시·Owner 반환 | 현재 `NOT_RUN / DEFERRED_UNTIL_MODEL_ADOPTION`. 별도 제품 재편입 승인 시 원래 정의와 실제120분 반복 수명을 필수 적용한다. Native/loopback·단회 검사나 일반 미디어120분으로 대체할 수 없다. 외부 GPU 반환은 직접 검증 전 미입증이다. |

현재 제품 cut `4320174b8c0f0cd2a8a2599b0ab2281cf5167e3a`에는 **일반 미디어120분 한 종류가 별도로 필요**하다.
과거 일반120분 Source `72cc7643d681b75228b80fd646921965ecacba75` 이후 SharedStream의 drain/Join·
녹화 subscriber 수명, EP1·Checkpoint COW·Retention 소유 경계가 바뀌었다.
[릴리즈 정책](release-policy.md#출시-전-검증-판정)의 미디어/수명 변경 기준에 따른 판단이며 모델 비활성으로 면제하지 않는다.
현재 State45·Recovery 증거는 해당 기능·정확성·정리 범위에만 적용하며 일반120분 완료로 바꾸지 않는다.

기존 일반 Runner의 VA 이벤트·Event POST schema/recovery·Redaction·Runtime Idle·Queue Restart·
Duration/Iteration·최초 실패·Cleanup을 유지한다. `test_server_120min.sh`/`verify-v390-server-longrun`의
기존120분 계약을 사용하며 Q01/N03 활성 검증과 합산하지 않는다. 별도 녹화 전용120분은 자동 추가하지 않는다.
실제 실행은 Source/Build·모델·Root/Port 보호와 별도 승인 이후이며 이번 정합화로 실행 준비 PASS를 부여하지 않는다.

다음 선언은 E03의 **범위 계획**이며 실행 Receipt가 아니다. 과거 FAIL/NOT_RUN/PASS는 원래 Source에
그대로 보존한다. 이후 동결 제품의 [일반 미디어120분 실행 결과](release-notes-v4.5.0.md#검증과-배포-경계)는 63회 반복·exit 0이다. 아래 E03 계획의 NOT_RUN과 모델 채택 전 Q01/N03 보류를 유지한다.

<!-- v450-readiness120: {"schema":"media-server.v450-readiness120-scope.v1","modelExecution":"not-adopted","activeModel":{"featureIds":["V450-Q01","V450-N03"],"status":"NOT_RUN","disposition":"DEFERRED_UNTIL_MODEL_ADOPTION","requiredOnAdoption":true,"evidenceKind":"actual-model-lifecycle-120min"},"generalMedia":{"required":true,"status":"NOT_RUN","evidenceKind":"general-media-120min","trigger":"current-cut-media-lifetime-change"},"historyResultPolicy":"preserve-original"} -->

E03의 제품 없는 반례: 미채택 모델의 활성 PASS 표기, 재편입 후 Q01/N03 필수 Gate 누락,
일반120분 증거의 활성 모델 대체, 모델 비활성에 의한 일반120분 면제, 과거 결과 재분류를 거부한다.
이 검사는 문서/소비자 정합성만 판정하며 제품 단기·장시간·UI·Memory P0·Release PASS가 아니다.

V450-U02 추가 반례는 실제 `openAnalysis` 스크립트를 읽는 `evidence_ui_state.test.mjs`에서
진행 GET 보류→과거 결과 열람→응답 반환→단일 polling/완료 회수, 확인·실행 응답과 결과 조회의 독립성,
늦은 결과/이전 job/취소 경합·종료·권한 오류를 검사한다. 실제 HTTP/변경 화면은
`verify_va_review_confirmed.py --http`에서 실제 응답을 지연해 확인한다. 단기/변경 UI 범위이며
전체 UI·30분·120분 근거를 대신하지 않는다.

V450-E03 추가 반례는 K05 core, K07 observations, K08 bound record, U02 HTTP/UI와 E03 자체검사의
명령/옵션/전이 호출을 제거하거나 다른 유효 명령으로 바꿔도 거부되어야 한다.
현재 필수 정의→명령과 명령→정의 양방향을 검사하며 자식 실패/후속 not-run은 그대로 유지한다.

V450-E03/U02 출력 결속 반례는 `va_review_test_artifacts.test.mjs`에서 parent→wrapper→HTTP→capture의
실행별 출력, 경로 이탈/충돌/쓰기 실패, 누락 전달·checkpoint 이탈·제품/검사/fixture 지문 변경을 검사한다.
feature-gates 직후 초기 소스 지문을 재확인하고 실패 시 일반30분/UI를 실행하지 않는다.
실제 두 HTTP wrapper의 PNG·JSON·checkpoint와 참조 hash·cleanup은 지정 run 아래에서 확인한다.
최종 Policy v4/소스 결속은 유지하며 단기 경로 검사는 전체 UI 적격성을 대신하지 않는다.

### v4.5 녹화·검색·증거·A 혼합 관측 (64)

기존 LP26-O02/O03/O04/O05/O11의 2채널 확정·삭제·동일 PID 표본·중단 후 복구에
V430-A01-APP, V440-A01, V450-R02 및 V450-A02/A03의 실제 검색·증거·확인·자료 안내를 겹친다.
일반 acceptance/UI를 대신하지 않는 별도 승인 실행이다. 합성 VA는 시작 전 기존 projector에
저장하고, 실행 중에는 현재 검색 snapshot에서 A package를 생성한다. detector/영상 사실 검사는 아니다.

진입점은 `python3 scripts/internal/run_v450_recording_a_mixed.py --prepare <새 소유 부모 run>`와
별도 승인된 `--120 <새 소유 부모 run>`이다. 내부 `verify_v450_recording_a_mixed.sh`가 기존 archive로
관측/seed helper를 빌드하고 `v450_recording_a_mixed.mjs`를 실행한다. `v450_recording_a_load.mjs`는
60초 간격 최대120기회·동시1작업·밀린 접수 금지, 실제 확인/worker/원자 저장/자료 안내를 확인한다.
정상 3판정은 supported/contradicted/insufficient, 현재 observation hit은 단일 PTS이므로 가시성 true/false와 끝점 비교를 요청하며, 부족 자료는 추가 비교 시각/순서를 지목해야 한다.
취소/완료 경합, 확인 후 계정 비활성, 재시작 transient 소실·저장 bytes 유지·새 작업을 따로 확인한다.

부하는 과거 mixed-120-15의 2채널·4검색 클라이언트·15초 검색/보존, 5초 표본/15초 최대 공백,
RSS 4GiB, 검색 p95 2초/max 5초, 가변448MiB/live+copy F+2C를 유지한다. A/추가 로그도 가변 비용이다.
장시간은 단조7200초, 컴파일/종료/복구 포함 총7380초다. 준비 실행은 총180초 안의 30초 관측이며
장시간 PASS가 아니다. 자원 추세는 별도 판단이고 기존 Catalog 누적 RAM/규모 제한을 유지한다.

`node --test scripts/internal/v450_recording_a_load.test.mjs`는 기회/중복/적체 반례,
`python3 scripts/internal/v450_recording_a_launcher_checks.py <새 소유 출력>`는 원래 bounded helper의
자식 실패·deadline·receipt 수집 실패·분리 복구 자식 정리 반례다. 실패/잔존 프로세스는 상위 FAIL이며
후속 장시간은 미실행이다. root는 원출력 보존 전에 자동 삭제하지 않는다. 종료 후 소유권 대조와
비민감 근거 보존을 마친 뒤 정리한다. 현재 실행 결과는 별도 버전/run 기록에서 추적한다.

### A 관측 패키지 게시 의존 범위 (65)

V450-K07·V440-S01/M01/A01의 직접 반례는 `verify_evidence_package.sh --observations`에서 실제
catalog/builder/store를 사용한다. 캡처 후 무관 채널 확정·삭제는 선택 자료 불변이면 게시 성공,
관련 관측(빈 집합에 새 행 포함)·원본/binding/세대 변경은 거부, 취소/I/O/guard의 최초 오류와
공개 정제 오류를 분리한다. 게시 검증과 link는 같은 잠금 안에 있어야 한다. v1/v2·별도 프로세스
readback·미게시/pending 정리를 유지한다. 단기 안정화이며 UI/30분/120분 재실행을 뜻하지 않는다.
짧은 통합은 위64의 `--prepare`(30초 관측/총180초, 2녹화·4검색·A 최대1기회)를 재사용한다.

### MEM77-X01 · 미채택 비상주 이력 인덱스 개발 반례

`bash scripts/internal/verify_recording_generation_checkpoint.sh history-index`의 `HistoryIndex`를
명시 호출한다. 역순 2,048개 key의 정확한 조회·순서 순회, absent 출력 보존, overwrite,
node/value 변조·절단·중복·시험 disk 예산 초과의 오류/poison과 명시 Close 정리를 검사한다.
제품 경로·기본 suite·출시 실행 계획에 연결하지 않은 미채택 실험이다. `MEM77-X01`은
새 출시 기능 ID가 아니며, v4.5.0 메모리 P0의 정상/Open/checkpoint 통합 완료를 뜻하지 않는다.
원본 완전성·저장 admission·동시성·전체 cleanup·메모리 비교는 별도 미충족이다.

### MEM78-J01 · Journal 비영속 이력 조회 제품 연결

내부 기능으로 UI action은 없다. `verify_recording_generation_checkpoint.sh`의 기존 전체
세대/crypto/SQLite 행렬과 `history-product` 직접 분기가 대상이다. 원본 검증 후 두 namespace
완전성, 과거 ID/최초 ordinal/정상 재시도와 충돌, active append/checkpoint/cold link/재Open,
원본 접근과 scratch 소유권 분리, 반복 overwrite 고정 공간, 명시 Finish·실패 poison·정리를
검증한다. 손상된 hit/miss와 불완전 구축은 Absent가 아닌 오류여야 한다. 정상 조회의 역사
identity 복사본 제거만 이번 경계이며 Catalog/Open/checkpoint 전체 RAM·P0 완료는 별도다.
단기 검증과 128/512/2048 비교만 수행하며 장시간/acceptance/UI 실행은 이 항목에 포함하지 않는다.

### MEM79-G01 — 완료 이력 및 generation 스트리밍 소비 경계

내부 기능이며 UI action은 없다. `verify_recording_generation_checkpoint.sh all`의 실제
Open→조회/append→checkpoint→Finish→재Open 경로와 기존 transaction/projection 회귀를
사용한다. 정상 입력의 기존 bytes/hash, 과거 ID·order 충돌·삭제 후 재등장 거부, 손상/부분
입력·쓰기/Close 실패의 미게시·정리를 확인한다. 메모리는 78을 새 before로 실행한
128/512/2048 순환 비교에서 논리 이력과 상주 항목, scratch 및 중첩 작업량을 분리한다.
정상/Open/checkpoint의 O(전체 이력) RAM이 남으면 이 기능의 구조적 완료는 미충족이다.
안정화 직접 범위이며 일반30분/120분·UI 증거를 대신하지 않는다. 이번120분은 미실행한다.

### MEM80-G01 — checkpoint 반복 비용 및 완료 자료 수명

내부 저장 경계이며 UI action은 없다. 79 최종 채택 소스를 before로 사용하고 고정한
128/512/2048 순환 fixture의 메모리·단계/잠금 비용을 새 최종 소스와 비교한다.
기존 checkpoint/history-product/consumer 회귀에서 원본·최초 ordinal·namespace·구형 snapshot·
완료 job cold 조회·reader 보호·부분 실패/Finish·재Open 의미를 확인한다. 짧은 녹화/검색
병행은 실제 checkpoint와 겹쳐 기존 응답/진행 예산을 확인하며 단독 fixture deadline과 구분한다.
상한 완화·전체 이력 RAM fallback은 금지한다. B/C 전체 수명과 최종 혼합120분은 별도 잔여다.

### MEM81-G01 — checkpoint 병행 진행·응답·정상 종료

80 최종 제품을 기준으로 Open/encode/writer Start/관측 준비/warmup/검색/packet/checkpoint/
Stop/join/최종 readback/Finish를 유한한 단계·thread 원자 상태로 관측한다. 기존2048 순환
이력,8writer·4client·10000관측·720packet·24파일,90초·p95≤2000ms·최대≤5000ms 및
기존 공간/메모리/로그 보호를 유지한다. 고정 cut·후속 append·reader·실패 미게시·재Open을
직접 회귀로 확인하며 준비와 병행/종료 결과를 분리한다. UI 없는 내부 안정화 경계다.
전체이력 RAM fallback·원본 검증 생략은 금지하며, B/C·120분·출시 승인을 대신하지 않는다.

### MEM82-C01 — 고정 cut과 후속 내구 쓰기의 checkpoint 동시성

내부 기능, UI 없음. 기존 generation checkpoint wrapper의 `concurrency`는 고정 cut 확보 뒤
테스트 전용 latch로 준비를 보류하고 실제 QuerySegments/ReserveRecordingOrder가 각각 유한
250ms 대기 내 완료되는지 검사한다. 실패해도 latch 해제·join·Finish 후 독립 자식 reOpen으로
최초/후속 예약의 순서와 retry를 대조한다. 수정 전 기대 RED는 `searchBeforeRelease=false`와
`durableAppendBeforeRelease=false`이며 컴파일·준비 실패는 RED가 아니다.
기존 MEM81-G01 실제 90초/8 writer/4 client/10000 관측/720 packet/24파일/p95≤2000ms/최대≤5000ms
조건은 별도 필수다. 동일 바이너리 성공 탐색 반복은 하지 않으며 변경 영향이 있는 검사만 재실행한다.

- `MEM82-C02`: 고정 K 이후 정상 예약 append를 실제 fsync한 뒤 `receipt-directory-synced`,
  `intent-durable`, `manifest-published`에서 별도 프로세스를 중단한다. PREPARED와 게시 완료는
  재Open에서 정확한 두 예약/순서를 복원한다. manifest 전 PUBLISH_INTENT는 기존 계약대로
  fail-closed이며 원본 suffix를 보존한다. 자동 rollback 성공으로 판정하지 않는다.
- `MEM82-C03`: `concurrency` fixture의 동시 두 번째 checkpoint 거부, 자동 rotation 중
  신규 hold 획득 후 보호 변경 거부, private 준비 중 Finish에 따른 미게시/정리를 확인한다.
  자동 rotation fixture는 기존 1MiB 회전 문턱을 통과하도록 원본 허용 범위 안의
  active 2MiB/identity 10,000/shard 8MiB를 사용한다. 제품 상한 변경이 아니다.
  C02/C03 최초 탐색 출력은 정의 등록 전 진단이며 적격 회귀는 등록 후 최종 실행이다.

- `MEM82-C04`: 고정 K 준비 중 V2 삭제·관측·예약의 내구 suffix, K snapshot/F 현재 상태, 이전/후속 link와 reader, 별도 재Open; 자동 rotation 중 같은 derived owner 철회/재Bind는 이전 호출을 미게시 거부한다. `verify-recording-generation-checkpoint concurrency`의 macOS/Linux 구성에서 직접 확인하며 UI/장시간을 대체하지 않는다.

- `MEM82-C05`: 자동 rotation의 고정 K 보류 중 locator 대상 corruption, 삭제 이름의 dangling symlink, bound finalize 경로의 내부 symlink, prepared job output ID 선점은 원래 호출을 미게시 거부하고 정상 동시 변경을 보존한다. `verify-recording-generation-checkpoint concurrency`; 기존 원본/권한/90초 부하 기준은 불변이다.

MEM82-C01 지연 수집 연결은 `node --test scripts/internal/recording_latency_trace.test.mjs`로 owning lock의 실제 release/reacquire, 잠금 밖 단계11~13과 범위 밖 enum 거부를 확인한다. 비용 복사본도 이 owner를 유지하며 분리 잠금 비용은 기존 latency trace로 측정한다.

- `MEM82-C06`: 고정 view 전용 순차 scratch는 기존 고정 슬롯/소유권/Close를 사용하며 duplicate·미봉인·node/value 변조·부분 쓰기·consumer 거부를 미게시 실패로 처리한다. 완전한 순회와 마지막 process root 대조 전의 부분 출력은 후보 scratch만이며 정상 lookup authority가 아니다. `verify-recording-generation-checkpoint history-product`와 C01~C05 제품 경로로 확인한다.

### MEM83-R01 — 보존 행 cold 소비와 실제 소유 수명

- 내부 기능으로 UI/장시간 비대상. `verify-recording-generation-checkpoint`의 실제 Open/쓰기/병합/checkpoint/재Open과 기존 검색·증거·A 소비자를 사용한다.
- 관측 v1/v2·consumer/referenced observation·event의 RAM 전체 사본 없이 원본 검증 완료 history를 조회한다. miss와 손상은 구분하고 invalid ID, 동일 ID 병합/충돌, prefix ID 순회, 부분 쓰기, consumer 거부와 Finish를 보호한다.
- 고정 K는 cold history의 독립 복제본을 사용하고 F suffix는 현재 history에 반영한다. 82의 `concurrency`와 MEM81-G01의 원래 90초/8 writer/4 client/10000관측/720 packet/24파일·p95≤2000ms·최대≤5000ms를 유지한다.
- MEM83-R02는 반환 handle까지 예산이 이동하고 마지막 reader 해제 때 반환되는 합산 admission을 검증한다. 중복 shared owner 청구·조용한 결과 잘림·예산 대기 중 공유 잠금은 허용하지 않는다.
- MEM83-R03은 82 최종 소스와 새 소스를 같은 조건으로 비교한다. A=128/512/2048 보존 행·legacy, B=고정 원본/보존량에서 32회 요청과 해제 뒤 1초 간격 3회 idle, C=새 증거/A 1/4/8개 실제 게시 후 비용, D=이전 reader 보유·상한/거부·해제/재개. 각각 source/binary·실제 영속 증가·RAM/scratch·FD·측정 한계를 분리하며 미실행은 PASS가 아니다.

MEM83-R01 검색 준비 범위는 기존 Query의 recording/metadata 구분과 같아야 한다. 관측 필터 없는 요청은 recording-only source identity를 사용하고, object/track/event/zone/rule/behaviour 요청은 관측을 포함한다. 같은 채널에서 범위를 바꿔도 이전 source를 잘못 재사용하지 않으며 이전 reader는 불변이다. 실제 병행 조건·관측 원본 수는 줄이지 않는다.

- MEM83-R04 (내부, UI 비대상): generation Open의 축약 불가능 legacy segment/state/tombstone/path/reason을 동일 원문 cold 행으로 읽고 cross-map 검증·동일 조회·checkpoint·재Open을 유지한다. 원문 golden을 변환하지 않고 완료 자료의 resident_size=0을 확인한다. active 값의 읽기 비용은 기존 병행 90초/p95 2초/max 5초 기준을 그대로 적용한다.

MEM83-R03 보완 반례: 동일 B32에서 먼저 실제 A 1개를 warmup 게시하고 이후 그 결과만 조회한다. worker 권한 callback의 두 번째 진입을 고정해 실행 1개와 queued/cancel 32개를 만들고, 미게시·기존 summary 유지·취소 입력 소유 해제를 확인한다. 취소 입력 retained count는 수정 전 33, 수정 후 1(활성 작업만)을 기대하는 사전 RED다. 실제 snapshot 5분 만료 계약은 수동 시계 +6분으로 행사하며 caller page의 소유는 별도로 남긴다. 이 시계는 제품 TTL 변경이 아니다.

MEM83-R02 검색 owner 직접 범위: Catalog별 640MiB(snapshot128+current64+이전 caller 4×64+직렬 준비192)의 논리 reservation을 모델 최종 shared owner 및 준비 작업 수명에 결속한다. 기존 model64/snapshot128 admission 불변. 작은 시험 예산에서 old reader 보유·초과거부·output불변·최종해제·재개를 검사한다. 이는 evidence/A/세대/scratch 전체 합산 완료를 의미하지 않는다.

MEM83-R01 공개 소비자 반례: 실제 패키지를 보존하고 runtime Finish로 cold 원본 조회를 종료한 뒤 증거 상세 GET은 권한 거부403을 우선하며 허용된 호출은503을 반환해야 한다. 예외 전파·deleted/missing200은 거부한다. `verify-evidence-package`의 native 경로이며 새 UI/서버를 실행하지 않는다.

### MEM84-R01 — 실제 반환 소유와 합산 admission (내부, UI 비대상)

83의 cold 전환과 B32/C8은 유효한 한정 근거다. 이번 조건은 반환 전에 예약하고 최종 소유 해제까지 유지하는 것이다.
`verify-recording-search-lifetime`의 MEM84-U01~U10은 복사 전 거부, move/split, 마지막 shared 해제, overflow와 동시 reserve/release를 확인한다.
실제 검색 batch·matches·page·JSON/HTTP 송신의 예약 이동과 데이터/권한/순서 불변을 영향 검사로 확인한다.
이 단위 검사는 cold/evidence/A/K 전체가 동시에 포화되는 D 또는 B/C 전체 수렴의 대체가 아니다.
최종 병행 조건은 기존 8 writer/4 client/10000 observation/720 packet/24 file, 90초, p95 2000ms/max5000ms를 유지한다.

MEM84-R02의 `recording_retained_lifetime_smoke <owned-root> --bounded-batches`는 B=64회×4배치(총256), 배치마다 실제1초 idle, 기존 remembered_jobs64를 넘은 terminal 제거·활성 입력 보존·고정 영속 bytes를 확인한다. 종료 후 기존1초×3표본을 유지한다. C=실제 신규 package/A16건, 1/4/8/16에서 보존 bytes와 heap/RSS/footprint를 분리한다. 같은83/새후보 바이너리·같은 fixture로각1회 비교하며 UUID/time의별도원본차이를 동일바이트로 주장하지 않는다. 83의32/8원본은변경하지 않는다.

MEM84-D02~D07 (내부): 실제 HistoryIndex live/clone/sequential 및 Journal Open→checkpoint→Finish→재Open이 같은 주입 owner를 사용한다. 생성/확장 전에 RAM·disk·FD 합산 거부, 부분 예약 rollback, 마지막 공유 소유 후 해제/동일 생성 재개, Close 오류와 실제 FD 회수, 8thread×8 생성의 합산 초과 없음, 기존 원본 readback 불변을 확인한다. 이 직접 범위만으로 cold/evidence/K/suffix 전체 D를 충족한 것으로 판정하지 않는다.

MEM84-R03 (내부): cold 실제 GetOwned/NextOwned는 인증된 metadata 길이와 chunk를 같은 잠금 범위에서 처리하고, 읽기 전에 기존 shared RAM domain을 예약한다. 반환 iterator 공유, DTO 깊은 복사/move, 마지막 소유 해제, 예산 거부의 non-poison 및 재개를 검사한다. workspace 논리 예약은 64KiB+32×원문, 반환 DTO는 sizeof+512+8×원문(중첩 observation/reference는 각각 별도)이며 전체 malloc/allocator의 정확한 바이트 측정값은 아니다. 이 수식의 최대 유효 입력 및 parser 비용 적격성은 별도 측정/검토 대상이고 작은 행 PASS로 대체하지 않는다.

MEM84-D08/D09: 실제 anonymous live index와 transaction candidate writer에 같은 작은 시험 disk/FD/RAM owner를 연결한다. prefix 쓰기 후 합산 거부, live Close 후 재개, 알려진 파일의 cleanup 실패 charge 보존과 실제 FD 회수를 검사한다. 원본 admission이나 제품 한도는 바꾸지 않는다.

MEM84-D10: `recording_retained_lifetime_smoke <owned-root> --combined-d`에서 기존 ConfirmedSeed/Open 뒤 실제 model/page, cold observation DTO, A package 응답, 고정 K capture를 동시에 보유한다. 응답 깊은 복사로 기존 shared owner를 포화시키고 실제 요청 503·알려진 권한403·원본 불변을 확인한다. 응답 소비자 해제 뒤 같은 요청 재개, 이전 K/page/row를 유지한 checkpoint와 이전 자료 조회, 명시 Finish·최종 RAM/disk/FD 반환·재Open/package hash를 확인한다. capture는 제품의 기존 내부 함수를 제한된 검사 접근으로 호출하고 private 자료를 직접 주입하지 않는다. 새120분/서버/UI는 실행하지 않는다.

MEM84-R04: 최대 허용 cold 행(16MiB+1)의 실제 chunk 저장/읽기와 기존 legacy event의 큰 overlap 배열을 각각 확인한다. 최대 raw 읽기와 typed parser 최대 적격성은 별개로 보고한다. RAM 예약 거부를 손상으로 poison하지 않고 consumer 보유/해제와 canonical 의미를 확인한다. 표본 RSS/heap은 모든 순간 peak의 증명이 아니다.

### MEM85 — 84 이후 admission·송신·반복 수명 보완 (내부, UI 비대상)

- MEM85-COLD-LEGACY-ADMISSION: 원래 유효한 20,969,472바이트 초과 legacy를 원본 검증하고 before 거부/owner 사용량을 보존한다. 새 typed/streaming 경계는 원본 허용량·canonical·반환 의미를 유지한다. 최대 physical raw와 재구성 typed 최대는 별도다.
- MEM85-COLD-STRUCTURE/ROLLBACK/OWNERS: dense 배열·escape·수치 경계, 중복 키/타입/escape/숫자 거부, output 불변·예약 rollback, 마지막 shared 소유·deep copy·move·포화 후 재개를 검증한다. 근거 없는 배율 교체·새 입력 상한은 금지한다.
- MEM85-HTTP (`scripts/internal/recording_http_owner_smoke.cpp`): 실제 서버의 기존 정상 recording route와 TCP에서 body/encoded 중첩 소유, 부분 송신·송신 대기·peer reset·기존 timeout·Stop·정제 capacity/권한 오류를 확인한다. 사용자 공간 송신 작업 종료 뒤 해제하며 커널 큐/상대 처리 완료와 구분한다.
- MEM85-BC: 같은 PID B64×16=1024회, 매 배치1초 idle 및 종료1초×3표본. 기존 remembered_jobs/영속량을 유지하고 count/capacity/예약/heap 추세를 분리한다. C는 실제 신규16건; 기존 draft64/256KiB 포화 거부·미게시·권한/revision 보존 확인 후 실제5분 TTL이 지난 정상 정리/재개로 끝낸다. C 전용480초 수집 구간이며 요청별 timeout·제품 TTL·병행90초는 불변이다. 결과/원본 삭제·앱 재생성은 금지한다.
- MEM85-METADATA: transaction 실제 receipt 읽기 전에 raw와 parser/DTO를 같은 owner에 예약하며 copy/move/포화/손상 rollback·원래 canonical bytes를 검증한다. 순수 codec의 caller 외부 입력과 제품 transaction의 소유 경계를 구분한다.
- MEM85-D: MEM84-D10 실제 shared model/page/cold/A/K 소유를 재사용하고 변경된 큰 행/소비자 경계만 추가 검증한다. 포화·원본 불변·실제 해제·재개·Finish·재Open을 유지한다.
- MEM85-REGRESSION: macOS/비특권 Linux의 관련 구성·Werror 및 최종8writer/4client/10000관측/720packet/24파일의90초 병행, p95≤2000ms/max≤5000ms·정상Finish. unavailable 포함. 최종candidate 독립판단/producer/readback은 실행PASS와 별도다.

### MEM86 — 큰 자료 소비·실제 송신 timeout·검토 결속 (내부, UI 비대상)

- MEM86-C1: 기존 원본의 실제 admission/Open/복구/소비 경로를 구분하고, 큰 필드의 lossless bounded 소비·동일 bytes/hash·작은 eager 의미를 검증한다. 작은 주입 RAM 예산과640MiB/700MiB 정적 사례를 구분하며 원본 변경/손상/취소/reader/예약 rollback을 보호한다.
- MEM86-HTTP: 실제 인증 recording route/TCP의 제한된 send 시작·반환·errno·마지막 진행과 worker/응답 종료를 관측한다. 기존 per-send5초·85의12초 실패를 유지하고, 고정12초 준비+고정12초 관측에서 실제 음수 EAGAIN/EWOULDBLOCK과 ≥4.5초 무진척 syscall·worker 종료를 별도로 검증한다. 진척으로 창을 연장하지 않는다. 정상/slow/reset/Stop/403/503·별도 reader의 마지막 소유를 검증한다.
- MEM86-PROOF (`scripts/internal/review4_proof_context_refresh.mjs`, `node --test scripts/internal/verify_review4_proof_context_refresh.test.mjs`): 독립 검토 결정과 정확한 source/ID/context에 결박된 proof 갱신은 변경 source·잘못된ID·미검토/모호 locator를 거부한다. 생성은 승인 판단과 분리하며 최종 producer/readback/inventory/coverage를 확인한다.
- MEM86-REGRESSION: 변경 영향의 macOS/비특권Linux 구성·Werror 및8writer/4client/10000관측/720packet/24파일·90초·p95≤2000ms/max≤5000ms·정상Finish.85 B1024/실제TTL C16은 draft/job 영향 없으면 재사용하고120분/UI는 미실행한다.

### MEM87 — 최종 혼합의 실제 owner 관측 연결

- 내부 진단 opt-in만 사용하며 공개 route/control은 추가하지 않는다. 실제 application 공통 RAM/scratch owner를 시작·주기·Finish 전후·storage 파괴 뒤 읽는다.
- 정상: 기존640MiB/디스크/FD 한도, 본7200초·전체7380초·기존 부하 불변. 익명 파일은 외부 PID의 dev/inode로 중복 제거해 named root와 구분한다.
- 오류/경계: off·잘못된 설정·짧은 쓰기·누락·절단·한도 위반·source 불일치·최종 수집 실패를 거부한다. counter는 RSS/live heap이나 전체 원자 snapshot이 아니다.
- focused: `recording_resource_trace_smoke.cpp`, `recording_resource_trace.test.mjs`, 기존 `recording_process_metrics.test.mjs`; 실제 연결은 기존 혼합 launcher의 `--prepare`, 최종 검증은 승인된 `--120` 최대1회.
- 안정화는 변경분 관측 계약,120분은 실제 혼합·수명/복구;30분/UI는 새 실행 대상이 아니다. 실행 결과와 P0 판단은 버전/run 원본에 별도 보존한다.

### MEM88 — 장면 검색과 배경 색인의 응답 예산 (내부/API, UI 비대상)

- 원래 준비의 2장면/2구조화 검색·2채널·30초/180초·5초 요청·기존 p95/최대 기준을 유지한다. 제한 단계 진단은 공유 잠금·파일 준비/decoder·encoder mutex/추론·현재 원본 검증·응답을 구분하며 원문/credential을 출력하지 않는다.
- 확인된 Catalog cold 중복 조회만 줄이며, 같은 잠금의 현재 행 재사용·예약 전용 조회와 기존 현재 원본/권한·Stop/실패 수명을 검증한다. 고정 promise 순서의 파일 변경→준비 읽기 거부→원복 반례와 실제 SigLIP2 준비를 구분한다. 구조화 검색의 기존 원본 변경 재검증과 재시도 소진은 제한 phase로 구분하며 오류 허용 목록은 바꾸지 않는다. 소유/메모리 한도·모델/전처리/vector·scan/sample·결과 의미·decoder·시간 상한은 변경하지 않는다.
- 직접 영향 macOS/비특권 Linux 회귀와 실제 준비를 연결한다. 새120분/전체UI/기존 B/C/D 전체 반복은 실행하지 않는다.

### MEM96-S01 — 익명 이력 인덱스의 작은 value 표현

내부 기능/UI 비대상. 기존 `history-product`에서 node의 미사용 112바이트를 사용하는
작은 value·빈 value·최대 key/value·inline→외부 슬롯 전환·반복 overwrite·clone/reader
수명·hit/miss 변조·부분 쓰기·Close를 검증한다. 원본 형식과 2048바이트 value admission,
최악 크기 예약 및 순차 capture 형식은 유지한다. 현재 95 제품의 동일 순환 생성 절차
128/512/2048과 수정 후보에서 익명 실제 bytes/예약/FD/live heap/RSS/시간을 별도 계상한다.
측정은 실패 순간의 복원이 아니며, 최종 120분/P0 완료를 대신하지 않는다.

### R97-A01/B01/C01/C02 — 보호 충돌 후 대체 후보와 실제 부족·회복

- 내부 retention admission: 기존 `verify_recording_retention_v2.sh`의 실제 Catalog/MP4·동기 latch로 검사한다. UI/장시간은 비대상이다.
- A: capacity-only 최초 계획 A 한 개, 삭제 직전 hold; 미선택 B(연속 경합 시 C)를 검토해 원본 보호·실제 회수·필요량 달성 뒤 중단. event 자료 보존. 최초 예상 RED는 이전 구현의 대체 후보 미선택이다.
- B: pinned/hold 잔여＋쓰기 예약이 quota를 넘으면 거부·원본/journal 불변·예약 없음.
- C: 동일 세션 소유 hold 해제 후 삭제·예약·실제 미디어 확정·재Open·Finish; 이전 차단 중 미디어 진행을 성공으로 계산하지 않는다.
- 기존 R94 하드 오류·typed 보호, R95 job 보호/격리, writer 거부/재개 회귀를 유지한다. quota/gate/예산은 변경하지 않는다.
- R97-W01: 기존 managed writer 검사에서 실제20packet 중 hold 차단10packet은 미확정, 소유 해제 뒤 같은 writer의 다음keyframe부터10frame 확정·decode·Stop. 시험 quota는 예약64MiB＋고정seed크기−1로 부족을 결정하며 현행 mixed quota 변경이 아니다.

R97-A02는 미선택 대체 후보의 unlink/authority 하드 오류를 거부하고 보호 원본을 유지한다. R97-B02는 실제 생성 미디어를 `floor(256KiB/파일 bytes)+1`개(준비 상한32) 정상 hold하여 현행 혼합 quota/64MiB 예약에서 거부·원장 불변을 확인한다. 이는 혼합 실행의 실제 동시 hold 수를 재현한 주장이 아니다.

### R98-F01 — 보호/연속 fixture의 입력·소유·설정 경계

- UI 없는 시험 조건 변경이다. R97 보호·거부·회복은 원래 quota로 유지한다.
- 고정 120 frame/160×90/30fps/GOP30 입력의 실제 packet 및 managed writer 분할·Stop 결과를 대조한다. 입력 전체 bytes, 출력 bytes, 예약 상한은 서로 다른 값이다.
- 색인·동시 검색·응답·증거/A의 고유 원본 수명으로 E/H/P/M을 산정한다. 관측 최대를 보편 상한으로 사용하지 않는다. 산정이 미완료이면 연속 profile과 준비 실행은 채택하지 않는다.
- 초기 등록·enable/disable·재활성화·재시작 설정 대조, 잘못된 profile/정수 overflow 거부를 직접 확인한다. 448MiB/copy/RAM/5초/p95 2000ms/최대5000ms는 불변이다.
- 채택 가능한 연속 조건에서만 실제 hold·대체 삭제·writer 확정/decode·경계 초과 거부와 macOS/비특권 Linux 소비자 검사를 수행한다. 짧은 준비는 별도 최대1회이며 600초/45분/120분은 이번 검증에 포함하지 않는다.

### R99-F01 — 기동과 generation 순환 준비의 책임 분리

- 빈-root 30초는 새 확정·검색·색인·증거/A·사용량·정상 종료/재Open을 검사한다. 삭제가 발생하면 파일 부재를 계속 대조하지만 삭제 발생 자체는 요구하지 않는다. 기존 장시간 모드의 삭제·시간·지연 조건은 유지한다.
- 순환 직접 검사는 같은 고정 입력, RuntimeStorage generation, 실제 source binding, 정상 order 예약/FinalizeBound를 사용한다. 실제 파일 크기로 87MiB−64MiB를 넘는 사전 수량을 계산한다. 9101/9201과 A용 채널1을 구분한다.
- 사전 prefix/확정량과 이후 새 writer 확정·retention 삭제를 구분한다. 증거 생성 후 원본의 실제 삭제와 보존 bytes/hash, 닫힌 원본의 별도 프로세스 copy 복구에서 available/deleted를 요구한다.
- R99-F02 반례: 사전 진행만 존재, 삭제 파일 잔존, 잘못된 binding/채널/시각/hash, 원본 누락/불완전 복구, 보호 파일 삭제, quota/작업공간 초과, 원본 존재 증거를 삭제 후 증거로 오분류. 실제 제품 반례와 판정 함수 반례를 구분한다.
- R99-F03 공간: 실제 generation owner 예약, 일반 파일, 익명 logical/allocated max, helper RSS/FD, live+copy를 현행 workspace 판정에 연결한다. 비원자 표본은 순간 peak가 아니다. 사전 자료는 고정F에서 제외한다.
- 결과 버전2는 startup/cycle-recovery/space를 분리하며 하나라도 FAIL/not-run이면 준비 묶음 PASS가 아니다. 단기 PASS는 45/120분 공간·지연·메모리 P0 완료를 뜻하지 않는다. macOS/비특권 Linux 및 독립 검토 후 빈-root 준비는 1회만 실행한다.
- 실제 소비 경로: `recording_managed_writer_smoke.cpp`의 `recording_mixed_generation_fixture.h`는 `--mixed-generation`/`--mixed-generation-reopen`을 제공한다. 부모 `recording_mixed_generation_check.mjs ROOT BINARY COLLECTOR`는 각 phase를 실제 공간 관측 후 진행시키고, 기존 `recording_current_observer.mjs`의 고정 크기 baseline 대조를 사용한다. `recording_mixed_generation_check.test.mjs`는 실제 부모 함수의 수집 실패·마지막 종료 오류·자식/후손 정리 반례를 합성 자식으로 확인한다. `recording_longrun_progress.test.mjs`는 실제 혼합 소비자의 준비/장시간 분기와 전체 준비 집계를 검사한다. 실행 결과는 정의에 포함하지 않는다.
- R99-F03 Linux collector 연결: `/proc/PID/fd`의 실제 regular/nlink0 inode를 dev/ino로 중복 제거하여 logical/allocated를 구분한다. 4회 유한 race 재관측·8MiB identity 목록·기존 FD 한도, 오류/null 거부를 유지한다. 기존 `recording_process_metrics.test.mjs`의 별도 프로세스/dup FD/마지막 close 검사를 양 플랫폼 Werror로 수행한다. macOS libproc 경로는 불변이다.

### STATE-PRESEED-01 — 현재 시각의 Native V2 사전 적재 적격성

- 기존 R114 입력 67,929B/정규화 SHA와 Q108MiB/E64MiB를 유지한다. 전용 `--state-preseed`/`--state-preseed-reopen`만 사용하며 기존 R99 모드·State Driver·제품은 불변이다. 동일 encoded AU를 정상 managed Writer에 다시 공급하고 실제 mux/file evidence/Order/BoundFinalize를 새로 생성한다. metadata/SQLite/Journal 직접 편집과 proof 재사용은 금지한다.
- 준비 시작 UTC에서 과거 50분의 합성 입력 일정을 사용한다. 120 AU/4초 loop별 source generation/order와 정상 epoch를 구분하고 PTS/DTS/ordinal/clock을 일치시킨다. 현재 시각 이후·최근1시간/Age3시간 밖·잘못된 순서/epoch·파일 증명 불일치를 거부한다. 실제 과거 녹화라는 주장은 하지 않는다. R114 보존 원출력의 original PTS+duration 끝은 1,999,999,999/3,999,999,999ns이고 MP4 native 2초와 구분한다. 입력 PTS=floor(i×1e9/30), duration=33,333,333ns를 독립 검사한다. Visual 1초 표본은 정상2초 segment당2개, 채널별 구간·generation·UTC·원본 sample 대응을 독립 검사한다.
- 채널별 실제 Finalized bytes로 다음 예약의 삭제 필요 조건을 판단한다. 기본 Admission/Retention을 사용하고 준비 중 삭제는 baseline에 별도 기록한다. 정상/보호 후보의 Plan 차이와 hold 거부/반환, 삭제 pending/최종 상태, 실제 파일 부재를 확인한다. 준비 진행을 본 관측 진척으로 계산하지 않는다.
- Retention 연결 교정은 StatePreseed의 RecordingCatalog 전용 생성자만 사용한다. 기존 free-space/unlink/Options·Q108MiB/E64MiB·R99/R114 본문을 유지하고 generic SnapshotProvider 재삽입 및 callback/예약 변경을 정적 focused에서 거부한다. 실제 제품의 Channel/All·Prepared/current 재검증·전체 내구 예약·owner/admission lock·Hold/Pin/Reader·Pending/삭제 오류 전파는 소비 경로 코드와 대조한다. 기존 부모/receipt Mock 회귀와 이 연결 검사는 실제 Catalog 실행을 대체하지 않으며, native 생성·삭제·Finish/재Open 및 180초 성능은 별도 실행 전까지 NOT_TESTED다.
- 모든 writer 종료 후 정상 Checkpoint로 store/generation/cut을 결속하고 baseline/count/bytes/order/UTC/epoch/PTS/file proof와 준비 완료 시각을 배타0600 파일에 fsync한다. 정상 Finish와 별도 owner의 복제본 재Open에서 오류0·파일/상태/시간/Visual 동일성을 확인한다. 같은 Store의 ordinal ≥ cut인 mutation만 향후 신규 진행이며 명시 Checkpoint와 자동 회전을 구분한다.
- Mock focused는 receipt의 누락·count/bytes/order/store/time/epoch/Visual/Finish/cut/파일 증명 오류와 기존 감독 실패/cleanup 반례를 검사한다. 실제 생성1회≤180초·재Open1회≤15초, 기존 phase ACK/4MiB 로그/448MiB variable·copy/Resource/FD 제한을 유지한다. 첫 실제 실패 뒤 재실행/후속 단계 금지. 단기 적격성은 State180초 준비 전체·45분 용량·Search/Memory P0/30분/120분/UI PASS가 아니다. UI 없음, 네 완료 영역은 별도 미실행으로 유지한다.

### NATIVE-LIFETIME-01 — 작은 V2 객체 수명 중첩

- 전용 `--native-lifetime` 감독과 prepare/observe/reopen Helper 분기만 사용한다. 한 채널의 고정 R114 120 AU 입력을 정상 Writer에 두 번 공급해 V2 MP4 총4개 이하를 만든다. 입력 SHA·Q108MiB/E64MiB·파일 증명·현재 anchor 기반 합성 과거 UTC/Epoch/PTS를 유지한다. 기존 R99/R114/StatePreseed 경로는 변경하지 않는다.
- A는 파일·Order·Store·Generation/cut·count/bytes·시간·source/runtime SHA를 결속하고 명시 Checkpoint·정상 Finish·Runtime 소멸 후 완성 Baseline을 남긴다. B는 별도 PID/fresh Runtime에서 동일 상태를 확인한 뒤 PreparedSource/Hold alias·old model·실제 Snapshot pool/page·EvidencePackageFile·RetentionSnapshot DTO를 함께 보유하고 두 번째 Writer 및 new model을 생성한다. 명시 Checkpoint 전후 seek/package를 재검증하고 직접 참조→page→pool, PreparedSource→마지막 alias, package→DTO/new model의 실제 반환 경계를 검사한다. Reader는 Catalog보다 먼저 파괴한다. 수명 중첩은 병렬 실행이 아니다.
- A/B는 하나의180초 monotonic deadline을 공유한다. C는 B의 정상 종료·owner 반환 이후 SHA 복제본의 별도 PID에서15초 이내 복구·파일/Reader/Evidence·Finish를 확인한다. 전체 감독240초, RAM640MiB/RSS4GiB, variable/copy448MiB·combined896MiB, Native/space로그4MiB, collector3초/16384B 및 기존 FD/Scratch 한도를 유지한다. PID/OS identity와 기존 Resource/Memory Attribution의 완전성·최종 반환을 필수로 한다. opt-in은 전용 dispatch의 최초 owner 생성 전에 설정하며 공통 isolation은 불변이다.
- Mock/정적 focused는 실제 부모의 단계 순서·Baseline/파일/시간/소스 결속·Finish 누락·소유권 행·PID/identity·공유 deadline·수집/로그/공간 오류·최초 실패/cleanup·기존 모드 비간섭을 검사한다. 누락/불일치/예상 밖 참조 생존·조기 해제/예산 소진 시 후속 phase 금지. Mock는 실제 C++ RAII·native FD·Snapshot 반환 또는 미빌드 Helper 적격성의 증거가 아니다.
- Hold 객체 소멸과 Catalog 보호 반환은 별도로 검사한다. 보유한 과거 DTO가 아닌 새 RetentionSnapshot에서 선택 미디어 hold가 보유 중/PreparedSource 반환 후1, 마지막 alias 반환 후0이고 다른 미디어 hold는0이어야 한다. 모든 일시 Reader 소멸 후 Finish 직전 전체 hold0을 확인하고 receipt에 결속한다. 누락·조기 반환·잔존 hold는 실패다.
- NOT_COVERED: 실제 Retention 삭제, 고정 Active의 장기 History 증가, 반복 자동 회전/이전 Active owner, HTTP 경합, 전체 Heap 순간 peak, SQLite/VM cache 분리, Search 성능, 제품 혼합 운영. Deleted ID/손상 복구를 새로 검증했다고 표시하지 않는다. UI 없음; 안정화·30분·120분·UI/Release 완료와 독립인 내부 하위 검증이며 실행 결과는 별도 evidence에 보존한다.

### NATIVE-RETENTION-01 — 단일 채널의 두 실제 삭제와 Active/History

- 전용 `--native-retention` 감독의 live/reopen만 사용한다. R114 고정120 AU 중60 AU를 정상 Writer에 공급한 seed의 실제 bytes로 `floor((108MiB−64MiB)/seedBytes)+2`개(<2048)를 구성한다. 독립 복사본마다 File Evidence·정상 Order 예약·Bound V2 Finalize를 요구한다. 같은 payload/Epoch/PTS는 제한된 합성 Retention 조건이며 Visual·실제 장시간 녹화 동등성을 뜻하지 않는다. 제품 API와 R99/R114/StatePreseed/NativeLifetime 경로는 불변이다.
- 같은 Catalog 전용 RetentionCoordinator를 seed 및 두 Writer에 유지한다. 수동 Hold/Pin/실제 Reader는 가장 오래된 서로 다른 세 ID에 둔다. 각 cycle 직전 실제 activeBytes+64MiB>108MiB, 정상 Admission·completion과 신규 Finalized1개·새 Order·File Evidence를 검사한다. callback 예외/거부를 Stop 뒤 전파한다. cycle별 다른 Deleted ID·정확한 Tombstone·ENOENT·Pending0·보호 생존·count/bytes 보존식을 요구한다. 삭제0/첫 성공 뒤 두 번째 실패를 PASS로 승격하지 않는다.
- fresh initial ordinal과 준비 Checkpoint의 cut으로 준비 Mutation count를 분리한다. 쓰기 정지/managed lease 아래 공개 Active reader로 baseline 이후 mutation의 ID/type/ordinal/raw SHA·prefix·추가 suffix를 검증한다. 예상 밖 세대 전환/중복/누락은 실패다. 두 cycle의 History는 baseline 이후 observed mutation이며 전체 cold History를 재구성했다고 주장하지 않는다. 최종 명시 Checkpoint는 자동 회전이 아니다.
- A 준비와 B 두 cycle은 같은 PID/OS Identity와180초 deadline을 공유한다. 각 경계의 Active/History와 Resource/Memory/FD를 결속한다. 정상 Finish·owner 반환 후 SHA 복제 Store에서 C fresh 재Open1회≤15초, 최종 활성/삭제 집합·Order·Pin·파일/Reader·Journal/Projection recovery를 대조한다. outer240초, RAM640MiB/RSS4GiB, variable/copy448MiB·combined896MiB, native/space로그4MiB·collector3초/16384B 및 기존 Scratch/FD 계약을 유지한다.
- Mock focused 정상/오류/경계: baseline/store/order/quota 불일치, 삭제0/두 번째 실패, Pending, Hold/Pin/Reader 훼손, 삭제 파일 잔존, History/Active 혼동·중복 mutation, recovery 불일치, Resource/FD/Identity 누락, deadline·출력/공간 초과, 최초 오류/cleanup 보존, 기존 모드 비간섭. native는 선행 통과 후 최대1회이며 실패 뒤 재실행하지 않는다. 네 완료 영역/UI/State/Readiness PASS와 독립이다.
- NOT_COVERED: Server HTTP/background 경합, 장기 History 증가, 반복 자동 회전 후 메모리 상한, 전체 heap 순간 peak, SQLite/VM cache 분리, Structured Search 성능. Memory P0 HOLD를 유지한다.

### NATIVE-RETENTION-HISTORY-01 — 제한된 고정 Active / 증가 History

- 기존 두 사이클 `--native-retention`은 유지한다. 별도 `--native-retention-history` opt-in은 동일 단일 채널 준비 후 정확히8사이클만 요구한다. 초기 count/bytes는 실제 seed와 Q108MiB/E64MiB로 계산하고 첫 cycle 이후 Active count/bytes를 고정한다. cycle2~8은 각각 새 Deleted1·Bound Finalized1·Order1 증가, Pending0·파일 증명·ENOENT·Hold/Pin/Reader 생존·정상 예약 반환을 요구한다. 부분 실행/중복 mutation/추가 삭제/다른 크기를 성공으로 승격하지 않는다.
- 준비 cut과 관측 History를 분리하고 cycle index·고유 artifact·실제 Active Journal bytes·동일 monotonic 원점의 Writer/Inspect/History/저장 구간을 결속한다. 부모는 기존 Resource/Memory pair sequence와 ACK의 Space 표본 번호·PID/OS Identity·receipt SHA를 결속한다. phase 이름만으로 모든 주기 표본을 완료 경계로 해석하지 않는다. Helper의 누적 History/Deleted/ledger 비용도 Allocator/RSS에 포함되며 제품 메모리에 전액 귀속하지 않는다.
- A+B180초/복구15초/감독240초와 기존 RAM640MiB/RSS4GiB·variable/copy448MiB·combined896MiB·Native/Space4MiB·artifact1MiB·Collector3초/16384B·FD/Scratch 계약을 유지한다. 매 다음 Writer 전 남은 cycle의 보수적 추정 비용과 Finish30초 여유를 확인한다. 기준 cycle 비용은 max(기존6.538초, 이번 완료 cycle 최대값)의2배이며 시간 보장이 아니다. 예산 부족은 새 Writer를 시작하지 않는 미완료 실패이고 기존 hard deadline도 유지한다. 첫 실패를 cleanup/증거 오류로 덮지 않는다.
- 자동 회전은 범위 밖이다. 기존1MiB Active 읽기·same generation/cut·최종 명시 Checkpoint 검증을 유지한다. 기존 R99/R114/StatePreseed/NativeLifetime·두 사이클 기본값과 공통 Collector/Isolation은 불변이다. 정상 Finish/최종 owner 반환 후의 복제·fresh reopen 계약은8사이클 최종 상태와 결속하되 실제 실행은 별도 승인 대상이다.
- Mock focused는 정확히8회/누락/중간 삭제 실패/Active·Order·Store·prefix·Pending·보호/Journal bytes·clock·표본 sequence·PID/identity·ACK 결속 오류, 예산 소진 시 후속 Writer 차단, 출력/공간/collector/cleanup 실패와 기존 모드 비간섭을 검사한다. Mock/정적 PASS는 C++ 컴파일·실제 삭제·시간/공간 적격성·복구 PASS가 아니다. 장기 메모리 상한·자동 회전·전체 heap peak·SQLite/VM 분리·Search/제품 혼합·State/Readiness/UI는 미검증으로 유지한다.

### R101-H01 / S01 — 실제 Catalog 보유자와 자료량·동시성

- H01: 기존 holder producer/collector의 opt-in 첫 3개 요청 전체 구간. 요청 종료 이전 대기·동일 mutex의 모든 보유 구간과 미계측 공백을 분리한다. 기존 7/41/77×1초 경로는 불변. 8192행/4MiB·누락/잘못된 설정/미종료/overflow 거부, 1초 이후 실제 보유자 반례를 실행한다.
- S01: R99 고정 120frame 입력의 실제 generation 원본·order·FinalizeBound 경계로 4/53/실제 (87MiB−64MiB)/파일 bytes 근처 channel별 활성량을 준비한다. private DB 주입 금지. 단독·장면2/구조화2·색인/녹화/retention 병행을 구분하고 최초/후속 요청·정확한 원본·권한·손상·취소·Stop을 확인한다. 실제 실행 계획의 고정 반복 수와 입력 hash를 부모 run에 남긴다. p95 2000ms/최대5000ms/RAM·공간·로그 예산은 불변이며 직접 PASS와45분 PASS는 별개다.

- R101-P01: 실제 Catalog retention 소비자의 authority/pending/exact-candidate 조회 분리. 전체 snapshot과 선택 결과의 동일성·typed hold 거부·실제 부족·원본 오류·예약·재Open 보호를 직접 확인하고, generic provider는 기존 거부/주입 계약을 유지한다. 정상 계획과 보호 후 잔여량 재판정은 전체 현재 snapshot을 유지한다. 4/53/cycle 실제 source-bound 병행 요청의 방문량·holder·정확성·지연·Finish를 전후 비교한다. UI 없음, 45분은 직접/플랫폼/독립/결속 통과 후 1회 조건부.

- R101-P03: 채널 계획·admission·보호 후 재판정은 같은 현재 cut의 해당 채널 후보만 받으며 모든 채널의 내구/진행 예약은 계속 합산한다. 서로 다른 두 채널·없는 채널·All 결과와 실제 보호/대체/부족 반례를 대조한다. derived source 전체 조회와 generic provider 계약은 유지한다. 직접 실행 진입점은 `recording_visual_contention_check.py`와 `recording_visual_contention_smoke.cpp`다.

- V450-MEM101-S02: 현재 원본 binding의 잠금 밖 파싱은 캡처한 envelope/행을 소유하고, 반환 전 현재 삭제·entry·원장 bytes를 재검증한다. `recording_generation_request_proof_smoke.cpp`의 정상/append/checkpoint/삭제/원본손상 결정적 순서와 기존 B proof 회귀로 검증한다. cache/파일/권한 의미는 불변이며 직접 성능과 구분한다.

- R101-C01: `recording_visual_contention_observer.mjs`는 초기화 전 수집 handshake 후 기존 process-metrics/workspace 피연산자와 RSS를 감시하고, `recording_visual_contention_check.py`가 실패/짧은 쓰기/초과/종료 잔여를 전파한다. `recording_visual_contention_contract.py`와 `recording_visual_contention_contract_test.py`는 실제 저장 출력의 요청 모집단·응답 shape/순서·trace 완전성·owner 반환·배경 확정/색인 게시를 판정한다. 이 응답 검사는 전체 exact-topk oracle나 실제 Seek 실행이 아니다. 배경 파동은 첫 요청 후 실제 2/4건 확정을 기다려 다음 요청을 시작하며 기존 writer/scan/retention 주기를 유지한다.

- R101-H03: 같은 8192행/4MiB 안에서 후반 실제 요청4/5/6 전체 구간을 선택해 first1/2/3과 구분한다. 단독과 배경 병행은 첫 요청 실패의 전체 보유자를 관측하며, 배경 없는 동시 요청은 후반 선택을 사용한다. collector는 선택 ID와 end를 대조하며 누락·손실은 fail-closed다. 모델/session 준비의 기존8GiB에는 모델·의존성·build·실행root·기존 익명파일·최대ONNX사본 예약을 합산한다. 모델 임시FD가 닫힌 뒤 live448 부모승인 전에는 색인 Collect를 gate하며 거부/EOF는 false 해제한다. 측정 중 phase 전환 표본으로 새 phase를 승인하지 않는다.

- R101-S03: 실제 RequestMedia 기존 eviction/응답hold/동시원본변경/정확seek/큰payload 회귀는95 native environment와 초기화 전 binary guard에서만 실행한다. 고정요청5초·90초 wrapper와8MiB/200entry cache를 유지하고 모델/session을 실행하지 않는다. `verify_visual_request_media_cache.py`와 `visual_request_media_cache_smoke.cpp`.

- V450-MEM101-S04: startup/visual 공통 확정 ID 목록은 인증된 같은 Catalog cut의 이미 읽은 행과 빈 namespace를 재사용한다. 비어 있지 않은 retired/tombstone/state 조회와 V1·정렬·pending/삭제 거부를 유지한다. source/output 독립 fixture ID와 append/checkpoint/pending 전후, 활성16·과거0/32/128 대조를 수행한다. 경로·채널·hold 필터를 새로 추가하지 않는다.

- V450-MEM101-S05: retention이 활성화한 segment-v2 파싱 재사용은 기존640MiB owner 안의 최대16MiB cache다. 매 호출의 인증 raw 읽기·순회·coverage는 유지하며 정확한 현재 bytes가 같은 경우만 typed row를 공유한다. cache miss/퇴거/큰 row는 원래 cold decode, 부재·변조·Finish 뒤에는 cache fallback이 없다. 같은 ID 변경, 작은 시험 예산 퇴거, reader 보유, Finish 해제와 같은 크기 node 변조를 기존 request-proof에서 검증하고 최종 병행/자원 결과를 별도로 확인한다. 다른 namespace·예약·보호·실제 용량 재판정은 유지한다.

- V450-MEM101-S06: retained V2 Decode 한 호출이 소유한 불변 raw의 성공한 SHA-256만 호출 국소 private 값으로 재사용한다. 공개 raw API·저장 인증·strict parse·canonical equality·currentness·16MiB/LRU·MemoryOwner→cache 잠금 순서·Finish/reader 수명은 유지한다. `recording_generation_request_proof_smoke.cpp`의 opt-in `--retained-digest`는 test-only EVP 전달 계측으로 원본 헤더 cold miss 3회/3L, 변경 헤더 1회/L 및 hit 1회/L을 독립 기대값과 대조한다(L=실제 raw bytes). 서로 다른 행/동일 길이 변경·비정규 canonical·mapping/잘린 행·저장 checksum 손상·source revision·퇴거·Finish 중 등록 거부와 최종 owner 반환을 검증한다. digest 실패는 성공 값으로 재사용하지 않으며 오류 행을 cache에 등록하지 않는다. OpenSSL-off는 기존 미지원 history 경계 및 strict retained Decode fallback을 별도 확인한다. 기존 default request-proof 실행은 유지한다. 이 단기 focused는 제품 UI/30분/120분·Search 성능·Memory P0 PASS의 대체가 아니다. 필수 실행 감독 미확보 시 실행하지 않고 NOT_TESTED로 남긴다.

- R101-C02: 배경 병행의 3개 요청 파동과 6개 확정 뒤, 기존 전체180/630초 안에서 실제 새 generation 게시를 확인한 후 Stop한다. 게시 완료 대기는 요청 지연 표본/추가 warmup이 아니다. 관측한 첫 degraded는 별도로 보존하고 기존 worker 주기의 실제 다음 완성 게시를 확인하며, 실패 attempt를 성공으로 바꾸지 않는다. stopped·누락·부모 deadline은 실패다. 최종 generation gate는 유지하고 이전의 조기 Stop 실행을 소급 PASS로 바꾸지 않는다.

### R102-F01 — FD 전이 관측과 완전 round 수집

- `recording_process_metrics.test.mjs` / `recording_process_metrics_fixture.cpp --transitions`: 별도 프로세스의 목록/상세 사이 close·pipe 재사용, duplicate inode 성장/truncate·마지막 close, 4회 불완전 거부를 동기화한다. 실제 OS와 파서/overflow 대역 검사를 구분한다.
- `recording_process_metrics.cpp`: 성공은 한 round의 필요한 상세 전수 관측만 인정. 직전 실패 slot을 새 목록에도 vnode인 경우 먼저 읽되 나머지도 다시 읽는다. absent/type 전이는 실패 진단이며 미관측 비용0이나 과거 객체 동일성 증거가 아니다.4회·8MiB·부모3초 유지. 같은 round의 dev/inode 중복은 관측 최대 logical/allocated를 overflow 검증 후 합산한다.
- `recording_foundation_observer.mjs` → `recording_current_observer.mjs`: 완전성/시각/고정 개수 오류 진단을 부모·동일 공간 피연산자까지 전달한다. 누락·권한·PID 변경·부분 반환/공간 초과는 실패. 순차 sample이며 순간peak/매핑-only 파일 전수 계상이 아니다.
- 정상 제품·공간/p95/요청 한도 불변. 최종8조건은 수집/플랫폼/독립검토 후 각1회,45분은 전부 통과 뒤1회 조건부. UI/새120분 없음.

R148-F01 사전 정의(기존 MEDIA-012 관측기 영향): 제품 실행0. 기존 PM01~07와 소비자 검사를 macOS/libproc 및 비특권 Linux/procfs에서 각1회 수행한다. child 명령/ack와 기존 detail hook으로 FD200/202를 번갈아 닫고 새 roster 전 재사용한다. 3회 실패 뒤4번째 전수 관측은 성공,4회 실패는 incomplete이며 실패 round의 다른 inode/bytes를 성공 round에 합치지 않는다. 실제 identity 읽기 후 최종 identity만 주입 변경하는 test-only hook은 거부를 확인하며 실제 PID 재활용 재현으로 주장하지 않는다. 기존 close/pipe/동일FD 다른inode·중복/크기변경·권한/short struct/소비자3초·8MiB/4회 조건을 유지한다. R147 실제 원인/안전한 개선이 입증되지 않으면 수집 알고리즘 수정 없이 HOLD하고, 이 focused PASS를45분 PASS나 R147 원인 확정으로 대체하지 않는다.

R149-Prep-F01 사전 정의(동일 MEDIA-012, UI/장시간 NOT_RUN): `recording_process_metrics_timing_fixture.cpp`는 macOS의 독립 단조 시간창0–75/300ms와 느린160ms 상세 호출에서 즉시/분산 재시도를 비교한다. 후보는 최초 round 기준 최소 시작0/25/100/250ms이며 직전 실패가 vnode EBADF/ENOENT일 때만 적용한다. capacity와 churn은 공통4회를 사용하고 hard failure는 즉시 거부한다. 가상 시계/결과 주입은 실제 OS 경합 증거가 아니다. 기존 즉시 방식의75ms 소진을 확인한 뒤 후보 기대 RED→구현→GREEN, PM01–07/소비자/macOS·비특권 Linux 영향 검사를 수행한다. Linux 즉시 경로·8MiB·부모3초·16KiB·전체 round 재수집/실패 round 폐기·identity/anonymous 집계는 유지한다. 실제 macOS 비교는 별도 child가 독립75ms 동안128개 vnode slot을 open/close하고 안정된8192B unlinked inode를 유지하는 baseline→candidate 각1회뿐이며 collector hook으로 close를 지시하지 않는다. 실제 경합/비교 가능성이 없으면 INCONCLUSIVE, 재실행하지 않는다. Timing Contract와 Real OS Benefit을 분리하고 제품 실행0,45분·Memory P0 HOLD를 유지한다.

### R103-H01 / P01 — 실제 혼합 부하의 후반 보유자와 원인 수정

- H01: 기존 mixed/HTTP/auth/2채널/4client/증거/A 경로에 진단 전용900초(전체1080초)를 연결한다. 요청77/78/79 전체 구간을 사전에 선택하며8192행/4MiB, 누락·손실 거부를 유지한다. 실제 C++ 생성→parser와 실제 자식 환경→종료 수집을 확인한다. 900초의 삭제0은 관측값이며45/120분 삭제 gate는 불변이다.
- P01: 제한 진단에서 실제 확인한 보유 작업을 대상으로 같은 원본·권한·K/F·삭제·정확한 검색·유한 메모리의 결정적 반례를 실행한다. 제품 변경 후 macOS/비특권Linux 관련 회귀와 독립 검토를 통과해야 같은 초기 상태의900초1회, 이후 조건부45분1회를 실행한다. 정적8조건 재실행·120분·UI는 포함하지 않는다.
- R103-P02: 실제 혼합 실패 뒤 닫힌 원본의 별도 복제본에서 Channel retention을 warmup All 뒤 채널별3회 대조한다. 기존 All 필터와 직렬화/hash·경로·hold·상태·이유가 같아야 한다. 같은 입력에서 before/after node read·시간·예약을 측정한다. 수정은 같은 잠금 cut 안의 segment→media-path 순차 join이며 Candidate/Pending의 정확한 현재 조회·삭제 보호는 유지한다. 작은 generation fixture에서 missing path/다른채널/hold/상태/손상·Finish를 별도로 검증한다. 결과 뒤 기준 완화는 하지 않는다.

- R103-P03: generation의 `kind/ID/m` 정렬과 RAM map의 raw ID 정렬을 구분한다. 실제 원장/snapshot의 `a`, `a-`, `a.`, `a:`, `a_`와 다른 채널·없는 경로를 구성하고 Channel/All을 변경하지 않은 exact Candidate와 독립 개수로 대조한다. 비용 helper는 `recording_retention_path_cost_smoke.cpp`, 의미 반례는 `recording_generation_request_proof_smoke.cpp`다. 최초 raw-ID merge의 누락은 예상 RED로 보존한 뒤 수정한다.

### R104-H01 / P01 — 실제 느린 혼합 요청의 보유 작업 분해

- H01: `slow-first`는 번호와 무관하게 완료 선택 경계에 먼저 도달한 실제2초 이상 요청(200/오류 모두)을 선택한다. 기존8192 slot을 최근4096/선택후4096으로 나누고 완료구간 덮어쓰기 최대end·동시 publish·진행 holder를 검증한다. 선택 시작보다 늦게 사라진 구간, 부족한 후속 slot,미완료 publish,정상 종료 누락은 incomplete다. 종료 뒤 해제된 관련 holder도 수집하되 다른 동시 slow 요청까지 전수 관측했다고 하지 않는다. 모두2초 미만이면 선택 없음과 요청 완료 수를 명시한다. 실제 client timeout/server completion은 각각 원출력에 유지한다.4MiB/전체시간/부하 불변.
- H01 반례: 앞/뒤로 이동한 ID,느린200,늦은503,선택 전 획득·선택 후 해제,복수 동시 slow,ring 정상회전/선택구간손실/후속overflow/중복/누락/진행중publish,생성→parser→혼합 환경/종료판정. 테스트 합성 구간과 실제 mutex/steady-clock 실행을 구분한다.
- P01:103의77/78/79 원문에서 실제 같은 mutex 대기와 작업/callsite 보유의 교집합을 산정한다. 중첩 phase 합산·타 요청 최대치 합산 금지. 추가 진단은 실제 mixed900/1080 최대1회다. 입증된 지배 작업·caller의 반복 비용을 제품 수정 전에 특정하고 정확성/권한/K-F/예약·메모리 보호 직접 회귀와 별도 검토를 통과해야 수정후900초1회로 진행한다.900초 전체·기존 지연/진행/수집 통과 후에만45분1회이며 UI/120분은 미실행이다.

- R104-H02: 기존 slot/row 크기는 유지한다. `RetentionAll/Channel/Pending/Candidate/Authority` holder의 counts[0/1]은 segment/path 순회 경과ns, [2/3]은 그 안의 lifecycle 조회 경과ns/방문V2 후보수다. 이 네 값은 wrapper에만 전달한 지역 배열이며 기존 thread-local 카운터에 더하지 않는다. 그 외 site의 counts는 기존 binding/cold-link/방문/bytes다. 순회 내부 비용은 inclusive이며 보유시간과 합산하지 않는다. 이 표식은 호출 결과·원본 검증·잠금 범위를 바꾸지 않는 opt-in 진단이다. no-slow도 endNs의 유효한 종료 footer가 필수이며 누락/음수/문자열은 거부한다.

- R104-P02: 원인 진단 종료 뒤 닫힌 소유 recording 원본의 byte-identical 별도 복제본에서 기존 retention cost helper(All warmup,채널별3회)를 사용한다. source/binary와 입력 manifest를 사전 고정하고 V2walk/path/lifecycle 비용·실제 node read·기존 digest/예약을 대조한다. helper의 진단 request는 HTTP 지연이 아니며,3회 호출의 holder 보존용이다. 컴파일과 비용 측정은 겹치지 않는다. 제품 수정 이후 같은 입력/호출 수로 비교하되 이 결과만으로 혼합 응답 PASS를 주장하지 않는다.

- R104-H03: 짧은 닫힌 metadata fixture에서 같은 채널3회에 대해 고정 TLS 4-counter(calls/cache hits/inclusive strict parse ns/canonical 후처리 ns)로 V2walk를 분해한다. Parse 안의 validation 직렬화는 inclusive parse에 포함된다. 수정 전 후처리는 두 번째 직렬화, 수정 후는 파싱 시 생성한 canonical의 exact 비교다. counter만 읽으며 cache 크기·퇴거·검증은 변경하지 않는다. 합성 HTTP 요청과 달리 이 자료는 직접 호출 비용이며 혼합 원인확정이나 응답 PASS를 대체하지 않는다.

- R104-P03: 캐시 miss의 동일 mappings 중복 strict 파싱과 canonical 재생성을 한 검증 흐름으로 통합한다. `recording_segment_parse_smoke.cpp`의 이전 파서 oracle과 정상/비정규/중복키/nullable/256 mapping/범위 오류의 수용·정규 bytes·실패 시 output 불변을 대조한다. 전체 부모 검증 완료 전 결과 미게시, 같은 원본 bytes의 정확한 비교, 기존 workspace/cache/owner 한도 유지. 닫힌 같은 입력 채널별3회는 비용 근거이며 실제 혼합 gate는 별도다.

### R105-P01 — 장면 요청의 원본 준비와 현재성 경계

- 기존 V430-I01-SOURCE/V440-PR77-06의 실제 V2 준비에 일반 V1/fallback 재탐색과 두번째 hold를 중복하지 않는다. 같은 Acquire의 segment/location/hold로 파일 inspect와 native 증명을 수행하되 최종 source binding/current state·파일 identity/mtime/ctime·권한·정확sample 검증은 유지한다. 준비 실패·취소·예외의 hold/FD 해제, 관련 파일/원장 변조·store/lifecycle·채널 변경은 기존 직접 oracle로 거부한다. 후검증·현재 binding 획득과 그 안의 재검증은 그대로 유지한다.
- 실제 RequestMedia 8MiB/200entry·oversized uncached·eviction/response hold 회귀와 generation proof/consumer 보호를 재사용한다. 같은 source의 여러 sample, 최초 Prepare 후 삭제/교체/변조·취소와 failed-output 불변을 직접 확인한다.
- before=104 제품, after=새 최종 제품. 기존 contention53 fixture의 single/visual-pair(신규 비용 분리용2visual)/parallel(2structured+2visual)/background를 각각1회,3waves로 비교한다. 기존180초/4MiB/RSS/space/p95≤2000/max≤5000을 유지한다. 고정 순서·동일 모델/계측·새 소유 root를 사용하며 컴파일을 실행과 겹치지 않는다. HTTP·증거/A의 전체효과는 별도 기존900초1회에서 판정한다. static shape/seek metadata를 exhaustive top-k/실제Seek로 확대하지 않는다.

### R106-P01 — 공유 source 읽기와 색인 수집의 점유 경계

- 105 요청69의 같은 mutex holder를 work/callsite/thread/request와 연결해 점유·wait overlap을 분리한다. 인증된 원문·현재 row/source/lifecycle·파일 검증을 유지하고, 긴 원문 획득/파싱·소유 결과 처리를 Catalog 잠금 밖으로 분리한다. current authority와 실제 의존 자료를 최종 재검증하며 cache hit나 revision만으로 원본을 대체하지 않는다.
- 색인 Collect의 목록/metadata/binding 재획득을 실제 소비자까지 연결한다. 후보 멤버십·새 관련 후보·삭제·잘못된 상위 후보·동점/정확sample 의미와 기존 결과 admission을 유지하고 전체 이력 DTO/cache를 추가하지 않는다.
- 고정 읽기 준비 latch에서 허용된 검색/쓰기·checkpoint 진행, 관련 삭제/변조/권한/authority 변경 거부, 취소·예외·예약/FD 마지막 해제를 직접 확인한다. 기존 generation proof/consumer와 source/RequestMedia 회귀를 변경 영향에서 재사용한다.
- 비교는105 최종제품 before와 새 고정 after의53/parallel 및cycle/background 각각1회·3waves, 순서before→after다. 기존180/630초·4MiB·공간/RAM·p95≤2000ms/max≤5000ms를 유지하며 컴파일을 겹치지 않는다. 실제 seed hash와 잔여 입력차이를 기록한다. native 직접 비용은 HTTP·증거/A 지속 효과를 대신하지 않으며, 독립 검토 후 기존900초1회와 조건 충족 시45분1회로 별도 판정한다.

### R107-H01 / P01 — 실제 열화 자료의 Journal 하위 비용과 요청 전체

- H01: opt-in `MEDIA_SERVER_VERIFY_CATALOG_SUBCOSTS=1`에서 기존 holder의 고정4개 counts를 Journal mutex 대기·managed authority·identity lookup·cold read/parse 경과ns로 전환하고 basis 표식을 보존한다. 요청 summary의 journalCostNs는 같은 thread 요청 전후 차이다. CPU 시간이나 물리 I/O 시간으로 해석하지 않으며 cold와 그 안의 authority는 중복 합산하지 않는다. 기존8192행·320B행·4MiB로그·선택 구간 완전성은 유지한다. off에서는 이전 카운터 의미를 유지한다.
- P01: R106 종료 원본의 별도 소유 복사본(원래 파일 bytes 검증)을 이용해 재Open 후 실제 source Collect/준비/현재 검증 비용을 고정3회 관측한다. 재Open 상태는 연속 실행의 cache/reader 상태와 다르며 이를 동일한 HTTP 운용으로 표시하지 않는다. 지배 경계 확인 후 같은 원본의 독립 복사본과 동일 호출/계측으로 비교한다. 원인 대조와 실제 혼합 PASS를 구분한다. 자료 변경·손상·K/F·권한·취소·자원 회수는 기존 직접 소비자와 변경 경계 반례로 보호한다.
- P02: 필요한 실제 HTTP 재현은 분석으로 선택한 상태와 실행 전 고정한 횟수/순서로 실행한다. product/fixture source·모델·원본 hash·전체 응답·Catalog 하위 경과·배경 진행·소유를 함께 보존한다. 수정후900초는 직접 인과/정확성/독립 판단 통과 후1회이며45분/120분은 제외한다.

- **R107-P03**: 실제 historical archive hash의 test-only final-binding latch 동안 Catalog 조회·내구 Reserve 진행; append/checkpoint 뒤 동일 원문, Finish/tamper 및 strict I/O 완료→재잠금 사이 변조·Finish→재Open 뒤 미게시. 기존3초 동기화·안전 join·원본/권한/예산·구성 행렬 유지.

### R108-P01 / H01 — retention 고정 읽기와 최신 삭제·예약

- 내부 RetentionSnapshot Channel/All: 동일 원본 cut의 비영속 disk clone에서 전체 인증 순회·상태/path join; 반환 직전 해당 준비 중 변경된 segment만 현재 자료로 재결합하고 hold/job/내구 예약은 현재 값. clone/delta/반환값은 기존 owner에 예약, 명시 Finish 오류 전파. 현재 retention 의존8namespace는 최종 잠금 안에서 raw key/value 해시를 끝까지 검증하며 JSON/DTO join을 반복하지 않는다. 전수 이력 RAM fallback 없음.
- 직접 기대값: 기존 locked snapshot과 후보/순서/경로/상태/예약 동일; 준비 latch 중 실제 조회·쓰기 진행; 새 확정·삭제/pending·hold·checkpoint·authority 상실·예외/예산 거부·변경 수용 상한 반례. 전체 path namespace 인증 유지, 같은 크기 원본 value 변조·큰 V1 reason 개별 예약·새 job의 내구 예약/보호를 직접 확인한다. delta 유실은 거부이며 재시도/빈 결과 아님.
- R108-H01: R107 실제 HTTP helper, 닫힌 R106 원본911파일 동일 hash, before/after 각1회,3waves/12응답·5초·p95 2000ms·최대5000ms·writer/index/87MiB/64MiB retention·명시 Finish. 기존630초/4MiB/model8GiB/live448MiB. 컴파일과 성능 실행 분리. 실패 보존, 통과 전900초 미실행;45/120분 제외.
- macOS와 기존 비특권 Linux generation/crypto/SQLite 관련 직접 wrapper, 기존 K/F·삭제/보호·source/request proof 영향 회귀. UI 비대상; 직접 HTTP는 evidence/A 지속 혼합을 대체하지 않음.

### R109-H01 — 동일 HTTP 느린 묶음과 실제 판정 계약

- 채택된 R108 소스와 동일한 종료 원본911파일(50,664,710 bytes)을 별도 소유 복사본으로 사용한다. before/최종 after 각1회, 순서 고정, 컴파일과 측정 분리. 기존 whole-request `late` 선택(4/5/6),6개 장면 summary,8192행·4MiB·630초·102 공간 관측을 유지한다. 선택되지 않은 요청은 완전 holder 근거가 아니다.
- 3묶음12응답, 요청5초, p95≤2000ms·최대≤5000ms, 쓰기6건·새 색인 게시·명시 Finish·마지막 소유 회수가 직접 조건이다.12표본의 p95는 최대와 같다. 실제 helper/부모/사전 계획에는 `removed>0` 조건이 없으므로 삭제0은 관측 한계이며 추가 FAIL 조건이 아니다. R108 p95 FAIL과 장시간 삭제 gate는 그대로 유지한다.
- 현재 원본·권한·8namespace 인증·K/F·hold/job/예약·1024 changed-ID 거부/쓰기 진행을 보존한다. 직접 조건과 독립 검토가 통과한 경우에만 기존900초1회;45/120분 제외.

- R109-P01: 실제 Catalog mutex를 사용하는 timeline projection을 holder에 포함하되 기존 Projection phase 의미는 유지한다. 제어된 다른 thread 보유·선택 요청 대기의 겹침을 검사한다. 원본 namespace의 기존 ForEachEntry 순회로 각 행의 인증·canonical/domain·수명과 순서를 유지하며 반복 NextOwned root 탐색을 제거한다. 기존 timeline/generation consumer의 이벤트·삭제·범위·정렬·오류·권한·K/F 회귀와 같은 종료 원본의 before/after 각3회 고정 timeline 비용을 대조한다. 이 비용 검사는 HTTP gate를 대체하지 않는다. 내부 helper `scripts/internal/recording_timeline_stream_cost_smoke.cpp`는 기존 runtime에 링크해 같은 원본의 공개 timeline을 채널별3회 호출하고 유한한 결과 hash·비용만 출력한다.

### R110-H01 — 실제 이벤트 후보 projection과 동일 HTTP 목표

- 구조화 `/ops/api/recordings/search`의 `QuerySearchEventTimeline` → `SnapshotTimelineWithContext(event_candidates_only=true)`를 직접 대상으로 한다. 109 종료 원본 911파일의 동일 hash 복사본, 기존 3묶음·구조화2/장면2·12응답·쓰기6·새 게시·명시 Finish를 사용한다. before 1회 후 최종 after 1회, p95≤2000ms/최대≤5000ms/요청5초·기존 자원/수집 한도를 유지한다. 삭제0은 이 직접 검사의 추가 실패 조건이 아니다.
- R110-P01: 고정 5단계(segment/retired/job/reference/Collector)의 방문 행·인증 node 읽기·경과를 잠금 밖에서 기존 bounded completion 출력으로 보존한다. 이벤트 후보와 공개 전체 timeline 비용을 분리한다. 현재 인증·coverage·삭제·job 상태·unplaced/total/순서/범위·예산/예외·checkpoint/권한·동시 reader 회귀를 유지한다. 일반 전체 timeline 비용은 HTTP 합격을 대신하지 않는다.
- 내부 변경의 macOS/비특권 Linux 직접 회귀와 독립 검토 후 동일 HTTP 목표가 충족될 때만 기존900초 진단1회. 45분·120분·UI·공개는 제외한다.

- R110-P02: 현재 authenticated raw의 전체 SHA-256·길이와 기존 full strict/canonical 성공에서 얻은 channel/retention scalar를 결속한다. 기존 full-row exact-byte cache는 유지하고 합산16MiB·640MiB owner·Set/erase/Finish를 공유한다. 선택 event는 기존 전체 Decode, 제외만 memo로 판정한다. 같은 길이 채널 변경·retention 변경·cold miss/512B 시험 cache·malformed 다른 채널·현재 scratch 손상·이전 cut·Finish 반례는 `scripts/internal/recording_generation_request_proof_smoke.cpp`에 둔다. raw hash 동일성을 엄밀한 byte 비교와 동일하다고 주장하지 않는다.

### R111-H01 — 현재 열화 원본의 실제 장면 HTTP 단독·동시 대조

- 기존911파일 hash map·실제 인증 HTTP에서 B(장면2)→A(장면1)→C(장면2+구조화2)를 각3묶음1회 실행한다. A/B는 원인 분리이며 최종 판정은 C12응답200·p95≤2000ms·최대≤5000ms·쓰기6·새 색인·Finish다. 배경 설정·부하·5초 요청·630초 전체·4MiB 로그·기존 공간/소유 상한은 같다.
- 현재 원문/권한/삭제/새 후보/top-k/seek·hold·checkpoint·cache cold/퇴거/예산·예외/취소와 마지막 소유 회수를 영향 직접 회귀로 보호한다. 각 실제 수정 후보의 비교 순서·횟수는 실행 전에 고정하고 불변 바이너리 재시도는 하지 않는다. 최종 직접/독립 검토 PASS 때만900초1회,45/120분·출시는 제외한다.

R111-H02: A/B/C 기준 대조 뒤 GetOwned namespace별 고정 6개 count/ns와 기존 decode/node counter를 요청 요약에 연결한다. 변경 전 상세 C 1회, 이후 변경 후보의 B→A→C 각 1회를 사전 고정한다. 계측은 원문·경로를 출력하지 않고 기존 3072-byte 요청 행 및 4MiB 로그 상한을 유지한다. 하위 elapsed는 inclusive이며 Catalog 전체 보유와 중복 합산하지 않는다.

R111-C01: 기존16MiB exact-byte parsed cache의 사전순 퇴거를 실제 최근 사용 순서와 대조한다. 작은 시험 예산에서 A/B 확보→A hit→C 추가 후 A 유지·B cold 재획득을 기대한다. 현재 구현의 예상 RED는 hot lexical-first row assertion이며 빌드/환경 오류는 RED가 아니다. 추가 list/key 비용도 같은16MiB/owner에 사전 예약하고 raw 변경·손상·Finish·지연 reader·예산·예외 기존 반례를 유지한다. 실제 HTTP의 hit/parse/응답 비용은 별도 판정한다.

R111-C02: candidate1 실제 C12응답은 p95 2765.92ms FAIL로 보존한다. 완전한 요청1/2에서 index SnapshotStatus+CaptureVisualSourceKeys 중첩 약1073ms를 근거로, 기존 checkpoint token 선택을 유지하고 full retention 검증 순회에 시각 source key 생성을 결합한다. 모든 reservation/path/reason/hold/job 검증 유지, V2 finalized key와 V1 unsupported는 path 제외 전에 수집하며 실패 시 미게시한다. 기존 key oracle·missing path·후반 손상·failed token 후속 성공·append/delete/checkpoint·예약/reader 회귀. 후보2는 최종 코드 동결 후 B→A→C 각1회, 한도 불변이며 컴파일과 겹치지 않는다.

### R112-F01 — 보존 실패 MP4의 정확한 프레임/시간축 결속

111 원본 SHA `268368de002ea717e51c017f374d9285dc4f6941c18047e524d0f6d7b3ed0379`를 별도 소유 사본에서 읽는다. 원장 ordinal90/original2966666666ns → native5900/3000, edit0 → target1966666667ns를 실제 DecodeVisualFrame software-only/5초/1ns 경로에서 1회 대조한다. 독립 packet/sample 표와 시작점 순차 decode는 각각1회 원인 대조이며 제품 자동 retry/fallback이 아니다. 첫/마지막·없는 sample·취소·변경·FD/offset·미게시와 실제 ExtractMedia/package/독립 readback을 관련 기존 fixture로 검증한다. 결과·미재현·플랫폼 차이를 모두 보존하고 raw PTS와 stream time을 구분한다. 새900/45/120분 및 UI 없음.

R112-F02: 같은 실패 파일에서 seek/순차 모두13출력·마지막966666666ns, libav ghost frame 해제 후 get_buffer2 실패를 보존한다. SoftwareOnly avdec_h264 인스턴스만 max-threads=1로 생성/읽기검증하고 자동정책·factory·runtime은 유지한다. 고정 대조는 보존 파일 첫/중간/목표/없는시각 각1회, 두 동시 목표 추출1묶음, 기존 red/VFR/첫끝/FD/취소/변경/disabled와 실제 package/별도 readback이다. RGB oracle은 정상 red fixture와 독립 순차 출력의 적용 범위를 구분하며 원본 참조 누락 자체의 수리로 확대하지 않는다.

### R114-F01 — 고정 혼합 입력의 gap/keyframe/loop 출력 범위

- 113 보존 파일의 sample hash/ordinal/PTS/DTS·box/payload를 원장과 대조한다. 원본의 빈 ordinal을 fixture가 새 프레임으로 채우지 않는다.
- 실제 managed writer에 고정 입력의 6전이(113 ordinal 부분집합, 분할 keyframe61/91 누락, 교대 gap, key31 시작/91 누락, source 세대 전환, 정상120)를 각1회 전달한다. 원장/file evidence의 ordinal·hash·세대·sample 수와 정상/선택 프레임 decode를 확인한다. 과거 upstream 누락 발생 위치 복원으로 확대하지 않는다.
- 한 source 세대의 최대120 AU와 고정 mux metadata/sample-table 상계로 S를 산정한다. 결과 관측 최댓값＋여유율은 사용하지 않는다. legacy continuous-r98는 보존하고 새 profile은 S/H/P/Q/M·초기/재활성/재시작·source freeze·출력 guard에서 함께 대조한다.
- 실행 전 고정 범위: macOS/Linux 각6전이1묶음, 기존210 prefix1회와 관련 writer/retention focused 회귀, generation live/copy/reopen 각1묶음. 각각 기존 시간/공간/로그 한도 사용. compilation/준비 오류는 별도 보존 후 범위 내 보완한다. 새900/45/120 및 빈-root 예행 실행은 하지 않는다.
- 경계/초과·입력 hash/codec/sample 변조·잘못된 수집·실패 피연산자 전파를 검사한다. 643개 보호 소유와 실제 부족 거부·해제 후 회복, generation/copy448MiB 정책·최종 Finish/owner 회수를 확인한다. 직접 공간 PASS는 장시간 peak 보장이 아니다.

### R116 Recorder 전달 연속성과 정확한 증거 직접 검사

기존 S10 입력/managed writer·evidence 계약의 영향 회귀다. 새 공개 API가 아니며 장시간/UI PASS가 아니다.
- `recording_recorder_continuity_smoke.cpp`: 같은 실제 AU의 source observation→SharedStream Recorder queue→writer→확정 source binding/file evidence를 대조한다. 정상 소비의 원본 ordinal/hash, 제한된 callback 보류로 인한 실제 포화, 다른 subscriber 진행, 중간 delta/키프레임 경계·generation·Stop/detach를 검사한다. 손실 전 수용한 prefix 보존·명시 공백·다음 keyframe 회복과 예약/FD 해제가 기대값이다.
- 보존115 MP4의 native target1.8초·원본2.8초 compressed sample/decoded frame은 별개로 대조한다. decoder 목표 미검출은 거부·미게시, 정확한 sample 부재는 extractor에서 거부한다(기존 builder의 unsupported 메타데이터-only partial 계약은 유지). 정상 회복 원본은 정확한1ns sample·PNG/manifest·독립 readback을 요구한다. 자동 재시도·가까운 frame 대체·정상 혼합 gate 완화는 금지한다.
- `recording_preserved_frame_smoke.cpp`의112 마지막 sample, 관련 writer/session/input/evidence 권한·취소·재Open·소유 검사와 macOS/비특권 Linux 경계를 유지한다. 고정된 짧은 진단은900/45/120분·전체 acceptance/UI와 분리한다.

### R118-S01 — 누적 상태의 실제 source 소비와 HTTP 경합

- `recording_degraded_http_smoke.cpp`의 별도 source-small/source-parallel 모드: 같은117 입력 MP4, FileSource/SharedStream/두 Recorder, 기존 구조화2/장면2 HTTP 3묶음. 작은 상태는 실제 source120AU 준비, 큰 상태는117 종료 원본의 byte-identical 사본 재Open이다. 각 후보에서 작은 상태→큰 상태 각1회, 1200AU/source 진행(정지 경계의 추가 AU는 실제 oracle 집합), source 진행55초·전체630초·4MiB 로그·기존 자원 상한을 고정한다. 준비 cache/reader는 과거 live 복원이 아니다. 증거/A 지속 부하는 이 직접 검사의 범위 밖이다.
- 정상 입력은 보류/drop 주입 없이 실제 Analysis peer의 유한2048AU/channel 원본 oracle와 확정 binding의 generation/ordinal/PTS 집합이 같아야 한다. 12응답200·p95≤2000ms·최대≤5000ms, 새 내구 확정과 새 segment 문서의 실제 색인 게시(단순 generation 증가 불충분), 정상 Finish·소유 회수를 각각 판정한다. 실패 원본과 비용을 모두 보존한다.
- 기존 opt-in subcost 계측에 Recorder 고정 카운터·queue timestamp(8B/entry)·writer12단계 count/sum/max만 연결한다. 단조 시계 elapsed이며 중첩 단계 합산 금지, source/drop/수용·확정은 별도 값이다. 로그는 join/Stop 뒤 잠금 밖에 한정하며 기존 수집 한도를 유지한다. 제품 변화 후116 정상/강제 과부하와 관련 권한·내구성·수명·macOS/Linux 회귀를 수행한다. 직접 목표와 독립 검토 전900초 진입 금지.

- R118-S01 준비 보완: source 모드만 제품과 같은 `recording/visual-cache`를 사용한다. 사본의 영속 cache 재사용은 live cache 복원이 아니다. HTTP는 두 source 시작 뒤2/4/6초의 세 묶음으로 구간 전환과 겹치게 요청하고 실제 시작 시각을 남긴다. 기존 helper의 바깥 cache 경로 실행과 초기0.3초 HTTP 실행은 준비/초기 입력의 한정 근거로 보존하며 새 대조와 합치지 않는다. 보완 fixture의 작은 상태→누적 상태 각1회 후 원인에 따라 제품 변경 여부를 판단한다.
- 영속 cache의 generation=null은 알려진 worker-instance 이력 미보존 의미로만 수용한다. 새 게시 검사는 generation 증가와 별도로 기존 공개 장면 HTTP(limit200)의 새 segment hit·현재 binding을 확인한다. 이 보조1요청은 원래12응답 성능 모집단에 섞지 않는다. 초기 cache 게시 뒤 숫자 generation을 요구한 준비 FAIL은 보존하고 수정된 fixture의 누적 상태를1회 실행한다. 작은 상태 기존12응답 비용은 query/제품 불변 범위에서 재사용하되 추가 게시 assertion 실행으로 소급하지 않는다.

### R118-S02 — 긴 retention 준비와 예약 진행/완료 분리

- 같은 실제 소스의 누적 대조에서 admission/release와 queue 지연을 분리한 뒤, 신규 admission 직렬화는 유지하고 진행/완료의 짧은 회계 잠금을 분리한다. 물리 free와 outstanding/event 예약을 같은 잠금에서 캡처하고 긴 계획 동안 예약 상계를 줄이지 않는다.
- `recording_retention_smoke.cpp`: snapshot을 latch로 보류한 동안 Continuous/Event 진행·완료가 반환해야 한다. 이전 free와 나중의 감소 예약을 섞은 거짓 admission과 snapshot 뒤 사라진 event 예약의 quota 누락을 거부해야 한다. latch3초·반환 관측500ms, 실패에도 해제/join. 기존 동시 admission·보호/대체 후보·물리 공간 부족 회귀를 유지한다. baseline 코드에서는 진행 완료 assertion2개가 예상 FAIL이고 빌드/환경 실패는 RED가 아니다.

- R118-S03: `recording_derived_jobs_smoke.cpp`의 실제 Catalog 내구 예약4096B와 free7000B에서 추가4000B는 거부한다. provider 호출 순서로 durable snapshot→physical free를 직접 확인한다. 독립 검토에서 발견한 초안의 역순 회귀를 보호하며, 실제 파일 쓰기 경합 재현으로 확대하지 않는다.

- R118-S04: 주기 retention은 admission 잠금을 유지한 동일 All cut 하나를 채널별 Plan에 읽기 전용으로 공유한다. Pending1+candidate1+authority2의 호출4개, 채널별 quota/삭제/현재 권한 회귀를 확인한다. event 예약은 cut 이전 상계, free/outstanding은 cut 이후 채널별 동시 캡처. All 후보의 추가 동시 RAM은 기존 소유 예산 거부를 유지한다. 이 변경 후보의 작은 상태→누적 상태 직접 대조를 각각1회 수행하고 원래12응답·보조게시·Recorder 결과를 분리한다.

- R118-S04 추가 직접 회귀: 실제 Catalog에 두 채널 각2개 원본을 확정하고 채널별1개 용량의 periodic 계획을 실행한다. pin된A원본 보존/A다른원본 삭제, B의 오래된원본만 삭제와 실제 파일/내구 삭제상태를 대조한다. HTTP 성능 source는 불변이며 이 검사 소스 추가 뒤 해당 focused만 재검증한다.

### R119-S01 — 누적 admission·실제 게시·HTTP 수신·명시 종료

- R118 source-small/source-parallel 입력·속도·12요청과 별도 limit200을 그대로 사용한다. 게시본 ReadView의 새 segment membership을 읽기 전용 probe로 확인한다. generation 증가/영속 cache를 membership으로 대신하지 않는다.
- HTTP id/route/시각/status/헤더 수신/bytes/실패 syscall errno를 예외 전에 보존한다. 원래12모집단과 auxiliary200을 분리하고, 이미 계산 가능한12지연은 보조 실패 전에 출력한다. 자기 소유 서버/worker Stop과 RuntimeStorage Finish는 최초 오류를 보존한 예외 경로에서도 별도 보고한다.
- admission 계측은 고정7개 elapsed 슬롯(wait/pending/free/snapshot/plan/apply/reserved-unobserved),128호출 cap이다. 출력은 admission 잠금 해제 후에만 한다. 중첩 전체 비용·CPU·서로 다른 최대값을 합산하지 않는다.
- 첫 진단은 수정 전 제품 의미+관측 보완으로 누적 상태1회. 이후 입증된 수정 후보는 작은 상태→누적 상태 각1회, 동일 query·관측·budgets로 직접 비교한다. 원래12실제200·p95≤2000ms·max≤5000ms, 실제 새 문서/보조공개조회·source수용·Stop/Finish가 모두 필요하다. 실패 최초출력 보존, unchanged바이너리 성공 반복 금지.
- 내부/직접 검증이며30분·120분·UI 대체 아님. 조건 충족 및 독립 검토 뒤에만 기존900초1회,45/120분 제외.

- **R119-P01**: native generation admission private 준비 중 quota 증가/감소·정책 제거·hold·예약 완료·다른 채널 admission과 예외를 latch로 겹친다. 현재 정책/공간 판단, no stale reservation, FD 회수·authority 유지. 기존 R108 변경-ID/원본 손상/재Open 경계 재사용. custom provider 실제 부족(70>60) 거부와 fresh50 수용을 대조한다. UI 없음; focused macOS/Linux, 장시간은 직접 목표 후 별도900초1회만.

- R119-S01 추가 원인 대조: prepared-large의 실제 `degraded`/cache 게시본 실패를 collect/encode/build/save 중 하나로 분리하기 위해 기존 SubcostEnabled에 16회 상한의 stage·row·제한된 오류 코드만 연결한다. 같은 누적 source 조건 diagnostic-index 1회, 성능 개선 근거가 아닌 실패 원인 대조이며 기존 판정/부하는 유지한다.

- R119-P02: 최초 요청 cache miss의 PrepareSource 최종 현재성/파일 상태 검사와 exact PTS+AU hash seek를 같은 호출에서 수행. 기존 proof 재사용·event·Encode·최종 hit 경로는 재검증 유지. 정상 seek metadata/단일 hold, hash·timebase·sample 불일치/취소/기한/출력 불변 및 기존 파일 변조·path 교체·퇴거/owner 회귀를 focused macOS/Linux에서 확인한다. UI 없음.
- R119-S01 준비 실패 보존 및 교정: 최초 owned seed 추출이 archive0600 잠금 파일을0644로 만들어 새 Save를 거부했다. 원본 archive와 최초 실패는 불변. 새 실행 사본에 archive 권한 metadata를 복원하고 bytes/hash+mode를 결속한다. corrected control(기존 prepared/index diagnostic 바이너리) → fused 후보 각 누적1회 순서로 고정; 두 빌드 완료 후 실행. 기존12요청/limit200/Recorder/Finish/공간 기준은 유지한다.

- R119-P03: parsed source context hit도 현재 raw 인증 I/O 동안 Catalog를 해제하고 reacquire 뒤 authority/정확한 segment·lifecycle·source entry와 caller media/path를 재검증한다. hot hit latch에서 실제 timeline/내구 reservation/Checkpoint 진행, 삭제·자원 거부, 원본 손상 회귀. 기존 continuous-cut=true 자기선언은 더 이상 사용하지 않음. 교정된 fused-large(12 p95/aux 수신 FAIL) 보존 뒤 hotread 후보 누적1회. 먼저 focused/matrix, 빌드 종료 후 동일 입력/권한/부하/한도에서만 실행.

### R120-S01 — limit200 원본 준비와 전체 직접 응답

- R119 누적 seed의 bytes/mode·source-parallel 입력/속도/query/모델/관측/예산을 유지한다. 후보별 반복 수·순서를 사전 고정하고 빌드와 성능 실행을 겹치지 않는다. 원래12 실제200/p95≤2000ms/max≤5000ms, 별도 limit200 전체HTTP200/클라이언트5초, 새 게시 membership, Recorder 수용, 명시 Stop/Finish를 각각 판정한다. 모든 개발 실패와 실행별 차이는 [120 검증](release-artifacts/v4.5.0/120-validation.json)에 보존한다.
- 요청 내부 고정512개 immutable index 문서 참조와12카운터로 eligible/final의 최초/repeated miss 횟수·inclusive ns, 실패·proof bytes 합계/최대·oversized를 관측한다. 초과는 complete=false. 기존1024요청·4MiB 로그 제한과 수집 실패 전파를 유지한다. payload/ID 전수 로그·현재성 변화 원인의 추정은 하지 않는다.
- **R120-P01**: binding tuple의 배열 view·정확한 vector capacity·nested 비소비 문자열 검증-only 처리. 실제869행 corpus의 canonical 동등성·3회 고정 파싱 비용/typed capacity, malformed tuple·duplicate·surrogate·숫자·실패 output 불변·입력 소멸 뒤 반환 소유를 검사한다. segment24필드/mapping9필드 비교는 독립 canonical oracle와 대조한다.
- **R120-P02**: source 전용 compact Journal proof는 최초 strict 인증 payload를 해제하고 현재 raw·파일·authority 인증 뒤만 전체6필드 identity를 반환한다. active/historical 전환·same-size/다른 행/inode/symlink/hardlink 손상·자원 거부/취소·checkpoint 동시 읽기, 일반 mutation full envelope 계약을 검사한다.
- **R120-P03**: logical mutation의 중복 schema/strict 파싱 제거. 중첩 archive는 expansion 전 거부하고 canonical/CRC/raw SHA/logical identity/typed 오류는 유지한다. 원장 및 crypto/SQLite/generation 네 구성 회귀를 확인한다.
- **R120-P04/P05**: 최초 full binding/file 검증 뒤 exact native seek 필드만 선예약해 보유하고 상세 binding·중복 canonical string을 실제 해제한다. context는 수명이 보장된 불변 typed segment를 차용한다. 현재 raw·모든 typed field·path·FD/stat·identity 변경 거부, 기존 NativeSeek/legacy fallback·8MiB/200항목·응답hold의 합산 소유를 검사한다. byte eviction은 legacy managed4×3150, native는 실제 보유량과201파일 entry eviction으로 분해한다. native32×3150 case의5초 소진 FAIL을 조합 검사의 PASS로 바꾸지 않는다.
- **R120-P06**: final 단계만 아직 소비할 selected source보다 미선택/소비완료 entry를 먼저 퇴거하고 각 집합 내 LRU는 유지한다. 이미 확정된≤200hit/index를 차용하며 새 proof/FD/cache 한도를 만들지 않는다. 실제201파일에서 early final miss·복수 selected sample·마지막 hold 반환을 확인한다. eligible의 ID/중간heap 후보 방문·오류 전파와 final 검증/출력 순서는 그대로다.
- **R120-P07/P08**: ephemeral source identity는 인증된6필드의 길이-prefix streaming SHA로 계산한다. 영속 hash/원문 인증·임시 예약은 유지한다. media wrapper에서만 현재 raw/SourceEntry 이후 전체 media/path 검증을 한 번 수행하고, 비media Collect와 초기/최종 FD·권위 검증은 유지한다. 6필드 차이·구분자 충돌·physical 표현 독립·active/history 예산 실패와 비poison을 검사한다.
- 낮은 점수 앞선ID 손상·중간heap 진입 후 탈락하는 후보의 오류, 삭제와 손상 구분, 동점·필터·복수sample exact seek, 원문/권한 변경·cold/hit/퇴거/oversized·취소/Stop/자원/부분I/O·마지막 owner 반환을 관련 macOS/비특권 Linux에서 확인한다. UI/장시간 대체 아님. 전체 직접 목표와 독립 검토 통과 때만900초1회이며45/120분은 제외한다.

### R121-S01 — 같은 실행의 원래12응답·보조limit200와 Catalog 대기

- R120 요청1/2의 같은 mutex 보유 union과 waiter를 먼저 대조한다. 비계측 CaptureSearchSource/ValidateSearchSource에 기존 bounded holder를 연결하고, Lock/try_lock/Unlocked·선택 전후 구간·미계측 잔여를 구분한다. 과거 미귀속 시간을 소급 확정하지 않는다.
- 최초 진단은 계측만 변경한 누적 source-parallel 1회. 기존 bytes/mode·입력·build flags·query·모델·부하·collector·4MiB를 유지하고 성능 실행과 빌드를 겹치지 않는다. 이후 제품 후보별 실행 수·순서는 실행 전에 고정한다.
- 같은 실행의 원래12 실제200/p95≤2000ms/max≤5000ms, 별도limit200 전체200/정확한200항목/클라이언트5초, 새 게시 membership/public hit, Recorder 기대수용·다른 subscriber, 명시Stop/Finish·owner/수집을 각각 판정한다. 서로 다른 실행의 PASS를 합치지 않는다. 직접 전체+독립 검토 후만900초1회,45/120/UI 제외.
- R121-P01: CaptureSearchSource의 V2 전체 입력을 기존 authenticated ForEachEntry로 읽고 같은 cut의 실제 row에만 present_in_current_cut을 전달한다. 모든 채널 raw/namespace 인증, retired/tombstone/state, ID순서·mapping·unknown·반환 budget·최종 ValidateSearchSource는 유지한다. generation snapshot/active/reOpen·held model·관련변경/무관변경·손상·capacity 실패 출력 불변을 기존 source/generation focused와 추가 독립 기대값으로 대조한다. 동일 계측의 변경 후보 source-parallel 1회, 빌드/회귀 완료 후 실행.

- R121-P02: `CaptureSearchSource`의 채널 제외는 현재 authenticated raw와 기존 제한된 scalar memo가 일치할 때만 DTO 재구성을 생략한다. 선택 채널 Continuous 포함·같은 길이 채널 전환/손상·이전 cut·제외 consumer의 lifecycle 오류/거부·namespace 손상·Finish 회수를 request-proof 직접 검사로 확인한다. 원래12/보조200 판정과는 별도이며 첫12개 capture의 유한 행/제외/memo/parse 계측은 잠금 해제 후 출력한다.

- R121-P03: `PreparedSource::Impl`의 immutable segment 수명을 첫 binding 준비부터 마지막 reader까지 사용해 중복 canonical 문자열만 제거한다. 최초 strict materialization·현재 raw/SourceEntry·media/path 전후 확인·파일 증거/seek는 유지한다. request-proof의 실제 AcquireMedia/두 binding/변경 media 거부, 기존 visual-source와 RequestMedia의 cold/hit/eviction/oversized·파일/권한/Stop/소유 회귀를 적용한다. 같은 누적 HTTP는 P03 고정 후보로1회이며 이전 실행의 A/B 합격을 합치지 않는다.

R121-P03 cache 경계: canonical 중복 제거 뒤에도 실제 3150-sample legacy 원본과 유효 1MiB 미만 segment 설명으로 8MiB 초과 proof의 uncached/응답 hold/FD 회수를 검증한다. 기존 실패 입력은 archive에 유지한다.

### R122-S01 — HTTP 수신·검증·출력과 기존 종료 경계

- 기존 degraded HTTP의 Request/Drain/HttpObservation 경로를 그대로 사용하며 header/EOF수신/본문검증/binding누적/출력 시각만 scalar로 추가한다. 기존 소멸자 endNs와 원래12/보조200 모집단·5초 기준은 유지한다. binding은 JSON callback 내부이므로 검증 시간에 포함되고 중복 합산하지 않는다. 추가 JSON 직렬화/진단 출력은 기존 endNs 포착 뒤다.
- 내부 측정 smoke: 빠른 수신 뒤 검증/출력 지연, 헤더 뒤 본문 지연, EOF의 예산 내/이미 만료 경계, 불완전 본문·비200·recv 오류·헤더 전EOF. 실제 도달 시각만 기록하며 불완전/오류를 정상 응답으로 승격하지 않는다. macOS/비특권 Linux에서 같은 관측 코드를 실행한다. UI/장시간 성능 근거가 아니다.
- 동일1064원본·query·model·source-parallel의 계측 후보1회로 지배 비용을 분리한 뒤, 입증된 수정이 있는 후보만 각1회 대조한다. 원래12실제200 p95≤2000/max≤5000·보조200기존end≤5000/완전응답·새게시/공개항목·Recorder·Stop/Finish·수집/소유를 같은 실행에서 판단한다. 과거 수신 시각을 소급 복원하지 않는다.
- R122-P01: `MaterializeSourceBinding`의 strict parse와 segment 결속을 `ParseRecordingSourceBindingForSegment`로 연결한다. 같은 파싱 직후 binding/file-evidence 유효성 반복만 제거하고 공개 개별 parser/validator·segment/원문·최종 현재성 검사는 유지한다. 실제 보존680행 corpus의 기존 호출 조합/새 API canonical 결과·오류·실패 output 불변, 채널/파일hash/범위/잘못된segment/중복키/ordinal/필드/trailing/legacy 반례, 3회 고정 교차 순서 비용을 검사한다. 기존 source/generation/visual/request-cache 회귀의 권한·변조·삭제·중간후보·예산·Stop·소유 경계는 변경 영향 범위에서 재실행한다.

### R123-S01 — 비활성화 내구 확정의 유한 스택과 종료 수명

- 기존 `/ops/api/sources/{9101,9201}` PUT 비활성화 순서에서 Recorder worker join → 마지막 writer 내구 확정 → source lease 반환을 유지한다. 122 원본 UUID/stack guard/삽입 재귀 근거와 새 재현을 구분한다.
- `recording_history_stack_smoke.cpp`: 실제 authenticated index의 공개 Put/Get/Visit, 순서/역순/교차 삽입·overwrite·clone·buffered build·손상/쓰기 실패·Close를 독립 map 기대값과 대조한다. 제한된 pthread 스택에서 삽입 완료와 소유 반환을 확인하며 스택 크기 변경은 제품에 적용하지 않는다. 충돌 재현은 별도 실제 HTTP 경로로 판정한다. 기존 깊이/예약/오류/파일 형식을 유지한다.
- 짧은 실제 제품 종료: 누적 원본의 별도 사본, 실제 두 source/Recorder/HTTP, 9101→9201 비활성화와 다른 채널 진행, 정상 Stop/Finish·닫힌 journal·최종 owner, 별도 프로세스 재Open/readback. 기존 source/worker 종료 회귀와 macOS/Linux index 회귀를 연결한다. 새900/45/120·UI·전체 acceptance는 비대상이다.

### V450-MEM126 누적 구조화 검색 용량·소유 직접 검사

실행 전 정의: R125 원본 hash를 보존한 별도 재Open 사본에서 기존 capture/model byte 거부의
동일 피연산자를 확인한다. 새 표현은 기존 64MiB/100000문서와 공유640MiB 안에서 mapping을
삭제하지 않고 정상 검색·총개수·순서·cursor·snapshot·현재 재생/증거를 유지해야 한다.
최초거부/종료규모, known/unplaced·필터·동점, 이전 reader 동시 보유, 변경/삭제/권한/손상,
예산 거부/실패 출력 불변·마지막 소유 반환을 관련 native/실제 HTTP 검사로 대조한다.
짧은 비교는 고정 후보별 기준1회와 변경 후1회로 시작하며 코드 변경 없는 성공 선별 반복은 하지 않는다.
직접 검증은 장시간·UI PASS가 아니며 이번 작업에는900/45분/120분 실행을 포함하지 않는다.

### V450-MEM127 누적 병행 검색·Recorder·닫힌 원장

실행 전 정의: R125/126 hash 결속 원본의 새 소유 사본에서 서비스 잠금 대기와 Capture/Refresh/
WithPlayback/snapshot·현재성 비용을 고정 크기 계측으로 분리한다. 단독/구조화 pair는 인과 대조이며
최종 동일 source-parallel의 원래12 HTTP200·p95≤2000ms/max≤5000ms·보조limit200·실제 새 게시·
정상 source 기대 수용·Stop/Finish·닫힌 전체 원장 관측을 대신하지 않는다. 기존3초 관측 예산과
64MiB/100000문서·640MiB 공유 소유를 유지한다. 고정 후보별 원인 대조1회/수정 후1회로 시작하고
모든 실패를 보존한다. 구간 분할/우선재생/known-unplaced/cursor/권한/변조/이전snapshot·자원 거부/
동시 준비·마지막 소유 해제를 관련 native/macOS/Linux 검사로 확인한다. 새900/45/120분·UI는 제외다.

R127 읽기 경계 반례: 무후보·ns 녹화 전용 source의 실제 불변 모델 공유와 원래 재구성 결과의
ID/시간/유효 재생 target을 대조한다. 비ns 변환·관측 혼합·event 후보는 기존 경로를 유지하며,
호출자 문서/byte 거부·삭제 후 stale 거부·실패 output 불변을 확인한다. 서비스 state 잠금과
단일 준비 잠금을 분리하되 동시 준비 상한을 늘리지 않고 cursor/seek의 state 획득을 대조한다.

### V450-MEM128 — 초기 색인 실패 재개와 래퍼 결속

내부 직접 진단: 보존2654B MP4/hash/target0을 고정하고 Automatic1회→SoftwareOnly1회, 정상 이웃 Automatic1회 순으로 실행한다. 각 호출5초·총제어120초·로그4MiB이며 성공까지 반복하지 않는다. 기존정책/전역rank/원문은 불변이다. 최초 bus의 source/domain/code와 격리된 제한 메시지를 분리한다. Automatic 미재현은 과거 원인 해결이 아니며 정책차이는 채택 승인과 구분한다.
래퍼는 제품 시작 전 실제 후처리 import/인자파싱, 보존127 FAIL의 후처리 거부와 제품/실행/후처리/정리 오류 분리를 확인한다. 임의PASS stub은 금지한다.
127 Linux source/generation/cursor/playback/application/scope 및 decoder 영향 회귀를 수행한다. 원본손상/부재/cancel/Stop·현재권한·과거게시본 불변은 기존 해당 focused검사의 범위로 대조한다.
같은Automatic 원본의 초기 게시 적격근거와 독립검토 이후에만 기존 source-parallel1회, ready500초/전체630초·원래12실제200 p95≤2000ms/max≤5000ms·aux2005초·게시/Recorder/Finish/닫힌원장을 기존대로 판단한다. 새900/45/120과UI는 제외한다.

### V450-MEM129 — 동일 프로세스의 초기 게시 및 병행 재개

기존 source-parallel 외부1회에서 초기 ready500초를 첫 결과로 판정하고 통과한 같은 프로세스의 원래12응답·aux200·새 게시·Recorder·Finish를 이어간다. 전체630초·기존입력/cache배치·Automatic·한도·gate는 불변이다. 초기 게시나 과거 bus 원인 해결을 실행 전 별도 PASS로 요구하지 않는다. opt-in 최초 bus의 정제 domain/canonical description(원문/debug 미수집·길이 제한)과 실패 후보/시간축만 연결하며 선택/반환/fallback은 불변이다. 합성 bus 단위검사에서 raw 경로/URI 미출력·첫 오류 보존·JSON/cleanup 형식을 확인한다. 실제 worker 실패/이전 게시본 보존은 관련 기존 worker focused 검사로 확인하며 Linux128 불변 범위는 재사용한다. 최초 실패와 내부시도·후처리·정리 오류를 분리하고 외부 재시도·900/45/120분은 금지한다.

### V450-MEM130 — 저장 영상 색인 정책 후보와 private 최초 오류

비공개 opt-in FD에서 최초 실제 GError/message/debug를 고정 길이로 보존한다. callback I/O 없이 NULL 뒤 출력하며 일반 로그에는 원문을 남기지 않는다. 합성 오류의 JSON escape/truncation/첫 오류/cleanup 분리와 전체 수집 한도를 확인한다. 동일 보존 원본·target·순서의 Automatic/SoftwareOnly 다중 파일 직접 대조는 실제 factory·RGB 형상/시각·FD/원본 불변을 기록한다. 정책 후보는 macOS 저장 MP4 색인에 한정하며 Linux/실시간/증거 정책은 불변이다. 정책별 파생 cache 분리·같은 정책 재사용·이전 게시본/reader·실패 미게시·현재성/cancel/Stop을 관련 focused 검사로 확인한다. 적격 후보만 기존 source-parallel 외부1회(ready500/전체630)로 초기 게시와 같은 프로세스 후속12응답/aux200/Recorder/게시/Finish를 각각 판정한다. 실패 뒤 재실행·900/45/120분은 하지 않는다.

### V450-MEM131 — 누적 병행 callback/admission 정체와 정상 수용

기존 opt-in bounded 계측에서 주기 retention 준비/잠금/적용, writer 단계의 최대 구간, Recorder 최초 깊이64/손실 및 최대 callback 구간을 같은 단조 시계로 대조한다. 고정 공간·기존 수집 한도에서 콜백 payload/I/O를 추가하지 않는다. R130 종료 원본은125원본+53delta+snapshot16삭제로 재구축하고 같은 software cache의 정상 Load/current validation만 warm 진단에 사용한다. 정상 source-parallel 입력/4client/주기를 유지한 수정 전후 각1회 대조는 cold 최종 PASS가 아니다. 원인에 맞춘 준비/최종 판단 변경 시 정책 제거/quota증감/hold/예약완료·실제free·원문변조/실패/Stop/재Open/마지막소유 회귀를 확인한다. 직접 정상수용·HTTP와 독립 검토 충족 때만 기존cold source-parallel 최종1회 ready500/전체630·12HTTP p95≤2000ms/max≤5000ms·aux2005초·새게시·Recorder·Finish/닫힌원장을 판정한다. 새900/45/120분은 제외한다.

R131 변경 영향 추가: 기존16MiB parsed-segment LRU의 중복 raw 문자열을 현재 인증 raw의 SHA-256/길이로 대체한다. 매 호출의 전체 현재 raw 인증·strict cold fallback·손상 오류·동일ID 변경·LRU/예외/Finish/이전 reader 소유 검사를 유지한다. 회계는 실제 제거된 raw 소유만 줄이며 typed row/ID/LRU node 및 마지막 reader 예약은 유지한다. 원래 before/after의 cache writer mode0644 준비 실패를 보존하고, 다음 소유 사본에서만0600으로 복원한다. 동일 누적 정상 부하 추가 개발 대조는 이 실제 표현 변경 후1회이며, 원문 hash/부하/한도는 같다.

R131 동일 HTTP의 기존3회 source-changed 시도 안에서만 recordings-only rebuild의 검증된 segment-v2 문서span을 재사용한다. 전체 current raw/namespace 인증·현재 lifecycle·새/변경 row strict parse·최종 현재성을 유지하며 이전/새 배치 및 span 소유를 기존64MiB/640MiB에 계상한다. 관련 새 확정/삭제·원문 변경·다른 범위/관측·capacity 실패·부분 이동 뒤 실패·이전 snapshot 불변을 focused 검사로 대조한다. warm 진단의 cache-origin null generation에 대해서도 새 문서 membership이 확인된 게시를 기존30초 안에 기다리며 generation만으로 통과시키지 않는다. 수정 후 정상 병행 개발 대조1회로 응답/수용/실제 게시를 각각 판정한다.
R131 재사용 경로의 직접 증거는 legacy fixture PASS와 구분한다. 기존 managed writer 입력을 실제 RecordingRuntimeStorage generation/cold 저장소에 확정·checkpoint하고 span 생성/재사용 카운터>0, 독립 full capture의 전체 recording 필드, vector 여유를 포함한 정확한 byte 경계 fallback, 별도 lifecycle 변경, 비어있지 않은 다른 범위, 증가 후 capacity 실패의 단회 소비를 `recording_search_retry_smoke.cpp`로 검증한다. 이 제어된 작은 정확성 검사는 누적 병행 성능을 대신하지 않는다.

R132 변경 영향 사전 정의: MEDIA-012 내부 구조화 source capture의 cold raw 전체 인증 cut을 기존640MiB 소유 안에서 보유하고 strict parse/mapping 문서화만 Catalog 밖에서 수행한다. cut은 실제 raw capacity/ID/vector를 계상하며64MiB 이내에서만 사용하고 불가하면 기존 locked traversal로 돌아간다. source instance/revision·현재 lifecycle·최종 Validate 의미를 유지한다. postBuild currentness 실패는 아직 미게시/독점 소유인 source model 문서만 요청 내 재사용한다. 동일/변경 raw·lifecycle·삭제·관련/무관 채널·reOpen·손상·capacity/예외·Stop·이전 snapshot 및 cursor 의미를 focused 검사로 대조하고, 기존 실제 generation retry/페이지/seek/증거 및 macOS/Linux 영향 회귀를 수행한다. 정상 warm 누적 source-parallel은 R131과 같은 원본/cache/input/query/부하로 실제 제품 변경당 사전 고정1회, 원래12 HTTP200 p95≤2000ms/max≤5000ms와 별도 aux200 완전200/5초·새 게시/공개fresh·정상 Recorder 기대집합/drop0·정상Stop/Finish/닫힌journal/소유회수를 같은 실행에서 판정한다. warm전체 및 독립검토 PASS일 때만 기존 cold1회,900초/45분/120분 미실행. 내부 기능으로 UI영역은 해당없음; focused/단기병행/장시간/UI 영역을 대체하지 않는다.

R132 추가 직접 대조 사전 정의: 소유 raw cut의 allocation-free JSON shape는 문서 vector 예약 힌트로만 사용하며 strict parse/현재 raw 인증/정확한 문서 개수 검사는 그대로 수행한다. 힌트 여유 때문에 용량 검사가 실패하면 전체 임시 소유 해제 후 기존 streaming 경로를 단회 실행한다. 동일 용량 경계와 실제 lifecycle race를 확인한 뒤 동일 warm 개발 비교1회에서 재할당/이동 수와 원래12·aux200·수용을 함께 대조한다.

R132 후속 준비 경계: source의 optional span 공간 검사와 실제 append가 같은 문서를 두 번 검증하던 중복을 단일 검증/계상으로 합친다. 문서·vector relocation/capacity·span 포기·최초 오류 의미를 유지한다. retry 예약 힌트는 기존 인증 배치 개수만 사용하고 모든 current raw/lifecycle 검증은 그대로 한다. 현재 focused 경계 검사 후 같은 warm1회로 전체 조건을 판정한다.

R132 공통 원본 수집 경계 추가: warm r132single에서 aux 원본 준비의 Catalog 대기와 실제 CaptureVisualSourceKeys 전체 인증 점유가 약1.105초 겹친 근거에 따라, visual full-status 수집에도 기존 소유 scratch 준비/current raw 전체 인증/변경 ID rebase를 사용한다. retention 정책·admission은 불변이다. finalized missing-path key·V1 unsupported count·동시 새 원본/lifecycle/hold·원문 변조·권위 상실·실패 미게시/소유 해제를 기존 request-proof에 추가한 뒤 같은 warm 개발 비교1회로 모든 직접 조건을 판정한다.

R133 검사 의미 사전 정의(MEDIA-012, 내부 focused/단기 HTTP; 장시간/UI 대체 아님): 제품 ranking/query/limit/입력과132 제품 소스는 불변이다. 기존 broad aux200은 실제200/정확히200항목/5초(기존 output 경계)/score내림차순·ID오름차순/query·playback·currentness를 유지하며 fresh>=1을 보장하지 않는다. 새 immutable membership의 모든 fresh current binding을 확인하고, 대표 frame·known UTC fresh를(channel,UTC,ID)순 정렬해 같은 channel의1ms반개구간 문서수가1..200인 첫 문서를 선택한다. 선택 불가면 명시FAIL이며 탐색 HTTP/retry/query변경은 없다. 별도 targeted HTTP(text=ball,threshold=-1,limit200,선택channel/1msbucket)의 정확한ID/channel/time·playback/seek·동일publication identity/generation·현재binding을 확인한다. targeted를 원래12/aux200 성능 모집단에 합치지 않는다. focused는 fresh상위/낮은score/IDtie밖/fresh48 broad0/known·unknownUTC/복수bucket/200·201경계/모든fresh binding삭제·변조/targetcurrent-source거부/generation변경/선택불가를 포함한다. 독립 검사 검토 후 동일 warm1회; 전체warm 및 독립 결과PASS일 때만 기존cold1회. 실패·정상Finish·closedjournal·최종owner를 각각 보존하며132FAIL은 소급수정하지 않는다.

R134 검사 의미 사전 정의(MEDIA-012, 내부 focused/단기 실제HTTP; 제품 변경 없음): public-access 필수 oracle은 현재 immutable fresh 전체 exact source/sample binding 확인 후 representative-frame의 비어있지 않은(channel,id) 오름차순 첫 문서를 선택하고 기존 GET visual-search/seek?channelId&hitId로 조회한다. UTC·score·broad 응답은 선택에 사용하지 않는다. actual200/완전수신/hitId·요청channel·media URL·playable/seek·native evidence의1ns seek/duration과 요청 전후 동일 immutable publication을 검증한다. 권한403/삭제·hit부재410/503·현재binding모순·publication교체는 FAIL이다. knownUTC bucket은 기존 결정적 선택/200한도를 유지하는 추가 coverage이며 대표knownUTC가0이면N/A다. 원래12·broad200/5초/정렬·Recorder·membership·정상Finish·closedjournal은 그대로다. focused는 unknown단일/복수/known혼합·rank무관선택·fresh0/비선택binding모순/ID·channel불일치/제거·403/410/503/세대교체/정확sample·seek·재생불가를 포함한다. 독립test-review 후 동일warm 최대1회, 전체warm와새closedjournal·독립결과PASS 후에만 cold최대1회. 133FAIL과메모리P0·장시간잔여는유지한다.

R135 MEDIA-012 내부 collector 계약: 제품 불변. 최초 root-unsafe-file의 이름 없는 type/nlink/category/top/counterpart/scan 피연산자 보존, recording 기본 거부 예상 RED와 recordings 정상 전이, 명시 managed top 교정 후 두 경로·SQLite·generation·media 전체 재측정 및 cap/ownership/unsafe negatives를 focused 검증한다. 실제 writer 30 H264 AU의 정상 linkat 게시 한 구간을 test-only latch로 보류해 수정 전/후 각1회 직접 관측하며 마지막 nlink1만 집계한다. 같은 warm 최대1회, 전체 warm+독립 결과 검토 뒤 cold 최대1회. 134 operand 소급 복원·장시간 PASS는 주장하지 않는다.

R137 MEDIA-012 메모리 귀속 진단 사전 정의: 제품 동작·snapshot8/5분·모든 예산/부하 불변. `--memory-attribution-diagnostic`은 continuous-r114 동일 입력·검색·증거/A 주기의600초/총780초,5초 표본이며 기능900/장시간 PASS 대체가 아니다. SearchResidency 실제 ticket의 model/sourceBatch/retryBatch/sourceCut/preparation/matches/page/response/preparedNative/retainedRaw/catalogRow/scratch와 Unattributed를 copy/move/split/destruction 기준으로 중복 없이 집계한다. snapshot bytes_는 제한용 중복 포함값으로 별도이며 TTL 만료·count/byte 퇴거·파괴를 구분한다. fixed128 model/16pool/32 recent event와 누적 계수, 숫자 identity만 사용하고 payload/주소/권한/질의는 기록하지 않는다. current/snapshot 역할과 전체 model ticket은 서로 합산하지 않는다. visual logical 및 RequestMedia/PreparedSource의 envelope 추정값은 SearchResidency 합계와 별도다. source-cut/read/page 소유 이동은 새 lifetime을 만들지 않는다. product owner/RSS/footprint와 외부 FD/anonymous/workspace는 각각 실제 시각·skew로 연결하며 atomic heap이 아니다. 마지막 release 뒤 잔여·미분류는 숨기지 않는다. focused는0/1/8 snapshot·동일/상이 model·expiry/eviction/page-hold·unpublished/current 교체·visual retired/Stop·ticket copy/move/split/예외/거부·중복 및 음수차이 거부·privacy를 검증한다. macOS와 공통 header의 비특권Linux 영향검사 및 실행 전/후 독립 읽기 검토 필수. 새 p95 gate 없음, 요청/증거/A/확정/disable/Finish는 안전 조건으로 유지. Recorder 기존 카운터와 durable sample을 별도 보고하며 drop0을 새 출시 gate로 추가하지 않는다. R136 기능900 PASS 유지, R137은 PASS_ATTRIBUTED_BOUNDED / FAIL_CONFIRMED_OWNER_GROWTH / HOLD_ATTRIBUTION_INSUFFICIENT 중 하나로 판단하고45/120/출시는 자동 실행하지 않는다.

R138 MEDIA-012 진단 사전 정의: R137의13 category·admission 수식·Reservation layout·수명·640MiB는 불변. 고정15 callsite의 Acquire/Release/copy/split 집계와 최초 최대 witness를 기존 opt-in mutex 아래 숫자로만 기록한다. source site와 category는 직교하며 Unspecified/Unattributed를 유지한다. acquire 최대/최대 단일 ticket/동시합계/5초 표본은 별개이고 zeroNs는 site 전체 마지막 ticket 해제일 뿐 개별 ticket 추적이 아니다. malloc_zone_statistics(NULL)는 제품 lock 밖 observer에서만 호출하고 all malloc zones의 in-use/allocated/touched HWM/blocks를 기록한다. 비malloc/전체 heap 원인 귀속은 미확정. focused1회/플랫폼에서 copy/move/split/reclass/거부/예외/취소/disabled/출력cap/privacy와 실제 History raw/visitor 작업의 held/release/부분읽기 오류/owner 파괴를 확인한다. 입력은 고정 source-binding JSON1024개 scalar 필드1row, 정상 owned read→plain visit→consumer 취소→예외→부분읽기 실패 순서; malloc는1MiB 실제 할당/접촉 전·중·해제 뒤 각1표본(성능 gate 아님). 관련 R137 focused도 각1회. 수정 근거 없는 반복·600/900/45/120은 미실행. 기존기능PASS/R137 HOLD 유지. 독립 읽기 검토와 producer→readback→coverage, 결과는 R138 한 곳에 보존.
R138 추가 원인 가설/사전 직접 계획: evidence Extract의 기존 image_budget=132808915B(max geometry/zlib reserve)는 실제160x90 RGB43200B와 다르다. R137 peak와 동일 ticket이라고 단정하지 않고 기존 writer fixture30AU/160x90에서 actual Extract 정상1회·cancel1회·예산거부1회, 결과 보유/해제/Finish를 확인한다. 기존13category를 그대로 두고 callsite별 Unattributed live와 Unattributed 자체 최초최대 동시벡터를 별도로 보존한다. 고정 workload phase는 Site(0unknown,1–2Journal,3–4History,5–7Retention/Catalog,8–11Generation,12–14Evidence)로 결속하며 요청ID는 추적하지 않는다.

R139 MEDIA-012 사전 정의: 제품 변경 없이 state-diagnostic2700초/총2880초에 R138 opt-in owner/site/allocator 수집만 연결한다. 기존 검색 p95/최대·삭제필수·부하·640MiB·448MiB·4MiB 제품로그·16KiB owner record·1600표본 상한은 그대로다. state holder/subcost 설정은 불변. resource seq/phase와 owner를1:1 대응하고 중간누락·필수 witness/allocator 부재·15초 stale·malformed·overflow·종료 boundary 누락·마지막 owner 잔여는 실행FAIL로 전파한다. focused는 합성580개(전체2880초/5초+4boundary)의 수집·chunk분할·missing/late failure·실제 기존 log 크기와 예상량·모드 gate 불변을 검사한다. R138 실제 ExtractMedia/History/allocator 및 R137 model/snapshot 수명 회귀는 불변 소스 범위에서 재사용한다. caller 두8MiB와image의149586131B 합계는 소스 계산이며 과거 동시 측정으로 주장하지 않는다. 추가 Evidence Create는 준비 안전성에 필요하지 않아 생략한다. 기능/메모리 장시간 실행은 이번에 하지 않으며 독립 읽기검토 후45진입READY 또는HOLD만 판정한다.

R140 MEDIA-012 로그 예산 사전 정의: 제품 실행0·45/600/900/120 실행0. 제품/기존 gate/한도 불변으로 `recording_log_budget_preflight.py`, `recording_log_budget_preflight.test.mjs`, `recording_log_budget_native_smoke.cpp`가 stdout+stderr4MiB와 memory emitter16KiB를 별도로 분석한다. uint64/registry128·pool16 형식 envelope는 실제 동시 소유나 정상45분 발생 가능성의 증명이 아니다. 합성 fixture는 한도-1/동일/+1, resource-owner pair·필수Finish·JSON·tail·짧은 쓰기·overflow stop을 확인하고 emitter의 부분 출력 없는 거부를 검증한다. 삭제/세대/checkpoint는 실제 출력 callsite와 원장 저장을 구분하며 없는 로그를 합성해 제품 coverage로 삼키지 않는다. collector가 허용하는 newline 경계나 completion loss의 미검출이 확인되면 관측된 GAP으로 남기고 gate를 바꾸지 않는다. count/bytes/동시 수명 미확정이면 HOLD_45_LOG_BUDGET_PROOF_GAP, source-feasible 초과가 증명될 때만 BLOCKED, 모든 정상 상한/필수 수집/독립 검토가 충족될 때만 READY. 결과는 R140 artifact에 보존하며 R139 HOLD·메모리P0·출시 보류를 유지한다.

R141 MEDIA-012 수집 계약 사전 정의: 실제 제품/600/900/45/120 실행0. `recording_log_budget_preflight.test.mjs`는 memory wire(개행 포함)16382/16383 허용·16384/16385/16386 거부, chunk/UTF-8/tail·resource-owner pairing·4MiB/short-write를 검증한다. `recording_completion_collection.test.mjs`와 `recording_completion_receipt_smoke.cpp`는 completion/evidence 정확 schema·event14/lost·stdout/stderr·공통 row/byte receipt·누락/불일치/short-write/무표식 exception/late emission/abnormal completion을 검증한다. opt-in receipt는 composition root 반환 뒤 최대1회·256B 미만이며 기존 shared2MiB/process4MiB에 포함한다. 결과는 제품 API 성공과 독립된 collection 상태다. macOS/비특권 Linux 공통 진단 회귀를 수행하고 제품 기능 실행과 구분한다. 정상45분 source bound 미확정은 HOLD이며 형식 최대나 관측 평균을 실현가능 overflow/READY 근거로 쓰지 않는다. R140 역사적 HOLD와 원본 결과는 유지한다.

R142 MEDIA-012 사전 정의: 제품 서버/600/900/45/120 실행 없이 state-diagnostic만 memory schemaVersion2 opt-in. 최초 full32ring 이후 [start,end) 순번을 붙인 새 event만 전송하며 수집기는 현재32ring과 owner 표본만 유지한다. v1과 같은 frozen owner의 완전 roundtrip,0/1/32 delta·wrap·>32/gap/dup/reorder/malformed/truncated 거부·model/pool/삭제/Finish/owner0·큰 witness·shortwrite·16383B/4MiB 경계를 확인한다. 모든 다른 owner 필드·resource pairing·completion receipt·1600표본 및 기존 cap 불변. R137 보존 로그의 passive replay는 새 제품 실행이 아니며 R138 witness는 합성 자료와 구분한다. macOS/Linux 집중 검사와 독립 읽기 검토 뒤 producer→readback→coverage. 실제 byte 절감과580표본 대표 시나리오는 정상45분 전체출력 상한의 증명이 아니며 외부runtime 미확정·MemoryP0/출시 HOLD를 유지한다.

R144 MEDIA-012 build-preflight 사전 정의: 제품/장시간 실행 없이 `recording_build_freshness.py`와 `test_recording_build_freshness.py`가 CMake Unix Makefiles의 target DependInfo/depfile/object/flags/build/link/configuration을 읽기 전용 대조한다. runtime dependency→object→archive, application dependency→object→executable, archive/필수 library→executable의 시각 역전을 각각 거부한다. 누락·malformed/미지원 Make escape/설정 불일치/양쪽 공유 헤더의 한쪽 stale은 UNVERIFIED로 실패한다. application-only header가 runtime archive보다 새로워도 해당 application object와 executable에 반영됐으면 PASS다. observer 전용 소스는 실제 제품 depfile과 분리하고 wrapper가 현재 소스로 guard 이후 새 컴파일함을 검증한다. 실제 R143 source/binary SHA 고정 preflight와 macOS/Linux 합성 focused 결과를 구분한다. 구성/바이너리 변경·재빌드·launcher 실행·45/600/900/120은 없음. 독립 읽기 검토와 test/inventory 영향의 producer→readback→coverage만 수행하며 과거 R143 차단·MemoryP0/장시간/출시 HOLD는 유지한다.

R144-FRESH-EDGE: 각 freshness 의존 edge에서 파일 타입과 mtime을 실제로 다시 읽는다. 정상 regular/symlink 대상은 시각 순서가 맞으면 통과하고, 입력 또는 출력 시각 변경·symlink 대상 교체 후 stale·디렉터리/FIFO/누락/순환 링크는 거부한다. 단일 metadata 관측으로 타입/mtime을 결합하되 파일 내용 SHA·graph·dirty·HEAD·기존 결속 검사는 유지한다. 집중 Python 검증 대상이며 제품 UI/장시간은 비대상이다.


R146 MEDIA-012 completion 계약 사전 정의: 제품/장시간 실행 없이 `recording_completion_contract.test.mjs`는 R145 archive에서 byte-exact 추출한217B Media 행·terminal receipt를 두 JS 소비자로 재분석한다. 고정 preparation 레이블 두 SHA와 null-identity timeline의 n/x/y 의미를 분리하며, request는 작업 identity와 독립인 uint32 문맥이다. 구조화 PlaybackCandidates→QuerySearchEventTimeline은 request scope가 없어0 가능, 공개 Timeline은 request scope를 생성한다. event10~13의 thread/job/reference/payload·시간·정수 오류,1~9/14/15 의미, malformed/UTF-8/partial/cap/receipt 회귀를 검증한다. R145 전체 실패·missing-probe는 유지하고 macOS/Linux focused·독립 검토·필요 producer→readback→coverage만 수행한다. UI/600/900/45/120·Evidence/A 제품 부하는 비대상이며 Memory P0·출시 HOLD다.

R152 MEDIA-012 단회 fixture 사전 정의: `recording_accumulated_seed.cpp`는 빈 canonical `root/recording`에 기존 ConfirmedSeed의 channel1/finalized1/track-77/synthetic-target·실제 패키지를 만든다(10초/1MiB). 이어 `recording_accumulated_http_smoke.cpp`는 같은 runtime/catalog/read service에 일반9101/9201 각4generation×120sample을 typed writer로 확정(각8파일/480sample), manifest/hash/ordinal 및 A 보존을 확인한다. 실제 Visual index가 모든 일반 원본을 포함한 뒤 token 인증/권한 거부, 서버에 수락된4연결의 structured2+visual2 동시 요청→두 종류 evidence/HTTP asset hash readback→A 현재 snapshot/track77 evidence·draft/confirm→기존1200sample source/retention 완료→명시 Stop/Finish/논리owner0을 판정한다. 기존5초 HTTP/일반검색2초·runtime admission·live448/준비8GiB·RSS4GiB·로그4MiB를 유지하며 seed 포함 전체180초/통합1회다. `recording_accumulated_http_run.test.py`는 missing/duplicate/순서/manifest/timeout/실패 cleanup을 정상 완료로 승격하지 않는 결정적 반례를 검사한다. 실제 입력/HTTP와 focused를 구분하며 R149 재현·비용 귀속·MemoryP0·장시간·UI PASS를 주장하지 않는다.

R153 MEDIA-012 사전 정의: `recording_accumulated_http_smoke.cpp`·`recording_accumulated_http_run.py`·`recording_accumulated_http_run.test.py`·`recording_accumulated_media_smoke.cpp`는 R152 입력1/8/8파일·990sample·기존5초 HTTP/2초 검색/180초 단회/4MiB를 유지한다. manifest는 V2 row/binding과 RecordingReadService::ResolveMedia의 hold/contained FD/물리 검사·현재성을 사용하고 FD fstat·EINTR/short/EOF·SHA를 검증한다. focused는 V1/V2 구분, channel/삭제/누락/변조/short/symlink/탈출·FD/hold 반환,17개 manifest와 identity/ordinal, 최초 오류 선행·cleanup 오류 분리·terminal 누락/중복 거부를 검증한다. 실제 통합 전 채널별 대표 원본의 기존 decoder target0을 확인하며 파일 검증과 decode를 구분한다. 제품/runtime 불변, 비용 귀속/장시간/출시 검증 제외.

R154는 MEDIA-012의 시험용 비용 귀속 경계다. `recording_http_cost_overlay.py`와 `recording_http_cost_probe.h`는 제품 source/binary 불변의 임시 TU를 생성하고, `recording_http_cost_run.py`가 explicit object/link map/원본 SHA를 확인한다. `recording_http_cost_run.test.py`의 결정적 correlation·순서·count·overflow·128요청/40phase·loss·timeout 거부와 기존 R153 회귀를 선행하며, 같은 17media/990sample·4병렬→Evidence→A·180초/5초/2초/4MiB 단회 실행만 허용한다. catalog 내부 출력 없이 고정 TLS 누산, 원래 비교 순서 유지, 실제 미계측 시간 UNKNOWN. 이 내부 검사는 실제 UI/장시간/성능 개선 증거가 아니다.

R155 MEDIA-012 사전 정의: `recording_http_cost_parser_smoke.cpp`와 `recording_http_cost_run.test.py`는 실제 socketpair/ReadHttpRequest/HeaderValue의 대소문자·누락·숫자범위·동일/변형 중복 헤더 및 요청 ID 재사용을 시험한다. parser overlay는 map 덮어쓰기 전 고정 개수만 관측하고 제품 parser를 변경하지 않는다. 수집기의 선택적 streaming callback은 최초 loss/ID0/중복/형식·cap·partial 오류를 sticky 기록하고 소유 group 종료를 시작한다. 실제 단기 child로 split chunk·정상 비순차/Search-before-Server·첫 실패/cleanup 분리를 검증한다. R153 기능/입력/180초(166+14)/5초/2초/4MiB 및 R154 128요청/40phase/비용 단위는 유지한다. parser RED→GREEN·강제 loss·link map·독립 사전 검토 뒤 신규 통합 최대1회, client28/server28/search3 완전 결속일 때만 요청별 비용을 분석한다. R154 FAIL은 불변이며 제품/UI/장시간/최적화 검증이 아니다.

R156 MEDIA-012 사전 정의: 기존 R155 correlation/fail-fast와 R153 입력/기능/단회180초(166+14)/HTTP5초/일반2초/4MiB를 유지한다. `recording_http_currentness_probe.h`·`recording_http_currentness_overlay.py`는 제품 파일 불변의 CurrentnessJson/ReadService 시험 TU에서 고정 TLS count·inclusive/self duration·최대128개 inspection을 기록한다. 요청10/11/60의 새 record 누락/중복/ID/overflow/loss/미완료·중첩 잔여를 거부하며, native focused는 실제 availability 코드·ResolveMedia의 FD/hold/오류/임시객체 해제와 JSON bytes 동일성을 검사한다. 기존 parser/streaming 및 V2 반례를 유지하고 source/object/link map/unique symbol/고정 제품 SHA를 검증한 뒤 독립 사전 검토 후 통합 최대1회만 실행한다. Catalog API elapsed와 mutex wait, per-media5000ms와 HTTP5000ms를 구분한다. 전체 response ownership transfer는 안전한 경계 미확인 시 UNKNOWN이다. UI/장시간/제품 최적화·R149 원인 확정은 비대상이다.

R157 MEDIA-012 사전 정의: R156 Currentness/HTTP correlation과 R155 즉시 loss 중단을 유지하며, 제품 파일·archive 불변의 Catalog/ReadService whole-TU overlay에서 API, eligibility/current validation, hold +1/-1, generation protection 사전/COMMIT 호출, SQLite BEGIN/prepare/bind-step/COMMIT/ROLLBACK, FD close/diagnostic 반환을 고정 TLS 숫자로 측정한다. 실제 mutex.lock/unlock 내부를 대체하지 않으며 LockConstruction/OwnedBody는 정확한 wait/held가 아니므로 UNKNOWN을 유지한다. native focused에서 V2/namespace/삭제/채널/변조/현재성, 실제 hold 수량·예외 해제, generation transaction과 실패 전파를 대조한다. request10/11/60 새 record의 counter·nested duration·누락/중복/loss를 거부한다. 기존 R153/R155/R156 회귀와 신규 link/symbol 독립 사전 검토 PASS 후 기존 17media/990samples·180초(166+14)·HTTP5초·일반2초·4MiB의 통합 최대1회를 허용한다. 제품 최적화·장시간·R149 timeout 원인 확정은 비대상이다.

R158 MEDIA-012 focused 사전 정의: `recording_lock_timing_smoke.cpp`는 원본 latency header/inline/ABI와 실제 std::mutex를 그대로 사용하는 단일 TU다. 별도 child별 enabled/disabled·holder·slow/normal, 실제 소유 동기화와 Row overlap에 의한 경합, try 성공/실패, Unlocked 재획득·중첩·예외 해제를 검사한다. call ordinal/TLS request/thread/mutex와 생성·해제 관측창을 원본 개별 Row에만 결속하며 aggregate/slow 미기록을 개별 측정으로 바꾸지 않는다. qualifier는 누락/중복/역순/overflow/잘못된 identity/cap/loss/cleanup 부재를 거부한다. b/a/e는 취득·보유 관측창이며 순수 OS 시간/진단 오버헤드와 다르다. 제품/runtime/header 불변, 통합/HTTP/장시간 실행0; 실제 R157 요청에 소급 적용하지 않는다.

R159 MEDIA-012 사전 정의: `recording_http_lock_probe.h`·`recording_http_lock_overlay.py`는 원본 latency header/Lock/RAII 불변의 R157 Catalog7 API 호출 지점에 고정128 sidecar/request를 추가한다. request+ordinal TLS는 Lock 소멸 후 복원하며 원본 always 옵션으로 선택 호출 k0/n1을 확보한다. 동일 latency::Now의 cb/ce/rb/re와 원본 b/a/e, thread/mutex/source/operation/generated line을 1:1 대조한다. background/nested Row는 선택 호출과 분리하며 k3/global loss·cap·누락/중복/집계/역순/overflow/clock mismatch를 거부한다. 실제 overlay native의 경합·해제·API 결속, R155 streaming/R156 Currentness/R157 Hold·SQL 회귀와 linkage·독립 검토 PASS 후 기존17media/990sample·180초(166+14)·HTTP5초·일반2초·4MiB 통합 최대1회를 수행한다. constructor/acquisition/held 및 경계 잔여는 관측창이며 순수 OS wait/진단 overhead/제품 개선/R149 원인 확정으로 확대하지 않는다. UI/장시간/제품 최적화 비대상.

R160 MEDIA-012 focused 사전 정의: `recording_trace_budget_smoke.cpp`는 원본 latency header의 단일-TU 실제 Emit/Append/Flush/FormatRow를 사용한다. record/byte counter를 경계 직전·초과로 배치한 작은 child, 실제 forced Lock/Scope·thread flush, 합성 fast/slow window, 닫힌 stderr의 실제 fwrite 오류를 구분한다. 상한 validator는 UNKNOWN·음수·overflow·process identity 중복·partial/missing terminal·loss·collector cap·selected Row 누락을 거부한다. 예상 negative는 cap/loss/불완전 관측 거부이며 컴파일·환경 오류를 RED로 바꾸지 않는다. A–Q cycle 전체 경로의 입력/반복 상한과 process별 producer·합산 collector를 분리하고, 관측 평균/fast 집계를 보장 상한으로 사용하지 않는다. 전체 seed/fixture·HTTP·제품 실행0, cap/header/RAII/ODR·부하 불변; 대체 계측은 설계만 검토한다.

R165 MEDIA-012 사전 정의: 기존 continuous-r114 mixed 부하의 시험용 생성 사본에서 15초 검색 묶음0/40/80/92/100의 Structured2와 A 슬롯0/10/20/23/25(최대15요청)를 선택한다. 원본 HTTP parser/HeaderValue·중복 거부와 SearchDiagnostic40 phase를 재사용하며 비선택 요청은 미계측, 전역 latency trace는 비활성이다. `recording_accumulated_cost.test.mjs`는 고정 선택·병렬 비순차 terminal·분할 출력·missing/duplicate/id/class/order/cap/loss/timeout을 검증한다. native parser·실제 선택 Search/Server phase 결속·원본 process-cleanup 영향 회귀와 새 whole-TU linkage 검증 뒤 누적 실행 최대1회(관측1800초/전체1900초, HTTP5000ms, 지연2000ms, 기존 로그/자원 상한)만 허용한다. 기능·성능 gate와 선택 요청 귀속 적격성을 분리하며 후기600개 이상·느린Structured2건 미확보는 미완료다. UI/45분/120분은 해당 없음/미실행이며 실제 결과는 R165 한 곳에 보존한다.

R165 연속 focused gate: 보존된 소형 V2/HTTP 검사를 `recording_accumulated_cost_smoke.cpp`로 재사용한다. Start 반환 후 socket/inet_pton/bind/listen의 안전한 오류 문자열을 보존하며, 생성 Http152 사본의 정상 요청10에만 correlation ID1을 전달한다. 미인증401·선택200·실제 Search/Server/Client ID1 및 phase/send·정상 Stop/port/Finish가 모두 필요하다. 신규 focused 최대1회, OS/sandbox 거부는 우회·재실행 없이 중단하며 실패 Finish를 정상 성공으로 승격하지 않는다. 기존 R165 최초 차단 기록은 불변이다.

R166 MEDIA-012 범위별 source 재사용: `recording_search_scope_smoke.cpp`의 실제 application A→B→A capture hook으로 rebuild true/true/false, 정규화 채널·observations 구분·최대2 LRU·퇴출된 snapshot cursor·권한 거부를 검증한다. 기존 scope/source/generation/application 회귀로 무관/관련 mutation·3회 retry·history floor·reopen·원장 오류·삭제·admission·seek·동시 cursor를 유지한다. 제품 변경은 기존 preparation 잠금 안의 source 보유만 대상이며 매요청 Refresh/현재성 검증과 공유640MiB·모델64MiB 한도는 불변이다. 실제 장시간/HTTP 성능·Memory P0 적격성은 별도 미실행이다.

R167 MEDIA-012 신규 bound V2 확정의 제한된 정렬 재사용: 전체 Capture/raw 인증·domain/lifecycle 검증·문서 생성·최종 source 재검증은 유지한다. bounded 이력에서 동일 recording-only 범위의 신규 bound finalize만 증명된 경우, 이전 immutable 문서 전체의 필드·고유 ID·완전성을 대조해 추가 문서만 정렬하고 선형 병합/재배열한다. 증명·예약 실패는 기존 전체 정렬로 복귀한다. `recording_search_source_smoke.cpp`의 독립 full-build 결과/오류·정렬 처리량·기존 reader/snapshot 예약 검사와 scope/generation/concurrent 및 cold retry 회귀를 사용한다. 정상 추가·변경 없음·행 변경/삭제·다른 채널·history floor·instance·raw 손상·lifecycle·retry·메모리 거부·이전 snapshot은 안정화 focused 범위이며 30분/120분/UI는 미실행/비대상이다. 예상 RED는 1024+2 문서에서 추가 2개 정렬 경로 미구현으로 발생하는 작업량 assertion이다.

R169 MEDIA-012 recording-only immutable projection 공유: 기존 Capture의 raw/DTO/mapping/lifecycle/권위 검증은 유지하며 상세 SourceBinding 인증은 기존 소비자 경계에 둔다. 신규 bound V2 추가 시 현재 DTO의 모든 projection 필드가 같은 이전 문서를 block으로 공유하고 Query/ID/channel/Snapshot 위치 계약과 기존 strict fallback을 유지한다. 기존 source/retry/generation/scope/concurrent/cursor/playback focused에서 raw 손상·변경·history floor·3회 retry·snapshot 수명·예약 거부/최종 해제를 검증한다. 예상 RED는 기존 writer 기반 retry fixture의 `R169 unchanged authenticated projection has identical immutable document address` assertion이며 현재 전체 materialization에서는 주소가 달라 실패한다. 공유/생성 수·전체 Refresh의 동일 입력 AB/BA 비교는 해당 fixture 내 단기 검증으로 한정하며 HTTP/장시간/UI를 수행하지 않는다.

R169 재시도 준비 경합 회귀: 기존 `recording_search_retry_smoke.cpp`의 실제 Writer/Generation Fixture로 동일 192행 cold History와 동일 채널 병렬2요청을 AB/BA 대조한다. 첫 요청의 Capture 뒤 실제 확정2회로 3회 준비, 두 번째 요청의 source 재사용을 확인한다. 요청 내 공유 projection span은 현재 raw 인증·SHA/크기·Lifecycle·instance/scope/owner/limit 검증 뒤에만 재사용하고, Build 후 재정렬된 span은 폐기한다. 현재 raw 순회 수·decode/Refresh/Build·preparation wait/hold·Catalog 잠금·Owner/Scratch/FD 반환을 비교한다. 변화·삭제·손상·범위/한도/owner 변경·부분 실패 및 기존 Retention Delta/Visual 회귀는 유지한다. 단일 준비 mutex·최대3시도·640MiB/64MiB 한도는 불변이며 이 단기 Native 결과는 HTTP Timeout·State45·Memory P0의 합격 증거가 아니다.

R169 후기 느린 요청 진단·규모 경계 사전 정의: 기존 `recording_search_retry_smoke.cpp`에서 `MEDIA_SERVER_NATIVE_PREPARATION_CYCLES=110|125|150`은 실제 Writer의 cold 330/375/450행(확정 중첩 후 339/384/459행)을 만든다. lifecycle fault는 이전 사례의 Corrupt/Pending 행을 재선택하지 않고 Finalized shared span의 실제 상태 전환을 검사한다. 기본 64회/192행과 AB/BA·동일 채널 Structured2·3회 retry·독립 인증 oracle·Owner/Scratch/FD 반환 assertion을 유지한다. Source/Concurrent/Visual/Generation 기존 회귀를 재사용하며 이 단일 채널 단기 비교는 실제 두 채널·ONNX·HTTP·Writer 지속 부하의 Timeout 재현이 아니다. SearchDiagnostic의 기존 상세 예산(최대128행×6144B) 안에서 초기16, 느림(2초 이상)80, 실패/5초 이상31개와 종료 집계1개를 분리한다. 후기 id>128·서버의 늦은200/실패·예외·병렬 예산·phase overflow·진단 비활성·overlay ID 및 필수 Ledger 불변을 검증한다. process steady clock의 서버 처리 완료 시각·status이며 클라이언트 Timeout/취소·HTTP 송신 성공으로 해석하지 않는다. 상세 누락/예산 소진은 별도 집계한다. 제품 의미·Lock 범위·3회 상한·Gate는 불변이며 성능 개선 및 State45/Memory P0 PASS와 별도다.
R169 Capture 국소 원인 분리: 기존 retry Native의 330/375/450행 선택과 실제 Writer 확정·동일 채널 병렬2·최대3회 재시도를 재사용한다. 기존 CaptureCost의 최대6개 기록을 Capture 반환 후 복사하고 요청 종료 후 출력한다. Request ID/Diagnostic ID, raw cut 읽기·Lock 밖 Decode·inclusive raw/parse 비용·행/byte·Build/Reuse와 기존 Catalog latency 기록을 대조한다. raw read와 outside 구간만 비중첩 합산하며 inclusive 비용은 다시 더하지 않는다. 기존 assertion·owner 반환·진단 비활성 경로를 유지한다. Native에서 실제 2초 Capture 또는 동일 Lock 소유 경합을 재현하지 못하면 State45 원인은 미확정으로 남기며 제품 알고리즘을 추측 변경하지 않는다. 안정화 내부 단기 영역이며 30분/120분/UI/State45 PASS를 대체하지 않는다.

R169 Mapping 밀도 국소 비교: 보존 Generation 13의 SHA 고정 segment-v2 1068행(채널9101/9201), Mapping 41308개를 기존 R101 실제 Writer seed/파일증명/FinalizeBound로 복제하고 PTS 상대 구간·provenance·uncertainty를 유지한다. 채널1의 단일행은 제외하고 실제 seed2행을 더하므로 원본 Cut 재현은 아니다. 기존 450행 retry와 밀도 fixture의 순수 Capture3회 및 동일 Store의 Writer6확정+동일채널 Structured2/Visual2 3파동을 비교한다. 기존 자원·180초·p95/max gate를 유지하며 모델은 한 번만 준비한다. CaptureCost 고정 숫자로 Catalog 최초/재획득 wait/hold, History Visit의 unlock callback 제외 및 GetOwned 각각의 wait/hold, inclusive Visit/RawCopy/pread/SHA/consumer/Decode를 분리한다. 중첩값은 합산하지 않는다. 원본 인증·currentness·3회상한·보호·자원 반환은 기존 focused 회귀로 검증하며 약2초 지연 미재현 시 fixture를 추가 확대하지 않는다. 단기 Native이며 실제 State45 PASS를 뜻하지 않는다.

R169 Capture terminal 결속: 기존 Search5632B+HTTP512B/상세16·80·31/총780800B를 유지하고 동일 Client/Diagnostic ID의 요청 종료 JSON에 captureVersion=1, captureUnit=us 및 최대6개 captures를 넣는다. 각 Capture의 attempt(0..2)/parent/complete, us 순서는 전체·Catalog 최초 wait/hold·재획득 wait/hold·History Visit wait/hold/inclusive·stream buffer copy·index pread·index SHA·cut consumer·GetOwned wait/hold·raw cut·outside·Decode parse이며 counts는 rows/cutRows/rawBytes/decodeCalls/decodeHits/shared/materialized다. 미진입·미관측 값은 null, 관측된 1µs 미만은 0, UINT32 표현 범위 초과는 null+captureValueLoss, 슬롯 초과는 captureLoss다. Currentness는 기존 요청 phase에 SourceCurrentness로 추가하며 CurrentnessJson/Preparation도 같은 기록에 유지한다. 예외 중단도 RAII로 부분 시간을 보존하며 중첩 값은 합산하지 않는다. 기존 Retry의 후기200/503·40phase/6capture/3revision 최대폭·예외·비활성·동시ID와 HTTP Timeout/후기200/UNKNOWN을 검사하고 450행·밀도 Native 증거는 동작 불변 범위에서 재사용한다. 최종 실제 HTTP에서 새 필드가 확인된 제품만 State45에 진입한다.

R169 HTTP 요청 결속 사전 정의: R171의 전송 전 헤더 및 TLS 요청 범위를 재사용하되 State는 세션 UUID+순번(최대64자 영숫자/하이픈) 진단 ID를 사용한다. 일반 Structured GET의 Client 시작/종료/Timeout, 내부 Diagnostic ID·3회 시도·phase, HTTP 준비/송신 결과를 같은 ID로 연결한다. client-performance-ms와 process-steady-ns는 독립 시계다. 병렬 완료 역전, Timeout/서버503, Timeout/후기200, 서버 미관측 UNKNOWN, invalid/oversize ID 무시, 비활성 무출력과 자원 반환을 기존 HTTP/Native 검사로 검증한다. 상세 선정16/80/31은 불변이며 각 슬롯의 Search5632B+HTTP512B와 종료512B의 총780800B를 유지한다. HTTP terminal은 선정된 Search에만 출력하므로 부재는 미진입/미완료를 뜻하지 않는다. 성공한 socket send도 Client 수신 성공을 뜻하지 않는다. 필수 R171 Ledger·검색 의미·인증·Gate는 불변이다. 기존 제품 단기 HTTP 실제 결속 후에만 State45를 실행한다.
R169 State TU Graph 결속: 명시 결과 경로/외부 기대 SHA로 인증한 기존 Build/HTTP 결과의 `binding.freshnessSHA256`가 기존 `freshness.json`을 결속한다. 실제 target-aware Guard가 CMake 대상/compile rule/depfile/link/mtime/실제 산출물 SHA를 다시 검사하고 선택 증거의 전체 graph digest·target 요약과 일치해야 한다. C++ 입력은 기존 Source manifest SHA로 계속 확인한다. 해당 필드가 없는 기존 결과는 과거 고정 그래프 동등성만 유지한다. 최신 graph 자동 수락이나 선택적 TU/edge 제외는 없다. 기존 State JS·Freshness Python fixture로 정상·schema/SHA/target/노드/edge/Source/파일누락/stale 거부를 검사하며, 보존된 최신 실측 증거 opt-in으로 실제 설치·5개 고정 파일 Freeze 및 Supervisor 동일 환경 결속을 확인한다. 제품 빌드·HTTP 실행 결과는 재사용하고 State45는 별도 실행 판정한다.




MEDIA-012 completion 독립 opt-in 사전 정의: `MEDIA_SERVER_VERIFY_RECORDING_COMPLETION_TRACE`의 정확한 `1`만 전역 latency OFF에서도 기존 Emit/Point/Now/FinishReceipt 및 Evidence 진단을 활성화한다. latency ON 호환성, 양쪽 OFF/부정 값, 실제 clock/thread/request, 정상 row·byte receipt1개, 비정상·short-write·flush·공유2MiB cap·late·duplicate/missing/partial 거부는 기존 completion trace/collection/receipt focused로 확인한다. R165 생성 환경은 latency0/completion1이며 원본 mixed/retention gate·process4MiB는 불변이다. 실제 main의 반환 뒤 receipt 연결과 영향 대상 incremental build를 확인한다. HTTP/30분/120분/UI는 이번 집중 검증 범위 밖이며 대표 출력 용량 PASS로 확대하지 않는다.

MEDIA-012 검색 성능 전용 진단 사전 정의: 생성된 R165 owned overlay의 `--search-performance-diagnostic`만 사용한다. 기존 state/120분 삭제 필수 계약은 유지하고, continuous-r114·Structured2/Visual2·Evidence/A·선택15건·HTTP5000ms·p95≤2000ms/max≤5000ms를 유지한다. 두 채널 recording progression을 검증하되 retention deletion/post-deletion stability·Memory P0·Readiness120·Release qualification은 NOT_RUN이다. 기존 Completion collector의 receipt/rows/bytes/loss/partial 및 공유4095행/2MiB·process4MiB 제한을 유지한다. `recording_accumulated_cost.test.mjs`에서 정상/삭제0/지연초과/부하누락/결속누락/수집실패/생성문자열·환경·실행차단을 결정적으로 검증한다. 출력 예산 미입증은 CAPACITY_UNPROVEN으로 제품 시작 전에 차단하며 focused PASS는 장시간/릴리즈 PASS가 아니다. 이번 범위는 runner/focused뿐이고 실제 서버·장시간 실행은 별도 승인 대상이다.

R171 MEDIA-012 사전 정의: 기존 R165 생성기의 명시적 attribution opt-in만 일반 Structured 숫자 ID(1..512, 선택1..15와 별도 header/domain)를 결속한다. 기존 선택 시점·요청·timeout·Completion/로그 cap·CAPACITY_UNPROVEN 차단은 유지한다. CaptureCost/기존 decode 및 raw-read TLS 카운터를 재사용하며 Holder/global latency를 켜지 않는다. Search당 Capture 6개(실제 호출 상한 아님), 느린 Capture≥500ms 또는 Search≥2s/실패 상세24개, 새 server 출력512KiB/client256KiB를 넘으면 sticky loss로 거부한다. Capture ordinal/parent/attempt와 inclusive 비용을 기록하고 다른 clock epoch를 차감하지 않는다. 실제 parser socketpair, native Search/Capture·관련 retry/memory focused 및 기존 JS collector로 OFF 무출력·후기 Capture·2회 retry 비용 분리·sanitized503·timeout UNKNOWN·중복/누락/부분/상한·기존선택15 결속을 검사한다. raw/DTO/currentness/권위/잠금/공유/공개 응답은 불변이며 server terminal 부재는 UNKNOWN+INCOMPLETE다. 누적 실행·Git 쓰기는 비승인이다.

MEDIA-012-LEDGER-V2 필수 원장 opt-in 사전 정의: `recording_accumulated_cost.generate(..., mandatory_ledger=True)`는 기존 R165/R171 기본 계약과 별도로 Structured2/Visual2의 일반 요청을 총 ID512 범위에서 결속한다. 제품 API·쿼리·Retry·5초 HTTP·기존 합산 Gate는 불변이다. 실제 native PID/startIdentity와 Resource sequence를 기존 표본에서 결속하고 clock origin별 시간을 분리한다. 모든 시작 요청의 성공/HTTP 오류/timeout/취소/감독 미완료를 보존하며 누락 값은 null+미관측 사유로 표시한다. Visual 내부 Search/Retry/Mutex는 미계측이며 HTTP handler 시간을 대신 쓰지 않는다. 최초 필수 오류 후 신규 시작은 금지하되 기존 in-flight terminal과 cleanup을 보존한다. 일반 요청의 Structured/Visual/Combined 시작·완료·성공·오류·timeout·취소·누락·유효 표본 및 nearest-rank p50/p90/p95/max를 독립 보고하고 부분 집단은 공식 PASS가 아니다.

MEDIA-012-LEDGER-V2 상세/용량 계약: 기존 오류(status>=400)/Search>=2s/Capture>=500ms 선택 조건, 상세24개, 총 server512KiB/client256KiB를 유지한다. opt-in에서 server512KiB 중 필수384KiB/선택128KiB로 분리해 상세가 필수 공간을 선점하지 않게 한다. 기존 loss marker용192B 여유는 필수 영역에서 계속 예약한다. 상세 대상·기록·24개 cap 생략·상세 byte 예산 생략·기타 오류와 최초 생략 경계를 bounded 계수로 기록한다. 필수 출력 overflow·중복·PID/Identity/Revision/상태 결속 오류·상세 손상/누락은 계속 FAIL이다. 기존 R171 loss175 및 과거 R172 실패는 그대로 유지한다. 30분 명목120묶음480건과 루프 경계의 보수적121묶음484건은 ID cap 내이지만 background/Completion/runtime 출력 적격성을 뜻하지 않는다. `assertSearchPerformanceCapacity()`는 변경하지 않는다.

MEDIA-012-LEDGER-V2 focused 정의: 기존 `recording_accumulated_cost.test.mjs` Mock 경로에서 상세23/24/25, 160+160 전체 및159/160 누락, 상세 생략 감사, 중복/상태/Identity/Resource 불일치, 서버200+Client 미완료, timeout/취소/오류, 역순 병렬 완료, 최초 오류 뒤 동일 chunk/in-flight 보존과 신규 업무 차단, 필수/선택 출력 경계, cleanup 실패, 기존 모드 비간섭, 실제 생성 overlay의 연결·문법을 검증한다. 성공·실패 원출력은 실행 root에 별도 보존한다. C++ probe 컴파일·제품 실행·실제 성능·30분 용량·State/120분/UI는 이번 Mock 범위 밖이며 NOT_TESTED/UNPROVEN을 유지한다.

MEDIA-012-LEDGER-CAPACITY-F01 사전 정의: 기존 Mock 파일의 `ledger capacity regression:` 이름만 선택해 공식 121묶음(Structured242/Visual242, ID1..484)의 직렬화 안전 상한을 검증한다. 독립 JSON/십진수 산식과 실제 Client Collector 출력을 비교하고, C++ printf 형식·고정 Stage/Reason/Exception·Retry3·Capture6/Phase40·요청 스케줄·생성기/Source SHA는 정적으로 결속한다. 정상/HTTP 오류/timeout/취소/미관측, ID9/10/99/100/484, uint64 20자리·safe integer16자리·유한 비음수 숫자24B·Identity96자, Mutex wait/hold, 접두사/개행 및 JSON 구분자를 포함한다. C++ 형식의 Mock 전개는 native 실행 증거가 아니다. 필수 Server332915B≤393024B, Client249528B≤262144B, Detail24개119472B≤131072B, Server+Detail+예약192B=452579B≤524288B를 독립 산식으로 확인한다. 상세 생략은 필수 손실과 구분하고 누락/중복/overflow·스키마 결속 단절은 거부한다. 예상 상한은 필드별 안전 상계이지 동시 달성 가능한 실측 최대가 아니다. 스키마·문자열·수치 표현·요청/Retry/Detail 개수 변경 시 재계산하며 기존 공식 Capacity Guard는 계속 BLOCKED다. Background/R154/Completion/Resource/FD/Workspace/외부 Finalization/30분 성능은 범위 밖이며 S01 60건은 재실행하지 않는다.


MEDIA-012-IDENTITY-F01 사전 정의: `--prepare`의 최초 실행·disabled restart·reactivated restart 각각에 고유 Launch ID와 native collector의 실제 OS Start Identity를 health 성공 후 인증/업무 전에 보존한다. PID/OS Identity/launch 관측 시각을 구분하고 정규 sample 및 status 계측을 해당 실행에 결속한다. 정상 3실행, 중간 누락, PID 불일치, null/잘못된 identity, 실행 중 identity 변경, PID 재사용/Launch ID 분리, FD receipt 불완전, 계측 중 종료, permission/timeout/collector 오류, artifact 쓰기 실패, 업무 차단과 cleanup, 종료 후 로그·completion/resource·표본 결속 및 artifact 재조회, 신규 수집의 시계열/검색 비간섭, 다른 모드 무변경을 mock/기존 fixture로 검증한다. 명령은 `node scripts/internal/recording_foundation_observer.test.mjs`, `node --test scripts/internal/recording_process_cleanup.test.mjs`, `node scripts/internal/recording_longrun_progress.test.mjs`, `node --test scripts/internal/recording_mixed_identity.test.mjs`에 한정한다. 기존 233 assertion과 `startupPreparationPass`는 유지하고 identity evidence 판정은 별도로 실패를 전파한다. collector의 3000ms/16384B와 기존 로그·artifact 제한을 유지하며 identity artifact는 실행당 4096B 이내다. 제품 실행·native build 없이 수행하는 focused 영역이며 실제 `--prepare`, 30분/120분/UI 및 Memory P0/Release PASS가 아니다. 과거 증거는 수정하지 않는다.

MEDIA-012-ACTIVE-HISTORY-F01 사전 정의: `--state-diagnostic`의 기존 V2 drain만 이용해 채널별 observed finalized 누적 count/media bytes, 현재 finalized/deletion-pending, 누적 deleted 및 observed History record count를 증분 집계한다. History Map/기존 records·logicalBytes는 불변이며 제품 Active·파일시스템·영속 Journal 크기와 구분한다. 최초 pending/deleted 및 마지막 정상 전이는 Harness 관측 시각이고 mutation 발생 시각이 아니다. 기존 prefix count/세대/부분 tail·busy·backlog와 sample의 PID/OS Identity·metrics/drain 시간·Resource sequence를 결속한다. 누락·불완전·미관측은 완전한 상태로 승격하지 않으며 삭제0은 NO_DELETION_OBSERVED, 안정성·overlap·전체 heap peak·SQLite/VM은 NOT_PROVEN이다. media bytes는 uint64 입력 범위 검사 후 BigInt로 누적하고 JSON에는 십진 문자열로 기록한다. 누적 합계는 uint64보다 커도 정확히 보존하며 기존100000 IDs/32MiB에 의해 제한한다. 정상 finalize→pending→deleted, 삭제 후 새 finalize, History 유지·채널 독립·독립 재집계 oracle, 중복/잘못된 전이·metadata 불일치·정밀도·범위·예산 거부, prefix 누락/부분/busy/backlog·오류 후 coverage, 전체 Map 비순회, state 전용 출력 및 기존 sample/drain/HTTP·cadence·검색/삭제 gate 불변을 `node scripts/internal/recording_longrun_progress.test.mjs`의 mock으로 검증한다. 기존 Identity/Fixture 함수는 변경하지 않으며 실제 Native를 호출하는 `recording_current_observer.test.mjs`는 이번에 실행하지 않는다. 안정화 도구 focused만 대상이고 30분/120분/UI·제품/native 실행/빌드는 미실행이다. 신규 모드·추가 요청/drain·한도 확대·dirty-source guard 우회 없이 기존 출력/Workspace 상한을 유지하며 실제45분 로그 용량과 제품 통합은 별도 미확인으로 남긴다.
# 제한 Search opt-in 계약 (구현 전 등록)

- S03-EXTERNAL-FINALIZATION-F01: 저장소에 S01 외부 Runner 생성 원본이 없으므로 기존 임시 Runner를 수정하지 않고 별도 소유 경로의 좁은 Finalization 구현과 합성 Mock으로 검증한다. 실행 전 Source/Runner/Claim SHA·고유 ID·시각·단계, run_owned 진입, 정상 반환 직후의 독립 execution receipt를 영속화한다. 처리 가능한 Supervisor/반환 처리/Parent Receipt/Result/Manifest 생성·SHA 검증/정리 오류는 최초 오류와 후속 Evidence/Cleanup 오류를 분리하며 Search 기능 판정을 외부 마감 실패로 바꾸지 않는다. 0600 임시 기록·fsync·원자 교체·SHA 재조회, Manifest 자기 참조 제외, 필수 내부 증거 및 소유 그룹 부재·pre-cleanup Manifest 확인 뒤에만 정리를 허용한다. Cleanup 불확실·증거 실패는 work 보존, 기존 결과 충돌은 덮어쓰기 거부다. 정상·Supervisor 예외·비정상 exit·반환 직후 Result 실패·Parent Receipt 실패·Manifest 생성/검증 실패·Cleanup 실패·연쇄 오류·부분 결과·정상 전체 마감·Finalization 미실행 강제 중단 경계를 작은 합성 반환값/파일로 검사한다. 기존 300초/출력/디스크 한도와 run_owned 정책은 불변이며 SIGKILL/전원 손실은 마지막 영속 단계 이후를 보장하지 않는다. 실제 제품/Helper/HTTP/Terminal 패키지는 생성·실행하지 않는다. S01 외부 INCOMPLETE/원인 UNRESOLVED 및 공식 전체 Capacity BLOCKED를 유지한다.

- Limited 준비 감독 경계: 준비 전 Python monotonic origin을 확정하고 준비/Helper 복사/Seed/Fixture/제품/Search 작업은 동일240초, 종료/증거는 전체300초 안에서 판정한다. Limited 전용 `run_owned` 관측 연결은 기존 native process-metrics의 PID/Start Identity/FD 완전성·RSS와 소유 Workspace의 일반 파일/소유권/링크/Variable448MiB/Copy448MiB/Combined를 전후 관측하고 최초 오류를 고정한다. RSS 합은 공유 페이지를 중복 포함할 수 있는 프로세스 RSS 합계이며 고유 물리 사용량이 아니다. per-PID 기존4GiB만 적용한다. 관측/시간/출력 실패 후 신규 작업 차단, 종료 중 출력 drain 및 사후 관측·별도 Cleanup 오류를 직접 Mock으로 검증한다. 가상 Clock·합성 PID/PGID/Identity·RSS·Media/SQLite/Journal/Copy·Evidence로 정상·재사용·그룹 이탈·누락·초과·240/300경계·최초 실패 보존·일반모드 비간섭을 검사하며 실제 Helper/제품은 실행하지 않는다. 폴링에 포착되지 않은 단명 자식의 전체 수명 증명과 파일 생산자의 순간 점유 예약/강제 상한은 이 Adapter만으로 보장하지 못한다. 해당 생산자 결속이 없으면 Capacity/Terminal은 BLOCKED이고 Mock PASS를 전체 준비 감독 READY로 승격하지 않는다. 공통 runBounded180초/기존 일반 Wrapper/공식30분 Guard/제품 구현은 불변이다.
- Helper Artifact postflight/recovery: Python `oct()`의 `0o700`/`0o600` 표현은 정확한 형식과 파일 역할을 검증한 뒤 숫자로 해석한다. `parseInt("0o700", 8) == 0` 오거부를 재현하며 실행파일0700/자료0600·현재 UID·일반 파일·nlink1·canonical 경로·SHA·파일 Identity를 유지한다. 기존 8단계 Receipt 전체 exit0/수집/공유180초/RSS1GiB/Disk512MiB/출력2MiB·Cleanup과 현재 Source/입력·Mach-O/직접 의존성을 다시 대조한 경우에만 별도 단회 검증·복사 자료를 준비한다. 실패 Runner·Manifest는 불변이며 새 Receipt는 재빌드/실행 PASS나 기존 installer 자동 승인으로 취급하지 않는다. 직접 Mock 범위: 정상 권한·원인 재현, malformed mode/실행 비트/UID/Symlink/Hardlink/Source/Artifact SHA 거부, 부분 빌드/관측 누락 거부, 안전 복사·배타 생성·원본 불변, 최초 오류와 후속 Evidence/Cleanup 분리 및 기존 감독/Capacity 비간섭. 실제 Compiler/Linker/Helper/제품 실행은 이 교정 범위 밖이다.
- Helper Terminal 실패 증거: 사전 검사 이전 감독 모듈 미초기화와 첫/중간/최종 Disk Snapshot null·관측 예외는 미관측 오류로 분리하고 0/직전 값으로 대체하지 않는다. 최초 입력/컴파일 오류는 고정하고 후속 Snapshot·Evidence·Cleanup 오류를 별도 보존한다. 승인된 SDK/Homebrew 외부 링크 입력은 원래 명령 경로·명시적으로 승인된 해석 경로·SHA를 함께 확인하며 Artifact의 Symlink 거부 정책은 유지한다. 직접 Mock은 정상 Snapshot, null/예외·상한·증거 실패 연쇄, Helper 미시작/첫 실패 후 중단, 정상 Artifact 보존·부분 결과 거부, SHA 오류 및 기존 제품 경로 비간섭이다. 실제 Compiler/Helper/제품을 실행하지 않으며 이전 실패 기록을 소급 수정하지 않는다.

- Limited Helper Build/reuse: 제품 재빌드 없이 normalize·process-metrics·review-seed의 기존 Compiler/Flags/Library 계약을 별도 opt-in으로 사용한다. 기존 runBounded의 공유180초/RSS1GiB/Disk512MiB/출력2MiB 안에 입력검사·instrumentation·3개 컴파일·정적 Mach-O arm64/직접 의존성·SHA 검증·증거·정리를 포함한다. 성공 Helper와 catalog-instrumented.cpp만 소유0700 Artifact Root에 보존하고 실행파일0700/자료0600·배타 생성·SHA 재조회를 요구한다. 소유권/Link Count/Source/Archive/동적 의존성 불일치·첫 실패 이후 빌드·자동 재시도는 거부한다. Limited 생성 Wrapper는 명시적 Helper Manifest SHA를 요구하며 누락 시 컴파일로 fallback하지 않는다. 일반 Wrapper는 불변이다. 직접 Mock 범위는 계획3개/명령 동등성/제품 빌드 없음, 누적 시간·출력·RSS·Disk 초과, 최초 오류/증거/Cleanup 분리, Artifact 누락·변조·형식·의존성·Source 거부, 성공 인계 및 일반모드/300초/공식 Capacity Guard 비간섭이다. 실제 Helper 빌드/실행·Limited Capacity/제품 Search는 별도 미검증이며 Helper Build180초와 Runtime300초를 합치지 않는다. 보존 Artifact는 후속 Limited 실행 및 결과 검토까지 유지하며 별도 승인 없이 삭제하지 않는다.

- Limited 격리 Build 누적 감독: 기존 `runBounded`를 제한 빌드 전용 연결부에서 재사용한다. 준비/CMake/Runtime·제품 컴파일/Mandatory 3TU·링크/Map·Source 검증/증거/정리를 하나의 monotonic 180초 예산으로 판정하고 다음 명령에는 남은 시간·출력만 전달한다. RSS 1GiB는 각 소유 그룹의 관측 peak, disk 512MiB는 임시물·cache·증거를 포함한 동일 root, 출력 2MiB는 모든 자식 stdout/stderr의 실제 수신 bytes 합계이며 정확한 상한 도달도 실패다. 그룹 잔존·관측 실패·최초 명령 실패 후 후속 명령은 금지한다. 기존 감독의 종료 유예가 deadline을 넘기면 안전한 정리는 유지하되 PASS하지 않는다.
- Build Mock 정상/오류/경계: 가상 clock의 180초 직전·동일·초과, 누적 시간/출력, RSS/disk/수집 실패, CMake/compiler/linker 실패, 종료 중 추가 출력, 최초 오류와 Cleanup·증거 오류 분리, source/old archive/overlay/중복 심볼 거부, 기존 모드 비간섭을 직접 관련 focused로 검증한다. 저장 stdout/stderr는 기존 감독이 반환한 UTF-8 표현이며 원래 pipe bytes의 SHA라고 주장하지 않는다. 저장·재조회 실패와 표현 손실 가능성을 별도로 기록한다. 실제 빌드 시간/peak·제품 링크·Limited 전체 Capacity는 미입증이며 빌드/제품/30분/120분/UI PASS를 부여하지 않는다.
- Limited Build 실패 Map 보존: 링크/검증의 성공 여부와 별도로 소유 그룹 종료 후 Cleanup 전에 기존 `work/link.map`을 제한 내 원본 bytes로 배타 저장하고 크기·SHA 재조회한다. 미생성/보존/보존 실패/크기 초과/안전하지 않은 경로를 구분하며, 검증 실패 Map은 유효한 링크 증거로 승격하지 않는다. Symlink·외부 경로·비정상 파일·소유권/identity 변경은 거부한다. 보존 실패 시 작업 디렉터리를 유지하고 최초 빌드 오류·증거 오류·Cleanup 오류를 분리한다. Mock 정상/오류/경계는 링크 PASS, Map 없는 FAIL, 부분 Map 있는 FAIL, 중복 심볼·Source 결속 실패, 복사·SHA 불일치, 크기/Workspace/시간 초과, symlink/비정상 파일, 그룹 미종료, 보존 전 삭제 금지와 기존 모드 비간섭이다. 기존 180초/1GiB/512MiB/2MiB 한도를 유지하며 실제 Build/Link는 별도 미검증이다.
- Link Map 전용 무손실 분할: 원본이 2,097,152B를 초과할 때만 최대 2,000,000B의 순서 있는 raw-byte Chunk와 64KiB 이내 Manifest를 사용한다. 작은 Map 경로는 유지한다. 원본/Chunk 크기·SHA, 재구성 Stream SHA, 읽기 전후 파일·상위 디렉터리 identity, Source/Build 결과 결속을 검증한다. 기존 Evidence와 최종 Receipt/Manifest 예약 항목을 합쳐 최대64개, 개별2MiB, Receipt64KiB, 원본·사본·메타데이터를 포함한 Disk512MiB를 유지한다. 직접 Mock은 작은 Map, 초과 Map, 2,000,000B 경계·마지막 Chunk, 순서/누락/변조/전체 SHA 오류,64개·64KiB 경계,Disk 초과,부분 쓰기·최초 오류·Cleanup 보류/정상 완료 및 Link/Source 비간섭이다. 전체 보존 검증 전 성공·원본 삭제 금지. 기존 실제 Map의 별도 Terminal 보존은 재빌드 없이 원본 읽기 전용으로 수행하며 과거 Build 예산·결과와 구분한다. 제품 실행/재사용 승인 또는 과거 FAIL의 PASS 소급 변경이 아니다.
- Limited Build Plan 입력: 기존 필수 `src/`·`include/`·`scripts/internal/` 전체 및 CMake/VERSION·참조 Build 입력의 포함/SHA 검사를 유지한다. 전체 Source Manifest는 기존 2MiB Artifact 한도 안의 별도 `source-sha256.json`으로 보존하고 64KiB Receipt에는 파일명·bytes·SHA만 결속한다. Plan/Build 입력/최종 Link 검증은 동일 Manifest를 재조회하며 누락·SHA 불일치·잘못된 참조·초과·Symlink를 거부한다. 직접 Mock은 실제 필수 목록을 사용한 정상 Plan, 기존 부분 Manifest 거부, 필수 Source 누락/변경, Manifest 손상/상한/경로, Compact Receipt 결속, 최초 Plan 실패 이후 CMake 0회·Cleanup·기존 Overlay/Map/감독 계약을 확인한다. Manifest 범위 축소와 Receipt/Artifact 상한 확대는 하지 않는다.

- Limited 부모 로그: 기존 `recording_catalog_comparison_guard.mjs`의 누적 출력 2MiB를 Limited stdout/stderr 병합 pipe에만 적용한다. 제품 자체 4MiB 한도와 합산하지 않는다. 원시 UTF-8 bytes를 제한된 chunk로 기록하고, 정확히 상한 도달도 fail-closed로 중단한다. 정상 EOF·fsync·SHA 재조회와 출력 초과·쓰기/수집/증거 실패·소유 그룹 정리를 별도 판정한다.
- 부모 로그 Mock: 빈/분할/multibyte/혼합/한도 직전·동일·초과, 최초 제품 진단 후 초과, 쓰기·수집·증거·Cleanup 실패, 종료 중 미수집 출력 표시, 기존 모드 비간섭. 실패 receipt는 기존 Workspace failure slot 기준 32KiB 안에서 단일 배타 기록한다. 실제 제품 최대 출력과 전체 Capacity는 별도 미입증이다.

- 실행 적격성 연결: 격리 Build Root·현재 Source/HEAD·동일 CMake flags·Mandatory Overlay를 요구하며 기존 Archive 선택과 중복 심볼을 거부한다. 실제 링크는 별도 미실행 상태다.
- 감독 Mock: 기존 `run_owned`를 제한 모드에서만 작업 240초 + 종료/보존 60초(총300초)로 연결한다. 빌드는 기존 180초/1GiB RSS/512MiB disk/2MiB output 계약의 독립 단계이며 시간·공간 미입증을 숨기지 않는다.
- 용량 Mock: 원장 정적 상한과 Background/Completion/Resource/부모 로그/미디어/복제 미입증 비용을 분리한다. 관측 누락·초과·과거 Archive·Dirty-source 위장은 거부하며 실행 적격성 미충족 시 제품을 시작하지 않는다.

- `--limited-search-diagnostic`: 생성기 `limited_search=True, mandatory_ledger=True`에서만 허용. 제품 알고리즘과 공식 30분 모드/Capacity Guard 불변.
- 정상: 기존 Structured 2 + Visual 2 Query/5초 HTTP timeout, 15초 일정, 시작 최대 20묶음/80건. 준비 시작부터 300초 hard deadline; 요청 5초와 종료·증거 60초 계획 여유를 남겨 새 요청을 차단한다. 60초는 보장된 Cleanup 비용이 아니며 감독 적격성은 별도 차단 조건이다.
- 오류: 최초 오류 이후 신규 작업 금지, 시작한 요청의 실제 terminal 보존, 누락/중복/Identity 불일치/자원·출력·Workspace 초과/Cleanup 실패 거부. 필수 원장은 변경하지 않는다.
- 경계: 가상 Clock의 15초/20묶음/80건/300초/종료 여유, 느린 요청·역순 종료·부분 묶음·상세 24/25. 실제 시작/완료 수와 20묶음 완료 여부를 별도 기록한다.
- 용량: 요청 원장 한도 계산과 제품 전체 Background/Completion/Resource/Workspace 적격성을 분리한다. 미입증 총량은 `LIMITED_CAPACITY_BLOCKED`; 환경변수/CLI로 해제하지 않는다.
- NOT_COVERED: 실제 제품 빌드·링크·HTTP 실행, 전체 5분 용량, 공식 Search 성능, Memory P0/State/Readiness/Release. UI/장시간 영역 PASS를 부여하지 않는다.

S03-OFFICIAL-INTEGRATION-F01 사전 정의: 기존 공식 121묶음·484요청(Structured242/Visual242), Retry 최대3 및 Detail24 계약을 유지한 합성 완료 원장을 현재 최종 Report 저장 경로에 전달한다. 원장 wire 용량 재검증과 구분하여 `checkpoint`의 UTF-8 직렬화·들여쓰기·개행·artifactRoot 비용 및 1MiB 상한을 확인한다. 최소 Report envelope만으로 한도를 넘으면 전체 Report는 FIT로 승격하지 않고 공식 Runner 준비를 중단한다. 기존 Serializer·원장 필드·한도를 줄이거나 바꾸지 않는다. 경계 입력의 원장 status=captured·요청 결속, 실제 artifact bytes와 독립 JSON byte 수·재조회 SHA를 대조한다. 실제 제품·Helper·HTTP·빌드 및 과거 Ledger2119/Finalization16/S01 재실행은 하지 않는다. 이 선행 조건이 충족된 경우에만 부모 2MiB capture·최종 Workspace·Finalization 연결 정상/오류 Mock과 공식 패키지 준비로 진행한다. 실패하면 관측된 정확한 바이트와 생산 경로를 보존한다. 합성 검사는 공식30분 성능 및 과거 S01 마감 PASS가 아니다.
S03-OFFICIAL-INTEGRATION-F01 경계 추가: 일반 크기 완료 원장 외에 허용 Identity96자·PID10자리·세 Retry의 긴 고정 reason/stage·유한 숫자 직렬화 경계도 별도로 확인한다. 실제 실행에서 동시 발생했다는 주장이 아니라 현재 Collector가 수용하는 Report 입력의 저장 적격성 반례 검사다. 일반 입력 통과를 전체 Report 최대 용량 PASS로 확대하지 않는다.
S03-OFFICIAL-INTEGRATION-F01 조합 경계: 원장 단독 envelope와 최종 제품 Report를 구분한다. 실제 `AOpportunities` 60초 스케줄의 30개 완료 slot과 `MixedALoad.report()`의 schedule/completed 직렬화를 결합한다. 나머지 Resource/ActiveHistory/Evidence 필드는 생략한 하한으로 사용하며, 이 부분 Report의 크기 초과는 전체 Report 사전 적격성 차단 근거다. A API는 실행하지 않으며 합성 ID/완료 객체는 실제 관측 결과로 표시하지 않는다.

S03-REPORT-COMPACT-F01 사전 정의: 공식 `--search-performance-diagnostic` 최종 Report에만 무들여쓰기 JSON과 기존 개행/전체 필드/artifactRoot를 적용한다. 다른 checkpoint 소비자는 pretty 저장을 유지한다. 직렬화 후 실제 UTF-8 1MiB 이하를 기존 Artifact Writer에 전달하고 저장 원문/Receipt SHA를 재조회한다. 정확한 1MiB·초과·다중바이트·JSON 직렬화 실패·쓰기 실패·재조회 불일치·기존 파일 덮어쓰기 거부와 최초 예외 보존을 직접 Mock으로 확인한다. 기존 1085223B 부분 Report 반례는 동일 객체의 parse 동등성·484요청/A 전부 유지·compact 저장으로 교정하며 과거 FAIL 증거는 보존한다. 생성된 공식 Driver의 실제 최종 객체식/종료 경로로 전체 스키마를 구성하고 일반/484요청/오류·미완료/Resource·ActiveHistory 조합 및 원장·R154·Completion 판정 입력을 결속한다. 실제 전체 필드 중 A 식별자/오류·Visual 상태·Workspace 실패 context 등 안전 상한이 입증되지 않으면 작은 합성 값의 통과를 전체 FIT로 승격하지 않고 FULL_REPORT_UNPROVEN으로 남긴다. 필드 삭제·분할·한도 확대·공식 Guard 해제·새 Runner/제품/Helper/HTTP/빌드는 금지하며 기존 Ledger2119·Finalization16·S01은 재실행하지 않는다. wire 스키마는 불변이고 보고서 전용 함수/생성기 꼬리 변경만 Source SHA 재결속한다.

S03-REPORT-PRODUCERS-F01 사전 정의: Evidence/A의 제품 ID·파일명·revision 및 Visual 상태의 실제 생산자 제한과 4MiB HTTP 수신 제한을 구분한다. 정상 생산자 상한은 원 코드 결속과 JSON UTF-8/escape 계산으로 검증하고 합성 전체 Report와 결합하되, 검사하지 않은 나머지 최대치를 FIT로 승격하지 않는다. 공식 최종 Report 저장이 거부되면 처음 포착한 observation 오류와 Workspace/A/Ledger/Status 실패 문맥을 기존 배타 Artifact Writer의 1MiB 이내 별도 실패 증거로 손실 없이 보존·fsync·SHA 재조회한다. 실패 증거는 report.json 대체물이 아니며 INCOMPLETE/reportComplete=false로 표시한다. 원래 Report 오류를 다시 throw하고 별도 보존 오류를 구분한다. 원문이 보존 한도도 넘거나 쓰기/재조회가 실패하면 EVIDENCE_INCOMPLETE이며 저장 안전성 PASS가 아니다. 정상/허용 최대 ID, 잘못된 장문 입력, Visual 고정 상태, JSON escape, Workspace 32KiB 슬롯 초과, 전체 Report 초과 후 최초 오류 보존 및 이중 보존 실패를 제품 실행 없이 검증한다. shared checkpoint·공식 Capacity Guard·원장 스키마·1MiB 한도·기존 증거는 불변. 전체 정상 상한 미입증과 비정상 보존 실패를 분리하여 보고하며 동일 분석 재요청 대신 필요한 국소 실패 계약 또는 공식 연결 다음 작업 하나를 선정한다.
S03-REPORT-PRODUCERS-F01 정상 상한 결속: 현재 fresh Seed의 기존 Review 최대3개, A 기회 최대45개(30분에서 실제로 함께 발생하는 최대라는 주장이 아닌 과대 포락), Registry 채널1/9101/9201, 공식484요청·단일 제품 Identity에 한정한다. 기존 Mandatory/Client wire 안전 상한을 재사용하고 Report에서만 추가되는 요청 필드·고정 header·정상 Report envelope를 별도 합산한다. 선택 Detail 원문은 기존 제한 로그에만 있고 Report에는 captured 표지만 남는다. 모든 Number의 24바이트 표현, 정상 ID/파일명·UTC/PTS가 아닌 Report Order/History 범위, path의 JSON escape를 반영하며 기존 한도는 그대로 둔다. 다른 Fixture/Seed/채널 수에는 이 상한을 적용하지 않는다.

S03-OFFICIAL-CLOSEOUT-F01 사전 정의: 공식 generated opt-in만 검증된 단회 Runner/Finalization/Source SHA 계약으로 Capacity Guard에 연결한다. 관측1800초·Driver1870초·Launcher1900초, 3채널/초기Review3/A45/121묶음484요청/단일Identity 전제를 유지한다. 기존 LimitedParentCapture를 run_owned의 공식 호출에 재사용하여 실제 병합 pipe2MiB(도달도 실패),64KiB read/쓰기 오류/EOF/최초 오류를 결속한다. 일반 모드는 불변이다. 마지막 제품 종료 후 Report1MiB·실패 Artifact·원장/Resource·제품 로그·Source를 검증하고, 전체 소유 패키지의 named bytes를 기존448MiB variable/448MiB copy/combined 한도 안에서 검사한다. 마지막 Report 이후 Ledger 사본1MiB·제품로그4MiB·원자 receipt/manifest/pending 최대1MiB를 합한6MiB를 마감 추가 쓰기 예약으로 사용하며 이 예약은 기존 한도 안에 포함한다. 실제 fixed inputs만 SHA로 대조해 제외하고, 삭제 후 fixed 제외는0이다. Finalization의 각 쓰기 전에 검사하고 완료 marker 후 다시 검사한다. 순간 디스크 peak 보장은 아니다. 기존 SHA 고정 SearchFinalization을 변경 없이 연결하여 Supervisor 반환 직후 execution.json, Parent Receipt, 내부 Report/Ledger, 그룹 부재, 정리 전 Manifest, 소유 work Cleanup, 최종 Manifest+완료 marker를 순서대로 결속한다. marker 누락/불일치·저장 실패·비정상 반환·예외·Cleanup 오류는 PASS 금지이며 최초 오류와 후속 오류를 분리하고 불확실한 work를 유지한다. 직접 합성 Mock은 정상, 정확한2MiB/초과, 출력쓰기 실패, Report 전제 불일치/실패 Artifact, 최종 workspace 및 Evidence 증가/원자 저장 실패, 반환/예외/비정상 exit, execution 선보존, Manifest/marker 불일치, Cleanup 오류, 기존 공식 부하/Guard와 일반 모드 비간섭이다. 이미 완료된 원장/Report 상한·Finalization16개·S01은 재실행하지 않는다. 실제 제품/Helper/HTTP/빌드는 별도 사용자 실행이며 준비 PASS를 실제 성능으로 승격하지 않는다.
S03-OFFICIAL-CLOSEOUT-F01 경로 결속: Finalization의 소유 `work/` 아래 `media-server-current-observer-s03/`를 실제 Driver/Helper root로 사용한다. Native Helper의 기존 parent 이름 검사와 Driver의 원래 root 검사는 유지한다. 부모 Workspace 합산은 이 공식 배치에서 `work`를 중복 계산하지 않으며 HOME/TMP/cache/Helper도 실제 Driver root 안에 둔다. generated Driver·launch 인자·fixed baseline·product log 보존 및 Cleanup을 같은 경로로 대조한다.

S03-LEDGER-RESOURCE-ZERO-F01 사전 정의: 기존 Resource 생산자/수집기의 첫 opened 표본은 seq=0이다. Mandatory Ledger는 같은 PID·유효한 OS Start Identity에 결속된 안전한 비음수 정수 sequence를 수용하고 요청 시작 원장에도 0을 그대로 보존한다. 동일 표본 재사용 및 0→1 진행은 허용하되 음수·소수·문자열·누락·안전 정수 초과·PID/Identity 불일치와 1→0 역행은 거부한다. 실제 Resource 수집기를 통과한 합성 opened 표본으로 기존 거부 조건을 재현하고 최초 오류는 후속 cleanup=false에도 유지한다. Supervisor Exit/Finalization 분리·Capacity·Cleanup 구현 및 원장 스키마/상한은 불변이다. 직접 Mock과 코드 결속만 검증하며 제품·Helper·HTTP·공식 실행은 하지 않는다.

S03-PARENT-DRAIN-F01 사전 정의: 공식 전용 LimitedParentCapture(official=True)만 기존 run_owned의 종료 중/종료 후 bounded drain에 연결한다. 일반 모드는 불변이며 Limited 별도 경계와의 혼합 전달은 프로세스 시작 전에 거부한다. child-diagnostic 원문(기존 8192B 줄 경계)·첫 오류를 보존하고 신규 업무를 중단하되 병합 pipe를 기존 64KiB read, 2MiB(도달도 실패), 동일 절대 Deadline 안에서 EOF까지 읽는다. 소유 그룹 SIGTERM/SIGKILL 절차 중에도 읽어 pipe backpressure를 해소하며 grace를 늘리지 않는다. Deadline 도달은 EOF 합성이 아니며 안전 종료 초과와 출력 미완료를 별도 기록한다. Child Exit/Signal, EOF, 종료 단계 추가 byte, cap/write/SHA 오류 및 소유 그룹 정리 결과를 Receipt에 결속한다. Exit1+EOF의 출력 완전성과 실행 FAIL은 독립이고 Exit0+EOF 누락은 PASS 금지다. 합성 정상/Exit1/diagnostic+마지막 chunk/비EOF/deadline/정확한 cap/초과/write/readback/그룹 실패/최초 오류/Finalization 및 seq0 비간섭을 직접 검증한다. 제품·Helper·HTTP·공식 실행과 새 Terminal 자료 생성은 하지 않으며 기존 Finalization·원장·용량·1900초 계약은 유지한다.

S03-PARENT-OUTPUT-F01 사전 정의: 공식 opt-in의 최종 Report는 기존 compact Artifact Writer의 전체 값·1MiB 한도·SHA 재조회가 성공한 후에만 stdout에 report.json의 bytes/SHA 참조를 출력한다. 같은 최종 객체의 stdout 재직렬화만 제거하고 다른 모드 및 실패 원문·필수 Ledger·개별 Current/Visual/Memory/Workspace 표본은 유지한다. 생성된 실제 callback을 합성 Report와 기존 실패 Report 값으로 실행하여 무손실 저장·참조 결속·저장 실패 시 성공 참조 없음·최초 오류 보존·원본 모드 비간섭을 검증한다. 기존 원출력의 생산자별 횟수/bytes/max와 별도 Evidence의 실제 필드 대응을 구분한다. Report 요약은 전체 표본의 대체 증거가 아니다. 1800초/121묶음의 유일한 진단 행만으로 한도를 넘는 합성 조합 반례가 있으면 최종 Report 중복 제거의 PASS를 부모 전체 FIT로 승격하지 않는다. 기존 2MiB 도달/초과·EOF·최초 실패·Cleanup 계약은 유지한다. 전체 정상/오류 생산자 상한이 결속되지 않으면 새 Terminal 패키지는 준비하지 않는다.

S03-OBSERVATION-EVIDENCE-F01 사전 정의: 공식 opt-in의 Memory/Current/Visual/Workspace 네 관측만 `[sequence,kind,value]` compact JSONL로 기존 Artifact Writer에 저장한다. 값·배열 순서·null·시간·Identity 및 Memory 복원 Event Ring은 보존하며 원 stdout 바이트와 구분한다. 1MiB 미만 chunk 최대64개, start/manifest 각각32KiB 이하, 총64MiB+64KiB 및 record 최대1MiB 미만·총32000개 제한은 기존448MiB Variable/Copy/Combined 안에서 admission한다. 추가 용량 부여가 아니며 실제 생산자 전체 최대치가 이 안에 든다는 주장과 구분한다. 배타0600/fsync/소유경로·regular/nlink·크기·SHA 재조회, 연속 순번·kind별 개수·전체 순서 digest·파일 목록을 소비자가 확인한다. 순번/누락/중복/변조/외부경로/초과·쓰기/재조회·최초 오류·부분 종료를 직접 Mock한다. 첫 저장 오류는 신규 업무를 차단하되 이후 cleanup 관측 실패로 안전 종료를 가리지 않고 dropped/부분 상태로 남긴다. Report PASS 저장 전에 완전한 sidecar 검증이 필수이고, 실패하면 기존 Report를 INCOMPLETE로 보존하며 최초 오류를 유지한다. 일반 모드와 Mandatory wire·기존 Report 필드·2MiB/4MiB/1MiB/6MiB 및 Deadline은 불변이다. 기존 원출력 네 종류의 모든 완전한 행을 복원 대조하고 기존 stdout 파서에는 복원된 원래 prefix/JSON 값을 제공한다. 다른 부모 생산자·별도 Evidence의 정상/오류 전체 상한이 미입증이면 새 Runner를 만들지 않는다. 전체 실제30분·제품/Helper/HTTP/빌드와 기존 실패 자료의 수정은 금지한다.


### S03-HTTP-ERROR-EVIDENCE-F01 — 공식 HTTP 오류 본문 무손실 분할 보존

- 범위: 공식 opt-in 공통 request() 오류에 한정. 기존 제품·Search 요청 원장·비공식 모드는 변경하지 않는다. 공통 요청의 로컬 ID와 Mandatory Search ID를 구분한다.
- 정상 기대: HTTP 오류 원본 Buffer 0~4MiB를 기존 Artifact Writer로 1MiB 미만 최대 5개 chunk에 저장하고 순서·크기·개별 및 전체 SHA를 재조회한다. HTTP 오류 자체는 FAIL이다. 부모에는 제한된 참조만 남긴다.
- 오류 기대: 첫 HTTP 오류는 저장·재조회·Workspace·Cleanup 오류로 덮지 않는다. 첫 오류 후 신규 요청 차단, 부분 저장은 PARTIAL, 누락·중복·순서 변경·변조·기존 파일 충돌은 거부한다. 기존 수신 초과 정책은 유지한다.
- 경계 기대: 0B, binary/invalid UTF-8, chunk 경계, 4MiB, 4MiB+1, metadata cap, 5개 chunk 및 intent/receipt 각 32KiB. 기존 관측 sidecar 64개 데이터 제한과 공유하는 제한이 아님을 실제 Writer와 Finalization 소비자로 대조한다. 기존 Workspace 및 6MiB 마감 예약 유지.
- 전체 용량 기대: 정상/실패 stdout 모든 생산자와 종료 요약까지 정적 판정한다. 코드상 상한 부재는 BLOCKED이며 런타임 cap을 STATIC FIT로 대체하지 않는다. 총공간 적격성과 HTTP 보존 Mock PASS를 분리한다.
- 검증: 합성 body·기존 생성기/Artifact Mock, 네이티브/제품/HTTP 실행 없음. 기존 관측·Ledger·Report 계약은 직접 영향 부분만 검증한다. 공식 30분·Memory·Readiness·Release PASS를 의미하지 않는다.


### S03-REMAINING-OUTPUT-F01 — 공식 잔여 A/Evidence·상태·종료 출력

- 공식 opt-in 생성본의 명시된 Driver/A 출력 지점만 순서 보존한다. 공통 console/Collector/비공식 Driver는 변경하지 않는다. 기존 네 관측 sidecar 및 HTTP 오류 경로 유지.
- A/Evidence 응답 Buffer는 파싱 전에 요청 ordinal·method·route·status·A 작업 문맥과 결속한다. 동일 원본 bytes는 검증된 이전 프레임 참조로 재사용한다. 파싱/의미 검증은 기존 코드가 담당하며 capture 시점에는 미판정으로 기록한다. 기존 check/실패·종료 텍스트를 같은 순서의 별도 프레임으로 보존한다.
- 저장은 기존 Artifact Writer·소유권·0600·SHA 재조회 사용. 1MiB 미만 chunk 64개와 32KiB manifest 1개, 총 프레임 32000개, 본문 4MiB, 진단 출력 8MiB, header 16KiB로 한정한다. 초과·쓰기 실패·누락·순서/원본 SHA 불일치 시 PARTIAL/EVIDENCE_INCOMPLETE이며 신규 작업 및 PASS 차단. 큰 정상 응답이 모두 이 예약값에 들어간다는 뜻은 아니다.
- 정상·오류·경계: 기존 2MiB 초과 반례, binary/UTF-8/JSON, raw 복원과 중복 저장 방지, 손실/변조/순서, 누적 한도·Workspace·종료 실패, 생성본 producer/consumer 결속. 전체 정상 stdout과 전체 Workspace의 STATIC FIT는 별도 판정한다. 제품·Helper·HTTP 실행과 신규 Terminal Claim 없음.

### S03-WORKSPACE-LIFETIME-F01 — 공식 Search 동시 점유·마감 예약

- 현재 공식 generated opt-in만 대상으로 한다. 정상 부모 출력·원장·Report·증거 형식 및 기존 한도는 그대로 유지한다. 138,575,808B 증거 예약은 432,177,088B 부분 포락에 이미 포함되므로 한 번만 합산한다. 예약 한도는 사전 할당 파일이나 실제 점유가 아니다.
- Fixed는 freezeCurrentWorkspace의 SHA/Identity로 결속한 다섯 파일만 제외한다. 나머지 Seed Helper, A 입력·Review·Evidence, Recording/partial, SQLite/WAL/Journal/Generation, Index, 임시·원자 파일, 상태/로그/메타데이터는 Variable이다. 공식 diagnose는 snapshot/Recovery 복제를 실행하지 않으므로 Copy=0이며, 마감 제품 로그 사본은 원본과 함께 Variable이다. SHA 스트리밍은 디스크 사본을 만들지 않는다.
- 기존 전체 named-byte 스캔·Native 익명 파일 표본·초과 Fail-Closed 계약으로 사전 적격성을 판정한다. DB/Index 등의 정적 최대치 부재를 런타임 판정과 구분하며 실제 30분 Peak 또는 순간 OS 강제 한도를 입증했다고 하지 않는다. Variable/Copy 각각448MiB 미만, Combined fixed+896MiB 미만이며 경계와 같은 값도 실패다.
- 공식 부모 합산, Native sample, status 쓰기 admission에도 기존6MiB 마감 예약을 적용한다. 예약은 검사 입력에만 추가하고 실제 totalBytes/variableBytes에는 포함하지 않아 다음 증거 쓰기에서 중복 부과하지 않는다. 기존 sidecar/HTTP/A 쓰기와 외부 마감 예약은 유지한다. 비공식 모드·원본 Driver·Collector는 변경하지 않는다.
- 직접 Mock: 정상/증가 DB·WAL·Journal·Index·Scratch·partial/원자 파일 분류, 두 채널+증거 동시 합산, Fixed 불변/변조, 원본+사본 동시 계상, 검증 전 삭제·정리 실패 시 비용 해제 금지, reserve 및 Variable/Copy/Combined 정확한 경계, Native 익명 파일, 최초 오류/부분 증거 보존, finalization 증가/원자 쓰기/cleanup 실패, 공식 시간·부하·부모272,204B 계약 비간섭. 새 Terminal 패키지는 최종 소스·기존 제품/Helper 결속과 직접 Mock 통과 후에만 준비하며 Claim은 소비하지 않는다.

### S03-REVIEW-PUBLICATION-F01 — Review 게시 전이의 Workspace 재측정

- 정상: `recordings/va-reviews`(설정된 recording top)의 `.pending-review-v1`과 `vr-<SHA256>.review`가 제품 `VaReviewStore::PublishBytes`의 link/fsync/unlink 중 같은 소유 regular inode의 두 링크일 때 전체 측정을 재시작한다. 제품 magic·128KiB+8B 상한·내용 SHA/이름 결속을 확인하며, 두 링크 상태 자체를 정상 점유 결과로 반환하거나 일부 파일을 생략하지 않는다. 완료 후 실제 단일 파일 bytes를 계상한다.
- 오류/경계: 다른 경로·이름·inode·SHA·magic·소유권/권한·symlink·세 링크 이상은 거부한다. 일시 unlink는 기존 ENOENT 재측정, 지속 두 링크는 제한된 재시도 후 명시적 실패다. 기존 media 게시와 공유하는 31회 재시도 예산을 늘리지 않으며 Resource/Workspace/Output 및 6MiB 마감 예약을 유지한다.
- 직접 검증: 합성 파일/하드링크로 수정 전 거부를 재현하고 pending/final 양쪽 관측·게시 완료·영구 미완료·불안전 반례를 확인한다. 최초 오류/Child Exit 1·EOF/부분 증거·마감 실패 전달의 기존 Mock을 직접 영향 범위만 재사용한다. 제품·Helper·HTTP 실행, 공식 30분 PASS 및 과거 실패의 소급 변경은 포함하지 않는다.

### MEDIA-012-STATE-INPUT-F01 — 조기 삭제 입력 후보의 독립 적격성

- 기존 continuous-r114 입력 67,929B/정규화 SHA, 108MiB Quota·64MiB 예약·643개 보호 파일+추가1개·71,237B 상한, State2700/2880초·2초 Segment·Search Gate는 불변이다. 별도 `state-early-cbr224-v1` 후보는 160×90/30fps/120frame, smpte, x264 zerolatency/ultrafast/cbr224kbit/s/key-int-max30이다. 평균50–60KiB와 삭제25–30분은 목표이며 실제 Writer Segment의 실측 합격선이 아니다. 입력 파일 bytes를 제품 Segment bytes로 사용하지 않는다.
- 정상/오류/경계 Mock: 명시 opt-in 및 다른 모드 거부, 기본 프로파일/생성 경로 불변, Encoder argv·기하/FPS, Source/미디어/사본 SHA, 120개 decoded frame의 rational PTS 순서·duration, 채널/Store/Order·완료 여부·파일 크기/해시, 평균과 최대 구분·71,237/+1, 보호량과 추가1개·원본/사본/종료 예약의 별도 Workspace 계산, 채널별 생성률·조건부 삭제 범위, Hold/Pin/Reader 계약 비간섭, 실제 Segment 미관측의 NOT_TESTED/UNPROVEN 및 State 진입 거부를 `node --test scripts/internal/recording_state_input_profile.test.mjs`로 검증한다. 가상 Writer 관측의 계약 검증은 실제 Native PASS가 아니다.
- Terminal 입력 전용 자료는 기존 gst-launch 생성 경로와 설치된 ffprobe decode/readback을 사용한다. 1회 생성·1회 검증, 단계30초/65,536B·전체180초·소유 Workspace448MiB, 독립 HOME/TMPDIR/Registry·단회 Claim·증거 SHA·소유 그룹 종료를 유지한다. ffprobe가 확인하는 것은 입력 MP4의 decoded frame/PTS이며 제품 Writer·Catalog·Retention/채널별 Segment는 NOT_TESTED다. 작은 입력과 byte-identical 사본만 증거로 보존한다. 실제 제품/Helper/HTTP·장기 실행·빌드는 없음.
- 후보 자체와 합성 receipt는 State 실행 자격을 부여하지 않는다. 실행 연결은 아래 MEDIA-012-STATE-BINDING-F01의 실제 Writer 증거 결속을 별도로 요구하며 clean-source/Capacity Guard를 유지한다.

### S03-REPLAY-INPUT-F01 — Commit 교정의 일반 Mock / 외부 Replay 경계

- 일반 명령: `node --test scripts/internal/recording_accumulated_cost.test.mjs`. 외부 Replay 환경변수 없이 Build Mock의 원래 `work/build` 경로, Driver/Observer 고정 SHA, 생성된 공식 부하·Capacity Guard·Workspace·출력/마감 Mock을 검사한다. 제품·Helper·컴파일러·HTTP는 실행하지 않는다. 기존 로컬 Build 참조 파일을 읽는 Mock의 환경 전제는 유지한다. Limited 생성기 결속은 이미 적용된 공유 준비 시각(`MEDIA_SERVER_LIMITED_ORIGIN_NS`)과 상대 elapsed clock을 검사하며 300초 deadline/기존 차단을 유지한다.
- 과거 원출력 Replay: `S03_PARENT_OUTPUT_REPLAY=1 S03_PARENT_OUTPUT_EVIDENCE=/absolute/evidence node --test --test-name-pattern='^(official parent output: real prefix|official observation evidence: four producers)' scripts/internal/recording_accumulated_cost.test.mjs`. `parent.log`는 테스트에 고정한 SHA여야 하고 `diagnostic/report.json`이 필요하다. 407개 완전한 관측의 순서/값 복원과 기존 출력 분류·용량 반례 검사를 그대로 수행한다.
- 외부 마감 구현 Replay: `S03_CLOSEOUT_REPLAY=1 MEDIA_SERVER_S03_RUNNER_CANDIDATE=/absolute/run-once.py MEDIA_SERVER_S03_RUNNER_SHA256=<검토한-64자리-SHA> MEDIA_SERVER_S03_FINALIZER=/absolute/search_finalization.py node --test --test-name-pattern='^(official closeout integration:|official parent drain: final-|ledger resource zero: child exit)' scripts/internal/recording_accumulated_cost.test.mjs`. 입력은 검토한 regular 파일의 절대 경로이며 Finalizer SHA는 테스트의 고정값과 일치해야 한다. Python 3.14의 기존 Mock 실행 환경을 사용한다. Runner의 `main()`/실제 단회 실행을 호출하지 않고 합성 소유 디렉터리에서 `finish_run`/Finalization을 검사한다. 이미 Claim된 패키지도 읽기 전용 Replay 가능하며 Claim의 바이트·inode·mode·mtime 보존을 검사한다. 실제 Runner의 Claim 재사용 거부·배타 생성 계약은 별도로 소스 결속한다.
- 미선택 Replay는 Node test의 명시 SKIP이며 PASS에 포함하지 않는다. opt-in은 정확한 `1`만 허용한다. 선택 후 필수 경로/SHA 누락, 파일 부재·비정상 형식·SHA 불일치·기존 assertion 실패는 FAIL이다. `external replay inputs:` Mock은 누락/잘못된 선택/경로/파일/SHA를 직접 검증한다. 기존 Helper evidence/recovery opt-in은 별도이며 이 명령으로 자동 선택하지 않는다.
- 정상/오류/경계 정의는 기존 S03-WORKSPACE-LIFETIME-F01, S03-REPORT-PRODUCERS-F01, S03-OFFICIAL-CLOSEOUT-F01, S03-PARENT-DRAIN-F01을 유지한다. 이 구분은 테스트 자료 Replay에만 적용하며 공식 S03 필수 Gate를 선택사항으로 바꾸지 않는다. 네 검증 영역 중 안정화의 내부 Mock/정적 결속만 해당하며 30분·120분·실제 UI는 비대상이다. 기존 실측 결과는 수정하거나 이번 실행으로 표시하지 않는다.

MEDIA-012-STATE-INPUT-F01 경계 보충: Workspace 단위는 byte, `448MiB=469762048B`다. Variable(입력+기타+종료예약)과 Copy(입력 사본+기타 사본)는 각각 `<448MiB`, Combined는 `<fixed+896MiB`다. 각 경계 -1/동일/+1과 안전 정수 산술을 `recording_state_input_profile.test.mjs`에서 기존 `workspaceBounds`와 대조한다. Combined 한도 -1도 한 구성 요소가 이미 한도 이상이므로 거부되며 양쪽 `<`를 만족하는 최대 Combined는 `fixed+896MiB-2B`다. Combined 448MiB는 두 구성 요소가 각각 한도 미만이면 허용한다. Quota/Writer 예약/Retention은 불변이다.

MEDIA-012-STATE-INPUT-F01 합성 계약 보충: `assessSyntheticStateWriterSegments`는 합성 Mock 전용이며 `1/30` timebase, exclusive 끝 PTS(60 tick), 정확한 wall-clock 2000ms, Epoch 없는 연속열을 가정한다. 반환 `syntheticReceipt=VALIDATED`는 실제 파일이나 Writer를 검증하지 않으며 `actualSegmentSize=NOT_TESTED`, `expectedDeletionWindow=SYNTHETIC_ESTIMATE`, `stateReady=false`를 유지한다. 제품 Writer의 nanosecond timebase·inclusive 끝 PTS·Epoch 전환 Receipt에는 적용하지 않는다. 테스트는 제품 timebase/끝 PTS를 합성 입력으로 받지 않는지 확인한다. 실제 Writer 검증은 기존 별도 실측 증거로 유지하며 이 합성 함수로 대체하지 않는다. 안정화의 합성 Mock만 해당하고 30분·120분·실제 UI는 비대상이다.


### MEDIA-012-STATE-BINDING-F01 — 검증된 입력·제품의 State45 실행 결속

- `MEDIA_SERVER_STATE_INPUT_PROFILE=state-early-cbr224-v1`을 `--state-diagnostic`에서만 허용한다. `MEDIA_SERVER_STATE_INPUT_MEDIA`, `MEDIA_SERVER_STATE_WRITER_REVIEW`, `MEDIA_SERVER_STATE_PRODUCT`, `MEDIA_SERVER_STATE_RUNTIME`은 보존된 파일/Review의 canonical 절대 경로로 필수 지정한다. 입력은 고정 SHA의120,647B이며 재생성하지 않는다. 미선택 기본67,929B fixture와 S03 경로는 불변이다.
- 적격성은 모듈에 고정한 실제 Writer Plan·Review Manifest·원본 Manifest SHA, manifest 전체 readback, 양 채널65개 정상 Segment와 최대64,423B/상한71,237B, Source/Helper/Runtime/제품/동적 의존성 hash에 결속한다. 실측 뒤 변경한 명시 비컴파일 소비자는 현재 clean HEAD/source receipt로 결속하고 제품 C++와 기존 바이너리는 재빌드하지 않는다. 합성 Writer 검증기를 실제 receipt에 적용하지 않는다.
- 최신 제품 선택은 `MEDIA_SERVER_STATE_PRODUCT_SMOKE`에 보존된 Build/HTTP Smoke 디렉터리를 추가 지정한다. Writer 입력 적격성의 과거 SHA·manifest는 유지하고 실행 제품/Runtime/3개 Helper는 고정 SHA Smoke 결과에 결속한다. 전체 Source/Model manifest·동적 의존성 readback과 기존 target-aware Freshness Guard를 요구한다. Smoke 이후 허용되는 차이는 이 결속 모듈·직접 테스트·기존 accumulated-cost SHA 결속 테스트·Inventory뿐이며 실행 전 clean-source guard는 그대로 적용한다. `catalog-instrumented.cpp`는 Snapshot 실행 여부와 별개로 고정 Workspace의 필수 파일이다. 기존 `instrumentCatalog` 출력의 Smoke 검증 크기376,755B·고정 SHA를 확인하고 Workspace 루트에 배타 설치한 뒤 SHA를 재조회한다. 실제 opt-in CLI 설치물과 두 검증 입력으로 `freezeCurrentWorkspace`·측정을 수행하며, 고정 파일5개의 개별 누락·설치 후 내용 변조 및 생성 원본/크기/SHA 불일치 거부를 검사한다. 위 opt-in 회귀는 최신 경로에서 정상 설치, 과거 제품/Runtime·누락/변조 Smoke·잘못된 선택 거부도 검증한다. Build/HTTP Smoke 및 Writer 실측을 반복하지 않으며 HTTP·Retention 중첩 합격은 실제 State 실행에서 별도로 판정한다.
- 최신 `preparation-product-review-result-v1` 증거는 `MEDIA_SERVER_STATE_VERIFIED_RESULT`(canonical result.json 절대 경로)와 `MEDIA_SERVER_STATE_VERIFIED_RESULT_SHA256`(사용자가 제공하거나 별도 승인된 기대 SHA)을 함께 지정한다. 파일 인증 후 명시된 스키마·Build/HTTP 완료·시작/종료 Source 결속·실제 제품/Runtime/Helper·Source manifest·기존 Freshness를 검증한다. 최신 결과의 HTTP 병목 미재현은 장시간 PASS로 승격하지 않는다. 기존 `MEDIA_SERVER_STATE_PRODUCT_SMOKE`는 고정 검증된 Model·동적 라이브러리 기준으로 유지하며 새 옵션 미선택의 과거 계약은 불변이다. 최신 결과에서 허용하는 후속 변경은 기존 결속 스크립트/직접 테스트/Inventory뿐이며 C++ 입력은 현재 manifest와 일치해야 한다. 실제 opt-in 검사는 새 결과 결속과 CLI 설치/Freeze, 누락·변조·구버전·불완전 스키마 거부를 포함한다. Supervisor도 동일 환경을 그대로 소비한다.
- EP1 State 선택 분기는 `ep1-product-review-result-v1`의 외부 기대 SHA → build-binding/실제 HTTP execution/report/Freshness artifact를 인증한다. Review 차단·Build·검색 오류/Timeout·Cleanup·Source 시작/종료 불일치와 하위 증거 누락/변조를 거부한다. 검증 당시 403개 제품 입력은 현재 HEAD blob 및 Worktree와 모두 대조하고 실제 TU 의존성 범위를 확인한다. Manifest 밖 SentencePiece 헤더/정적 라이브러리는 기존 고정 Model 준비 기록의 SHA에 결속한다. 기존 고정 Smoke의 Model/동적 라이브러리/Helper 및 Writer 입력 적격성은 유지한다. 격리 사본의 오류 회귀와 실제 opt-in `--binding`·Helper 설치/Freeze를 구분하며 기존 스키마·기본 모드·State45 2700/2880초·Gate는 불변이다. 제품/HTTP 실행 없는 사전 결속은 State45 PASS가 아니다. 기존 20초 CLI 경계는 status/signal/error/elapsed를 함께 보존한다. Freshness의 동일 호출에서 이미 검증한 전체 입력 집합을 받아 두 번째 depfile 순회만 제거하며 Graph·Target·SHA 검사와 기본 CLI 출력은 유지한다. 직접 Freshness 회귀는 정확한 입력 집합, 새 TU 의존성 포함, 호출 사이 파일 변경 거부 및 실패 시 입력 집합 미게시를 확인한다.
- 집중 검사: `node --test scripts/internal/recording_state_input_profile.test.mjs`. 기본 입력·mode·SHA/크기 오류·Review 의미·2700/2880초·Quota/예약/Capacity·clean-source guard를 검사한다. `MEDIA_SERVER_STATE_BINDING_TEST=1`과 위 실행 입력 환경변수로 같은 명령을 실행하면 보존 증거 전체와 stale/missing/잘못된 자산의 거부, 기존 Helper byte-identical 복사를 검사한다. 미선택은 SKIP, 선택 후 누락/오류는 FAIL이다. 제품/HTTP/미디어 생성은 하지 않는다.
- 실제 실행: 위5개 환경변수로 `python3 -B scripts/internal/run_v450_recording_a_mixed.py --state-diagnostic /private/tmp/media-server-<owned-parent>/new-run`. clean commit 이후 기존 Supervisor·Wrapper·Driver를 사용하며 State 관측2700초/전체2880초, 양 채널108MiB/예약64MiB, 자연 삭제와 삭제 후 관측, Search p95≤2000ms/max≤5000ms, 동일 OS identity의 Memory/Resource/FD/Workspace, Catalog/Journal/History 및 정상 종료·Finalization을 확인한다. Restart/복제 Store Recovery는 실행하지 않으므로 미검증이다. State45와 Memory P0는 별도 판정한다. 안정화 focused와 승인된45분 제품 영역이며120분·실제 UI는 비대상이다.


### STATE45-OWNER-01 — 기존 Native History/Retention 소유권 진단

- `recording_generation_request_proof_smoke.cpp`의 기존 fixture·Retention/Visual prepared·Hold/Pin·삭제·Checkpoint·FD 반환 검사를 재사용한다. `MEDIA_SERVER_RECORDING_GENERATION_TESTING=1`과 `RECORDING_HISTORY_OWNER_DIAGNOSTIC=1`을 함께 지정한 단기 Native 빌드만 HistoryIndex create/copy/close의 호출 위치·객체 식별·원본 연결·device/inode·logical/allocated bytes를 기록한다. 기본 빌드에는 진단 callback/추가 인자가 없다.
- 기존 SharedDecode fixture에 16/64/256개 행을 누적하고 한 key 조회의 전체 clone 크기, clone 해제 후 FD 반환을 대조한다. Retention reader를 기존 barrier에서 보유/해제하는 경계에서는 동일 프로세스의 기존 `recording_process_metrics.cpp`와 소유 파일 합계를 대조한다. 기록된 peak는 순차 이벤트 표본의 최대이며 순간 peak가 아니다. raw pointer/FD 식별은 객체 참조 수명을 연장하지 않는다.
- 정상 원본/고정 cut 정합성·변경 재검증·보호·실제 unlink·오류 전파·FD 반환 assertion은 유지한다. 내부 단기 진단 영역이며 새 Runner/제품 기능·Quota/Retention/Search 의미 변경이 없다. State45의 과거 8개 FD 귀속, 244502528B 재현, 45분 bounded 안정성·Memory P0·UI/120분은 이 검사로 입증하지 않는다.


### STATE45-SELECTIVE-CUT-01 — Retention/Visual 고정 History 선택 복사

- 선택 사본 수집 및 현재성 재검증은 원본의 노드와 값을 매번 읽어 SHA-256을 계산한다. OpenSSL 3에서는 동기 순회 중 같은 스레드의 연산 공간을 재사용한다. 기존 직접 경로와 봉합된 바이트, 손상 거부, FD 반환 및 5초 검색 계약을 확인한다.

- 비공개 선택 사본의 연속 쓰기는 기존 Scratch 소유자에게 예약한 32KiB 버퍼로 묶는다. 예약이 불가능할 때의 직접 쓰기와 봉합된 파일 전체가 같아야 한다. 다중 flush·마지막 부분 쓰기 실패·소유 RAM 반환은 기존 request-proof Native에서 확인한다. 원본 인증·현재 cut·Reader·5초 검색 계약을 유지한다.

- 기존 request-proof Native의 Retention/Visual prepared cut·Writer/Search 진행·현재 변경 ID·Hold/Pin·삭제·Checkpoint/Generation·오류 반환 회귀를 유지한다. 고정 cut은 segment-v1/v2, state-v2, tombstone-v1/v2, retired-v2, media-path, deletion-reason의 metadata/chunk/count를 포함하며, 현재 보호·예약·원본 인증/재검증은 기존 Catalog 경로를 따른다. 일반 CloneFrom·Generation export는 전체 복사를 유지한다.
- 혼합 namespace의 16/64/256 observation 누적 입력으로 전체/선택 copy의 실제 할당 block을 비교한다. 필요한 8개 namespace와 제외 10개를 독립 기대값으로 대조하고, 제외 데이터 변경·손상, 미지 namespace, 부분 쓰기, 자원 부족에서 조용한 누락/성공·FD/Owner 누수가 없는지 검사한다. 선택 cut의 제외 namespace 접근은 명시적으로 거부한다.
- 기존 진단 callback 및 prepared barrier를 재사용한다. `RECORDING_RETENTION_FULL_COPY_BASELINE=1`은 `MEDIA_SERVER_RECORDING_GENERATION_TESTING=1` 빌드에서만 Retention 원래 전체 복사를 선택하는 A/B 대조다. 새 256행 Checkpoint fixture만 입력용 ID 한도512(기존 사례100 불변)를 사용한다. 동일 fixture의 Checkpoint와 보유 cut 중첩 이벤트에서 파일별 logical/allocated, 실제 동시 합계 표본 peak, create/copy/close 시각을 대조한다. 부분 최대값 합산이나 State45 외삽은 하지 않는다. stdin은 `/dev/null`로 연결한다.
- `verify_recording_generation_request_proof.sh`의 sources/flags를 재사용하여 진단 활성 A/B와 비활성 기본 Native를 `-Wall -Wextra -Werror`로 빌드/실행한다. 이 검사는 안정화 내부 Native 영역이며 30분·State45·120분·제품 UI·Memory P0 PASS를 대신하지 않는다. 이전 증거와 실패 Workspace는 변경하지 않는다.


### STATE45-SELECTIVE-EXCEPTION-01 — 선택 복사 consumer 예외와 원본 오류 분리

- 기존 request-proof와 copy-step fault hook을 재사용한다. 첫 선택 행 전/후 `bad_alloc`, 세 행 작성 뒤 일반/resource/non-standard consumer 예외는 Clone/Retention 실패로 전달하고 원본 Healthy·Catalog cut·Generation 권위를 유지해야 한다. 실패 원문, FD·allocated bytes·Scratch disk/fd/ram·Owner charge 반환과 이후 동일 Retention/Visual 결과, Search·durable order·Checkpoint 성공을 검사한다.
- 원본 value 인증 손상·truncate·순회 도중 실제 short read·Unknown namespace는 계속 거부하며 원본/Catalog/Generation의 기존 poison 계약을 유지한다. `Visit`의 전역 오류 정책은 바꾸지 않는다. 앞선 부분 pwrite·자원 부족·namespace·보호·Generation 회귀도 유지한다.
- 기존 실패 Native 변형을 먼저 재검증하고, 동일 빌드 설정으로 진단 활성 request-proof와 비활성 기본 구성을 실행한다. 안정화 내부 Native 영역이며 State45·Search 성능·Memory P0·장시간/UI 검증은 포함하지 않는다. 정상 복사·인증 알고리즘은 같으므로 기존 규모별 성능 증거는 그대로 보존한다.


### STATE45-SEARCH-SOURCE-01 — Retention 변경 중 Structured Source 재시도·소유권 진단

- MEDIA-012 내부 Native 안정화 범위. 기존 `recording_search_retry_smoke.cpp`의 실제 managed Writer/Generation fixture에서 삭제 pending·retired·Checkpoint 뒤 전체 현재 raw 인증 수와 독립 full capture의 모든 필드·멤버십을 대조한다. 삭제 mapping은 재등장하지 않고 이전 Source는 불변이며 기존 strict fallback·capacity/손상/currentness 검사를 유지한다.
- 별도 Residency 두 개에서 optional projection sharing ON/OFF의 Source를 실제 교체·해제한 뒤 총 보유량·최고 예약량·마지막 반환을 대조한다. 공유 블록에 삭제 문서가 남는 비용과 새 모델만의 할당 절감을 구분한다. 현재 제품은 append-only sharing eligibility를 유지하며 Retention 공유 확대를 활성화하지 않는다.
- delta 비활성 baseline에서 기존 capture hook마다 실제 `RequestDeletion`을 진행하면 최근 시간 범위·`includeUnplaced=true`의 실제 application 요청은 정확히3회 시도 뒤503으로 거부되어야 한다. 변경이 멎은 뒤 같은 채널 동시 요청2개는 성공하며 service 파괴 후 Source/snapshot/request 예약이 반환되어야 한다. 이는 기존 실패 조건 재현과 stale 성공 방지이며 baseline 자체는 503 개선 PASS가 아니다.
- Source/scope/retry/generation/concurrent/playback 및 기존 Retention/Visual 검사를 재사용한다. 문서 재생성 감소를 Capture·Build·HTTP 재시도 감소로 계산하지 않는다. 단기 결과는 State45의503 해소·p95·Workspace·Memory P0·장시간/UI 검증을 대체하지 않는다.

### STATE45-SEARCH-DELTA-01 — 인증된 Retention 변경의 비공유 Capture 반영

- 잠금 밖 적용과 겹친 같은 채널의 삭제 완료는 한 번의 추가 cut에서 현재 영수증과 연속 revision을 검증한다. 전체 구간 32개 고유 대상 상한, 혼합 변경 거부, 최종 현재성·게시 검사와 3회 요청 한도를 유지한다. 실제 pending→완료 사본을 독립 전체 Capture와 대조한다.
- Retention의 인증된 선택 사본은 원본 잠금 아래 준비하고 변경 추적을 등록한 뒤 사본만 봉합한다. 동시에 확정된 Writer와 기존 Reader, 부분 쓰기·원본 손상 및 소유 자원 반환을 기존 request-proof 검증으로 확인한다.

- 기존 고정1024 invalidation 항목의 문자열 공간에 channel·segment ID가 함께 들어가는 V2 삭제 대기/완료만 표시한다. 추가 영속 로그·공유 블록은 만들지 않는다. 동일 Generation Catalog instance, 완전한 revision coverage, 최대32개 대상, 인증된 현재 state/tombstone/retired와 일치하는 비공유 recordings-only 전체 배치만 전진한다. 비지원/혼합 변경·floor 유실·긴 ID·관측·shared/빈 delta 배치는 기존 재수집/실패를 유지한다. 전체 최초 raw 인증과 Build 이후·Playback 현재성 검사는 불변이다.
- 기존 실제 Writer/Retention retry fixture의 baseline arm은 Capture3/rebuild2/Build0/503 assertion을 보존한다. delta arm은 같은 매-Capture 삭제 경쟁에서 Capture2/rebuild1/Build1/200과 독립 최신 전체 Search의 items/count/query 일치를 요구한다. 예상 RED는 제품 delta 미구현일 때 이 두 번째 arm의 개선 assertion이다. 반복 삭제 완료·Checkpoint·동시2요청·corruption/authority·부분 적용 예외·자원 부족·변경 이력 한계의 거부 및 마지막 예약/FD 반환을 직접 대조한다.
- 문서 수정/제거·정확한 vector 압축은 Catalog 잠금 밖에서 수행하며 기존 Capture 예산에 두 buffer를 계상한다. 이전 불변 Source·Reader는 유지하고 제거 payload를 새 공유 블록에 붙잡아 두지 않는다. 기존 Source/Scope/Generation/Playback/Retention/Visual Native와 `-Wall -Wextra -Werror`, 제품 구문·diff 검사를 재사용한다. 안정화 Native 범위이며 State45·S03·UI·120분·Memory P0의 PASS를 대체하지 않는다.
- 최종 경계 회귀: 실제 Writer의 31·32개 변경은 최신 전체 재수집과 같아야 하며 33개·긴 ID는 거부한다. 동일 Segment의 실제 durable 상태 mutation 1,024개는 중복 집계 후 허용하고 1,025개로 필요한 revision이 덮어써지면 거부한다. 잠금 밖 Delta 적용 도중 실제 Writer 재진입은 완료되되, 변경된 revision의 부분 결과는 Build 전에 거부하고 기존 Source·Owner를 보존한다.

### STATE45-CAPTURE-REUSE-01 — Build 이후 요청 내 인증된 Span 재사용

- 내부 Native 안정화 범위. 기존 Search retry의 실제 Writer/Generation·밀도1070행/41310 Mapping fixture를 재사용한다. 예상 RED는 공유 모델 Build 중 Writer 확정 뒤 미게시 재시도 배치의 인증된 SegmentSpan이 사라지는 assertion이다. 게시된 Source를 변경하지 않고, 기존 Capture 참조 배열·예약 안에서 Span prefix 위치를 복원하는 후보를 검증한다.
- 현재 전체 Raw 인증, Catalog instance·scope·owner·한도, digest/size·Segment ID·Lifecycle·현재 revision 검사는 유지한다. pre/post-Build의 digest/size/range·Lifecycle·scope/owner·capacity·consumer 예외와 Retention/tombstone/retired·Generation 회귀는 strict oracle 및 자원 반환을 대조한다. 새로운 Cache·Raw 사본·장기 소유권·예약 한도는 도입하지 않는다.
- 기존 밀도 fixture의 최초 Capture와 Writer 확정 후 Refresh2/3을 별도 측정한다. 동일 Native fixture에 수정 전·후 Reader를 결합해 Decode·Mapping 처리, Capture/Raw/잠금 밖·Catalog/History 시간과 Owner/Scratch/FD를 비교한다. 기존 재사용 toggle의 A/B 및 Structured2·Visual/Writer 중첩 검사도 유지한다. 제품 전체 Build·State45·S03·UI·Memory P0 PASS로 확대하지 않는다.
- `MEDIA_SERVER_NATIVE_CAPTURE_RETRY_ONLY=1`은 같은 density 입력의 후속 Refresh2/3을 모델 기동 전에 실행하는 focused Native 부분집합이다. 기존 혼합12요청·180초 감독 검사는 이 변수를 사용하지 않고 별도로 판정한다. 기존 전체 검사에 새 사례를 덧붙여 한도를 초과한 실행은 실패로 보존하며, 한도 상향이나 기존 assertion 생략으로 합격시키지 않는다.

### STATE45-COLD-CAPTURE-01 — 최초 Decode 준비 비용

- 기존 1070행·41310 Mapping Native density와 `MEDIA_SERVER_NATIVE_CAPTURE_RETRY_ONLY=1` 부분집합에서 Cold(Decode cache miss)·Warm(hit)·Writer 후 Refresh2/3을 구분한다. Native 전용 숫자 계측은 JSON 해석(내부 Mapping 변환 포함), 도메인 검증(내부 정규 직렬화 포함), Mapping 수와 Decode 입력 bytes를 대조한다. 중첩 시간을 합산하지 않으며 최초 Fixture·모델 준비 시간은 Capture에 포함하지 않는다.
- 비용이 확인된 국소 연산 하나만 수정하고 동일 입력 A/B·B/A, 정규 바이트·Strict parser·오류 출력 불변·Search/Retry·Visual 동시성·자원 반환을 기존 검사로 검증한다. 인증·Lifecycle·Revision·Lock·예약 한도는 유지한다. 이 Native 결과는 실제 HTTP·State45·Memory P0 PASS가 아니다.
- ObjectArray DTO parser의 평문 문자열 복사 후보는 일반 JSON 경로와 escape/control/Unicode 검사 불변을 요구한다. `recording_segment_parse_smoke`에서 빈 문자열·SSO 경계·4096바이트·평문/escape 교차·잘못된 control/surrogate/escape·consumer 거부/예외를 확인한다. Parser 미분류 시간과 중첩된 문자열 시간을 별도로 보고하고, 개선 근거가 부족한 후보는 제품 경로에 채택하지 않는다.
- `MEDIA_SERVER_NATIVE_JSON_COST=1`은 Native에서만 중복 key 집합 삽입(해시·비교·할당 포함), 멤버 구성/삽입(raw 복사·vector 성장 포함), 숫자 문법 검사 및 key 문자열 시간을 집계한다. Key 문자열은 전체 문자열 시간에 포함되며 DTO 변환은 JSON 시간에 포함된다. Object/멤버/숫자/문자열 수, raw·key 논리 복사 bytes, vector 성장·이동 원소 수·새 capacity bytes, hash bucket 성장·새 capacity bytes를 같은 Cold 구간에서 대조한다. 이는 malloc 전체 횟수·실제 할당 bytes·독립 allocator 시간이 아니다. 계측 on/off 비용을 구분하고 후보가 있을 때만 동일 Fixture의 A/B·B/A 및 기존 canonical/오류 회귀를 실행한다. 제품 비활성 빌드에는 이 계측이 포함되지 않는다.
- ObjectArray 임시 문서의 vector capacity 재사용 후보는 callback 이후 참조 보유 금지 계약 안에서만 평가한다. 각 행의 모든 값과 중복 key 집합은 폐기·재검증하며 첫 행 이후 더 작은 행·빈 행·다른 key 집합·동일 key 재사용·후기 중복 거부·두 번째 consumer의 `bad_alloc` 전파와 이후 정상 parse를 검증한다. 값/문서 공유 또는 장기 Cache는 추가하지 않는다.
- 최종 수명 경계는 512개 멤버의 Object 다음 작은 Object 64개에서 멤버 누적·이전 값 잔존이 없고 capacity가 최초 최대값을 넘지 않으며 consumer가 소유한 문자열 복사본이 보존되는지 기존 Parser smoke로 확인한다.


### SEARCH-PUBLICATION-VERTICAL-01 — 인증된 단일 bound Finalize 멤버십 게시

2026-10-29 승인 범위: recordings-only의 최초 전체 인증 모델 → 정상 bound Finalize 1건 → 기존 Source 슬롯의 새 불변 모델 → 동일 키 최초 검색. 현재 권한·삭제·Lifecycle·Authority·반환 미디어/Playback 증명은 유지한다. 게시 후 미접근 과거 Raw의 잠재 손상은 즉시 검출을 보장하지 않는 명시적 계약 변경이며 현재 전체 Raw 무결성으로 표시하지 않는다. 새 Background 검사기는 도입하지 않고 미실행 상태를 응답과 계약에 구분한다.

- 기존 retry/managed Writer Fixture와 Source·Playback·Concurrent 검사를 사용한다. 정상 신규 멤버십/Mapping·정렬/건수/includeUnplaced는 독립 strict Capture 결과와 대조하고 이전 Snapshot 불변, 현재 권한/미디어 거부를 확인한다.
- 단일 인증 변경의 누락·중복·역순/다중 변경, Instance/Owner·삭제·상태·손상·Authority·Stop·Restart는 증분 게시를 거부하거나 기존 strict 경로로 돌아간다. Writer durable 적용 실패를 정상 검색 성공으로 바꾸지 않는다. bad_alloc·consumer 실패·admission 거부·부분 게시에서 이전 모델 불변과 Owner/Scratch/FD 반환을 확인한다.
- 기존 링의 new_bound_segment는 증명이 아니다. 별도 bounded 단일 receipt는 성공한 Catalog 적용에 결속하며 미지원 mutation·실패는 연속성 자격을 무효화한다. 새 영구 Journal·History COW·모델 Session·Worker·Queue 없음.
- 기존 Generation apply fault를 Search Native 빌드에서도 사용해 실제 Writer의 durable 완료 후 적용 실패를 주입한다. Authority 상실 뒤 이전 모델을 성공으로 게시하지 않고 Finish 및 Owner/Scratch/FD 반환을 확인한다. 기본 제품 빌드에는 이 fault 분기가 없다.
- 개발 비교는 같은 Fixture의 strict/후보 A/B·B/A, 최초 모델과 Append 갱신을 구분한다. 과거 Raw 방문/해시/Decode·Refresh/Preparation/요청/Writer 시간, 게시 지연·CPU·Owner/RSS/Scratch/FD/Anonymous/Workspace 및 반환을 가능한 계측 범위에서 명시한다. 원본 행 순회 감소만으로 시스템 성능 개선이라 하지 않는다. 공식 p95/Timeout·자원 상한은 불변이며 HTTP/State45·장시간은 미실행이다.
- strict 대조군은 단일 Writer 확정 뒤 과거 행을 포함한 전체 방문, 후보는 `publication reads only the new raw row`를 각각 기대한다. 동일 입력의 독립 결과와 비교하며 빌드/환경 실패를 예상 RED로 취급하지 않는다.
- cold row의 불변 소유권 아래 Catalog 잠금 밖에서 문서 참조를 준비한다. 기존 outside-cut hook에서 실제 Writer를 완료시켜 오래된 게시 거부와 strict 재시도를 결정적으로 확인한다. 새 Thread/Queue나 sleep 기반 경쟁은 만들지 않는다.


### 격리 Native Prototype: Bounded Multi-Finalize (R184)

원본 저장소에 반영하지 않는 2026-10-29 격리 후보 정의. 기존 R183 단일 Receipt 결과를
이번 결과로 대체하지 않는다. 내부 기능으로 UI 대상 없음. 아래 Native만 이번 승인 범위이며
30분/120분/실제 UI/HTTP/State45는 미실행·별도 gate다.

| ID | 경로/동작 | 정상·오류·경계 기대값 |
| --- | --- | --- |
| R184-C01 | Catalog durable bound Finalize → Receipt → Capture → Publish | 1건/동일 채널 복수/2채널 교차/여러 epoch가 정확한 strict oracle과 일치. 신규 Raw/Binding 재인증, 이전 모델·snapshot 불변 |
| R184-C02 | Receipt coverage/Barrier | 중간 누락·중복·역순·epoch/ordinal 오류·TTL·64 경계/65 overflow·32 Raw 한도 초과는 strict fallback. durable 후 receipt 기록 누락은 Writer 성공과 strict를 함께 보장 |
| R184-C03 | 지원 외 mutation | observation/lifecycle/retention/delete/recovery/restart/authority 변경은 strict 또는 명확한 거부. source 권한·미디어·신규 Raw/Binding 손상 거부 유지 |
| R184-C04 | Capture/Publish 경쟁 | 준비 중 선택 채널 변경·Stop은 stale 게시 거부; 다른 채널 정상 Finalize는 전체 tail 인증 이후만 게시. 게시 직후 변경은 다음 조회에 반영 |
| R184-C05 | Native Search service/수명 | 같은 키 pair는 1 build+reuse; 다른 키 동시 검색의 scope 분리. 예외/overflow/정상 종료 후 Owner/Hold/scratch 반환, snapshot 이전 generation 보호 |
| R184-C06 | 기존 Native 회귀 | Retry/Source/Playback/Concurrent의 독립 기대값 유지. focused subset을 중복 집계하지 않음 |
| R184-P01 | strict vs multi (정합성 통과 이후) | 동일 바이너리 A/B/B/A, 192 및 ≥1200 Raw, 단일/복수/교차·같은 키 pair·미지원/overflow. 선택/이유/Raw/Decode/Refresh/Preparation/BuildShared/전체 service/Writer/Owner를 관측. 소표본 p95 및 제품 성능 주장 금지 |

고정 제한: 64 receipts, 요청 신규 Raw 32, monotonic 유효기간 60초. 실제 ABI sizeof와
전체 고정 저장소 bytes는 Native 출력으로 기록한다. receipt가 과거 DTO/Raw/model을 보유하지
않고 기존 Owner에 계상된다. 모델·snapshot 상한은 기존 계약 유지. 안전성 실패 시 원인/증거만
보존하며 추가 구현·성능 실행을 중단한다.


### R184-PRODUCT 제한 실제 HTTP Smoke (격리 검증 사본 전용)

R184-H01 제품 기본 CMake Build/Link와 정상 startup/listener/authenticated Structured/Visual/Playback/integrity/invalid query.
R184-H02 실제 2채널 2초 Writer의 검색 사이 복수 Finalize, 같은 키 pair, 배경 Visual 색인 공존: 중복·누락 없는 최신 결과와 bounded receipt 진단 대조.
R184-H03 실제 가능한 lifecycle/deletion/TTL/restart barrier는 strict 또는 계약상 거부; 32/64/overflow 오류주입은 기존 Native 증거를 재사용하고 HTTP 미실행을 구분.
R184-H04 owner 사용자와 무권한 접근, media integrity, 이전 snapshot 보호; 인증 우회 금지.
R184-H05 정확한 PID SIGTERM grace5초 및 owner/scratch/FD 관측; 단기 종료는 Shutdown P0 해결 아님.
안정화 영역의 짧은 HTTP 검사이며 30분/120분/실제 UI/공식 State45는 미실행이다. 실제 실행한 범위만 PASS로 기록한다.


### R184-B01~B05 — Multi-Finalize product smoke blocker resolution

격리 검증 사본 전용. 기존 authenticated mixed fixture의 명시 opt-in 집중 분기이며 원 mixed/State45 suite를 대체하지 않는다.
- B01 재시작 전/후 admin200, 유효 scoped operator403, viewer403, anonymous401; 이전 쿠키는 재시작 후401. 실제 status/body/안전한 headers를 assertion 전에 기록하고 request ID로 서버 auth/scope 판정과 결속한다.
- B02 두 Writer의 초기 Strict→복수 Finalize→같은 키 pair200, 전체 cursor 중복/누락 없음, 정지 후 durable journal observer와 정확한 Segment 집합 대조.
- B03 활성9101 정상 quota64MiB+64KiB Retention, 기존 예약64MiB 유지; journal pending→deleted와 media404,9201survivor206, 최신 Structured/Visual 제외, 기존 snapshot의 삭제대상playable=false, 신규 Finalize와 재시작후삭제 지속. 명시 Segment Delete API는 없음/미실행을 구분한다.
- B04 매 제품 프로세스에서 명시 Visual 요청200과 실제 ONNX text inference; 최초 Writer background image decode/preprocess/image inference, source/currentness/response 진단 및 flush를 기존4096행/4MiB한도 안에서 확인. 누락/손실은 FAIL 유지.
- B05 SIGTERM grace5초, Admission Close/Drain 관측, 정상exit/ports/Owner/Scratch/Model 반환. 공식 Shutdown P0, Memory P0, State45,30분/120분/UI는 별도.

### MEDIA-012-MULTIFINALIZE-CLEAN-BINDING — 격리 Clean HEAD 및 증거 결속

기존 State45 2700/2880초·Quota108MiB·예약64MiB·자연삭제·p95≤2000/max≤5000·오류0·5초 grace는 불변이다. 이번에는 공식 실행0회이며 안정화 Native/짧은 제품/실행 전 결속만 수행한다.
- 정상: 기존 Native/Smoke/Shutdown의 불변 manifest·patch·실행 provenance를 현재 HEAD 제품 바이트에 연결한다. 과거 실행 HEAD는 재작성하지 않는다. 새 build freshness·모델/동적 라이브러리/helper와 실제 TU coverage를 검사한다.
- 거부: dirty/staged/untracked, HEAD·제품 바이트·manifest SHA 불일치, 필수 evidence 누락/변조, 타 후보 혼용, patch 변조, 미지원 schema. 기존 legacy schema 거부/수용 회귀를 유지한다.
- 종료 진단: stop 모드는 SIGTERM 이전 bounded counter/시각만 유지하고 record 예산2048행은 수신 뒤 사용한다. signal-safe 수신 및 supervisor 전송, Stop/join/EOS, 활성4종, scope 시작시각·반환, owner/model/snapshot은 기존 경로에서 관측한다. SIGKILL 전 원출력 write, 3초 정체 시 제한된 외부 stack; grace 연장 없음. Native 고빈도 사전 scope에서 로그예산 미소진·handler·처리비용 확인, 실제 짧은 제품 종료 확인.
- 장시간 성능/삭제/자원 수렴은 RUN_TIME_ONLY이며 사전 PASS로 대체하지 않는다.

### R184-RQ — State45 재자격검증 제안 v1 (공식 정책 미채택)

`recording_state_requalification.py --prototype`는 공식 binding/State45 경로에서 호출하지 않는다.
과거 고정 SHA 계약과 기존 실패는 그대로 유지하며 아래 판정은 State45 PASS가 아니다.
- RQ01: Clean HEAD 전체 tracked source·binary/runtime/freshness·입력·모델의 실제 SHA 및 실행 ID 결속. Dirty/staged/HEAD/source/model/input 변조·Schema 불일치는 거부.
- RQ02: `collect_state_writer_requalification.py`가 사전 Plan, 134초 실제 2채널 2초 Writer, 채널당 정상 Segment 최소65개, 평균51200..61440B·전체 최대71237B, Raw/Binding chain·파일 SHA/크기·unmapped/partial 0, 복사본 실제 Catalog 복구·media resolve, 5초 정상 종료·owner 반환을 검증한다. 초기·오류 원출력은 보존한다. 최대180초, RSS4GiB/Workspace448MiB/로그4MiB. 과거 Plan/Review와 동일하다고 주장하지 않는다.
- RQ03: 현재 HEAD 실제 blocker Smoke의 인증·권한·검색·Playback·재시작·삭제 결과 및 원출력 결속. Smoke 누락/실패/다른 HEAD 혼용은 거부. 단기 강제 용량 삭제는 공식 자연 Retention을 대신하지 않는다.
- RQ04: 실제 자료 종단 Positive와 별도 합성 결속기 테스트를 구분한다. Plan 누락/변조, Writer 실패, 다른 실행/Source, 입력/모델 변조, Native/Shutdown 증거 누락을 거부한다. 합성 단위 검사는 제품 증거로 등록하지 않는다.
- 네 검증 영역: 단기 도구/실제 Writer/Smoke 범위만 해당. 30분·120분·실제 UI는 미실행. 모든 기존 성능·자원·Retention·종료 Gate와64/32/60초를 유지한다.
- 승인 대상: 과거 특정 실행 SHA 요구를 현재 HEAD의 새 실행 원출력 결속으로 대체할지, 새 Writer 샘플 최소값·범위 판정, Native/Shutdown lineage 검토 방법. Prototype의 `stateReady=false`를 승인 없이 변경하지 않는다.

### R184-RQ2 — 승인된 격리 State45 v2 자격검증

2026-10-30 사용자 승인 범위는 격리 Clone만이다. 원본 반영/Push/Release 승인이 아니다.
기본 v1 고정 SHA 계약은 그대로이며 `MEDIA_SERVER_STATE_CONTRACT=v2`와 외부 bundle SHA를 모두 지정해야 신규 경로에 진입한다. v1/v2 환경 혼용·미지원 버전은 거부한다.
- Q201 Writer: 사전 Plan의 정상 Segment 최소65개/채널을 유지한다. 제안64개보다 하나 더 많은 정상 Finalize로 Receipt64 경계를 넘는 유한 표본을 확보한다. 실제 검색의 overflow/인과 검증은 별도 Native·Smoke다. 과거 관측66/67을 합격선으로 사용하지 않는다. 2채널·2초·평균51200..61440B·전체최대71237B 및 quota/reservation은 유지한다.
- Q202 전체 Finalize=정상+Stop tail. 모든 Raw/Binding 원출력을 별도 rows/file SHA·Catalog 크기/PTS/order와 대조하고 모든 미디어를 ffprobe decode/count한다. 비정상 길이 행은 채널당 마지막1개만 허용하며 SIGTERM 시각±기존5초 종료 경계의 확정이어야 한다. 제외된 실패/누락·중복ID/파일·계수 불일치 거부. 실제 Catalog 복사본 Recover/ResolveMedia, 원본 partial/unmapped0 및 owner 반환을 요구한다.
- Q203 Smoke: assertion 개수 대신 startup, Structured·실제 ONNX/SigLIP2 Visual, 시작/재시작 owner/operator/viewer/anonymous, Playback206/404/401, 정확한 Raw membership, 복수 Finalize pair, Fast/Strict 관측, Retention 삭제 후 최신·이전 snapshot·재시작 정합성, 3개 정상 Stop≤5초·공통 owner0을 요구한다. 별도 Segment DELETE API는 없으며 작은 용량으로 유도한 정상 Retention 검증이다. 공식 자연 Retention을 대체하지 않는다.
- Q204 Source·Binary·Runtime·모델3파일/ONNX library·실제입력·설정/Fixture·서로 다른 qualification/Writer/Smoke UUID를 결속한다. 현재 Build freshness를 다시 확인하며 현재 HEAD에서 생성한 Helper receipt/4파일을 설치한다. Native/Shutdown 원본 anchor와 제품 C++ 바이트 동일성은 기존 증거 범위로 유지한다.
- Q205 Negative: dirty/staged/HEAD/source/binary, Plan·Review 누락/변조/실패, Raw/Finalize/Segment 계수, 입력·모델 SHA, Smoke 누락/실패/기능 범위 누락, 다른 run/HEAD 혼용, Manifest 변조, unsupported schema, 중복UUID, v1/v2 혼용. 합성 단위 검사와 실제 자료 종단 거부를 구분한다. v1 실제 과거 증거 누락 FAIL은 숨기지 않는다.
- Q206 공식 CLI 종단 PASS → helper 설치/입력검증/고정파일 freeze → source clean/current build/자원/독립포트/기존진단 preflight 뒤 단회 State45. 2700/2880초, p95≤2000/max≤5000, Timeout/오류0, 2채널·자연삭제·자원·5초종료 및64/32/60초 불변. 장시간 상세 trace의 기존 선택/128행 cap을 유지하며 부분 관측 Fast Path 비율을 전체 선택률로 확대하지 않는다.
- 네 영역: 내부 단기 qualification과 명시 승인45분 State45만 해당. 120분·실제 UI·Release는 미승인/미실행이다.

R190-STOP-B (격리 후보, 정책 B; 내부 API, UI/30분/120분/공식 State45 미실행): Writer actual GST_FLOW_OK 수락과 Queue enqueue/dequeue/admission을 구별한다. cutoff 뒤 Queue admission 거부, 기존 Queue256 drain, 미수락 취소/overflow 별도 계상. 기존 worker에서 drain 뒤 Writer Stop/EOS 순서, StopContext 하나의 monotonic deadline, 중복 Stop/두채널 선형화, 실제 Join 이전 owner 유지. Native 정상38 AU30fps binding/decode38, 두채널/한채널 지속; Queue255/256/257·callback latch·cutoff·dequeue race·예외. cooperative pre-accept 취소는 실제 callback/worker Join 뒤 부분 완료; accepted Writer5050ms 및 Catalog5000ms stall은 DeadlineUnconfirmed와 live owner를 확인 후 latch 해제/사후 Join(5초 PASS 아님). ready 전 실패는 복구 불가, ready 후 동일ID/hash/38 frame 복구, commit 후 clear 실패는 예약 release 정확히1번/중복 durable 없음. 예약 결과통지와 release/실패보존을 구별하고 예외·중복 Stop 누락/이중반환을 거부. Supervisor/application은 실패를 inactive/exit0로 숨기지 않음. 영향 Recorder/SharedStream/Writer/Catalog/History/Recovery/Retention/RequestProof/Playback/Retry/Concurrent/Multi-Finalize/Stop/Resource 회귀. Native 조건 충족 뒤 실제 GST/ONNX/SigLIP2 Build/Link 및 P1 대비 동일설정 HTTP 두채널·Structured9101/Visual/Writer/Stop/Playback/Auth/Recovery, 실행당180초 이하·시나리오별 최대2회. latency/owner/FD/memory/stop cancellation과 저장 frame 대조; 짧은 실행은 State45 자격 아님. 예상 오류 경계의 거부와 제품 실패를 별도 기록.

R190-COMPLETE-AFTER-EFFECT: Completion callback이 예약 반환 side effect 뒤 예외를 던진 rollover에서는 추가 admission/통지를 금지하고 Failed·예약 상태 미확인을 유지한다. actual38 AU/30fps, segment100ms/key10으로 두번째 admission 시도를 강제한다. 수정 전 예상 RED는 admission>1로 exit42, 수정 후 기대는 admission1/completion1 및 duplicate Stop 추가통지0이다. Native 한정이며 제품 실행 성공으로 대체하지 않는다.

R191-STOP-LIFETIME (내부 API, P1/P2 최소 수정): 기존 R190 정책 B·Queue256·5초 단일 Deadline·durable 순서를 유지한다. 시작 실패/예외/acquire 실패/구독 전 취소에서 기존 map이 실제 callback/Join 및 terminal 결과를 보유한다. 정상, Start false, StopChannel/StopAll/삼자 경합, 두 채널 중 실패, callback 중 owner 제거 시도, ID 재사용 거부, 중복 Stop, Stop 예외, deadline 후 늦은 Join을 latch로 검증한다. 미완료는 unfinished1 이상·성공금지, 완료 뒤 callback/Writer 소멸·예약/lease 반환, 실패 ledger 유지가 기대값이다. 시간 조회는 정상/Stop 뒤/Stop 직전 동시/중복 Stop/생성 실패/조회 예외/서비스 파괴 경합을 검증하며 snapshot 읽기와 reset 수명 결속 및 종료 중 즉시 미확인을 요구한다. 기존14 Native/Queue12·38frame/Completion/ready Recovery/History/Multi-Finalize/Retention/Playback/Resource 영향 회귀 뒤 실제 GST/ONNX/SigLIP2 A/B·두채널·시작실패·HTTP·Tail·restart를 실행한다. 제품 실행당180초·조건별최대2회; State45/UI/30분/120분 미실행. 도구 차단은 미실행이며 PASS가 아니다.

R192-START-RETRY (내부 API, R191 후속): 시작 실패 terminal과 실제 Cleanup 완료를 구분한다. initialized/finish_complete/actual Join/owner 및 예약 반환·Writer/Drain/lease 해제·정상 Writer 종료·deadline 미실패·명시 Stop 없음만 Failed 재시작을 허용한다. 기존 service mu 아래 이전 ChannelState identity를 보유해 교체하며 동시 Start 하나만 등록한다. StopChannel 선택·재시도 교체는 같은 mu에서 선형화, StopAll closing은 영구 cutoff. 이전 Stop caller는 이전 state 결과를 보존하고 늦은 callback/WaitStop은 새 map을 변경하지 않는다. N1 실제 Supervisor ReconcileSource→실제 Source Start 실패/정상화/Packet/정상 Stop, N2 Cleanup 중 재시도 거부, N3 StopChannel/StopAll 교차·중복 Stop·재시작 금지, N4 이전 WaitStop과 새 시도 분리, N5 두 채널 정상 Packet, N6 중복 재시도·Source/Writer 단일 생성, N7 callback 자기 대기·owner, N8 조회/reset 수명. latch/조건변수로 결정, Native 정상화2회·StopChannel/StopAll 각2회·두채널1회·P1/P2 각각2회 상한. 영향 Conditional14/Queue12/기존13/Recovery3 suite는 최종 수정 뒤1회. Native 성공 후 실제 GST/ONNX/SigLIP2 제품 Build/Link와 loopback Source 실패→정상화→기존 Supervisor 자동 재시도·실제 녹화/Frame·Raw/Binding/Playback/Auth/Structured/Visual/Stop 및 실패-Stop 경합을 각각최대2회/실행180초 내 검증한다. Grace5초 불변. Native/제품 단기 영역이며 State45/30분/120분/UI·독립 리뷰·Clean HEAD 통합은 미실행이다.

R192-FIXTURE-FINAL: 2026-10-31 후속 승인. 정상9201과 실패/재시도9101은 서로 다른 Source 진입 Gate를 사용한다. Source.Start 호출 이전 Session map 등록과 Gate mutex/cv acquire로 조회의 happens-before를 보장한다. 실제 Source Start 반환 성공/Packet 처리는 등록과 별도 검사한다. 수정된 두채널 추가1회, PASS 후 P1/P2·기존 회귀 각그룹1회, Native 전체 PASS 뒤 제품 자동재시작/시작실패-Stop 각1회·180초·Grace5초. 제품 C++ 수정 금지, 이전 실패 보존.


### Recorder 후속 결속 및 Mutex 수명 진단 (v2-recorder-1)

- V450-RECORDER-LINEAGE-01: 기존 v1 fixed 증거·v2 eb06321c 제품 guard 유지. 별도 명시 계약에서 공식 v2→Recorder 3Commit·독립 리뷰 patch·405 Source·Native 원출처·진단 한정 delta를 검증한다. 최종 Clean HEAD에서 Build/Writer65+tail/Smoke29를 새로 결속한다. dirty/staged/HEAD/제품/patch/native/Writer/Smoke/model/input/binary/누락/schema/계약 혼용은 거부한다. Native 단위 및 실제 CLI 반례와 실행 없는 Preflight; 공식45분·120분·UI는 미실행.
- V450-MUTEX-LIFETIME-01: 동시128 상한 유지,127/128·순차129회수·동시129명시loss·주소재사용 세대 분리·등록/회수 경쟁·collector 중 종료·다중thread·마지막flush·loss/parser거부·registry 반환을 검사한다. 제품 lock order와 Recorder 의미는 불변. 진단off/on 비용과 고정 메모리·행량·식별률 기록; 짧은 focused 검사이며 장시간 Gate 대체 금지.


### STATE45-RETENTION-PUBLICATION-01 — 다른 채널 Retention과 선택적 인증서 게시

- 정상 기대값: 9101/observations=false의 완전한 strict Capture/Build 뒤 9201의 실제 Retention Plan/Apply가 pending·unlink·retired를 완료해도 9101 Source currentness가 유지되면 결과는 독립 최신 전체 Capture와 같아야 한다. 전역 Receipt coverage가 무효면 optional certificate를 발급하지 않는다. 다음 strict Capture가 인증서를 다시 만든다.
- 오류·경계: 같은 9101 삭제는 기존 search-source-changed와 기존 output 보존을 유지한다. 삭제 mapping은 최신 모델에서 제외하고 기존 모델은 불변이다. 동일 키 동시2요청은 첫 Build barrier를 사용하며 인증되지 않은 결과·중복 Build·Owner 잔존을 검사한다. 기존 retry/publication fixture의 capacity·authority·손상·receipt 상한·Retention 회귀는 유지한다.
- 예상 RED: 기준 89108bd2에서는 `unrelated retention must not reject fully authenticated current requested scope`가 실패해야 한다. compile/environment 실패는 RED로 간주하지 않는다. Native `MEDIA_SERVER_RETENTION_PUBLICATION_ONLY=1` 경계와 제한된 제품 HTTP를 구분한다. State45·120분·UI·Release PASS는 주장하지 않는다.

### SEARCH-PREPARATION-RETENTION-RETRY-01

실제 Retention Plan/Apply 후 post-Build Finalize가 현재성을 거부하면 unpublished Capture의 유효 span만 유지한다. 다음 Capture는 현재 Raw digest/Lifecycle/Source/Owner를 재인증하고 재사용하며, strict oracle·삭제 제외·Snapshot 불변·Owner 반환을 확인한다. 상한 부족 시 optional span을 해제하고 기존 strict fallback을 유지한다. Native 정상/오류/경계 및 집중 Structured HTTP 대상, UI·장시간은 이 항목에서 미실행한다.


### V450-SEARCH-LINEAGE-01 — Search 결합 후보 후속 결속

- 내부 route: `recording_state_input_profile.mjs --binding`, 명시 계약 `v2-recorder-search-1`과 별도 Search bundle/외부 SHA. v1·v2·Recorder validator와 기존 Gate는 유지한다. UI/30분/120분/공식 State45는 이 기능에서 실행하지 않는다.
- 정상: 고정 이전 Recorder89108의 Clean Source와 기존 validator 전체 계보 검증, 독립 Search 리뷰 Manifest·Publication/Rebase Patch·406 제품 Source·단일 Search delta·최종 fixture 결속, 기존 Native93(69포함)/1250 원출력 exact 재사용을 검증한다. 최종 Clean HEAD의 새 Build/Writer65+tail/Smoke29/helper·입력·모델·UUID 및 검사기 SHA를 기존 공식 검사로 결속한다.
- 오류/경계: baseline·Publication만·Rebase만·다른 조합/제품 바이트·Patch·독립 리뷰·Native 혼용/누락, 이전 Recorder만으로 승인, 다른 HEAD Writer/Smoke·다른 Binary, dirty/staged·입력/모델·누락/schema·계약 혼용을 거부한다. 기존 Negative 범위와 Legacy 제품 guard를 유지한다. 합성 단위검사와 실제 bundle의 기대 거부를 구분하며 검사기 오류는 Negative PASS가 아니다.
- 기존 성능·Memory·Shutdown·자연 Retention 및 State45 FAIL/HOLD를 승격하지 않는다. 종단 결속 후 실행 없는 Preflight만 별도로 확인한다.

- V450-SEARCH-LINEAGE-01 배치 읽기 경계: Recorder 기존 모든 조건·이전 전체 Source 진입/종료 snapshot은 유지한다. 기준406개 Git blob을 단일 `cat-file --batch`로 읽고 개별 `git show` SHA256과 전수 동일해야 한다. Header/type/size/object identity/누락/중복/추가 바이트를 거부한다. 이는 20초 공식 CLI 예산을 유지하기 위한 검사기 내부 읽기 방식 변경이며 제품·한도·성능 Gate 변경이 아니다.


R144-BINDING-FIXTURE: 기존 Node 결속 전체 집합의 Clean/Dirty/Stage/HEAD/제품바이트/Manifest/Schema 거부를 유지한다. 각 Fixture의 checkout/index는 별도 파일이고 읽기 전용 Git object alternates만 공유하며, 소유한 임시 root를 각 테스트 뒤 반환한다. Memory 환경 설정은 기존 memoryObserve 또는 blockerMode에서만 attribution=1, 둘 다 false면 미설정이어야 한다. 기존 collector 오류·용량·stale 경계와 opt-in SKIP 의미는 유지한다. State45/Memory P0 합격과는 별도인 단기 도구 검증이다.


## G07-LP-CC03 정확한 역사 Finding 예외 사전등록

사용자의 명시 승인 계약 `4a771a8e66c2a8234985c44dcdd5448173b3be82034b7237009fc948d5b7e3ea`에 한정한다. 역사 원본3개는 바이트를 보존하고 CC01-0001/0002/0003/0105/0106만 조건부 처리한다. 일반 위반과 CC01-0578은 유지한다. 이 절은 정의이며 실행 결과는 별도 Evidence에 기록한다.

`node scripts/internal/recording_preserved_header.test.mjs`는 기존 PH01~PH15 assertion을 유지한다. `--exact-findings`는 아래29개를 추가 검증한다. 실제 verifier를 소유 fixture에서 실행하고 승인 원본은 읽기만 한다. P04/C02는 고정1280 원장에 실제 validator를 적용하는 VM 검사이고 C03은 독립 Source hash 진입조건 합성 검사다. 이들은 실제 G07 Runtime을 대체하지 않는다.

| 기능 ID | 입력·정상/오류/경계 기대값 | 안정화 | 30분 | 120분 | UI |
| --- | --- | --- | --- | --- | --- |
| CC02-P01 | 정확3개파일·전체hash·승인된5finding·신뢰된승인기록 → 5개만승인처리; 원시finding과적용목록보존 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-P02 | 동일fixture에일반Source의실제영문/헤더위반추가 → 5개승인처리되더라도일반위반Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-P03 | 기존exact6/marker2종과새5개병행 → 기존허용/거부계약유지; 새예외와중복적용0 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-P04 | 현재후보일반위반과별도Python과검출그대로존재 → 향후승인5개만처리될때잔여1275 FAIL; 전체PASS금지 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N01 | 승인파일한바이트변경 → hash불일치,새block예외0,원위반+binding error Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N02 | 동일파일명다른내용 → 전체hash불일치Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N03 | 동일bytes다른경로로이동 → 등록경로없음/새경로미등록; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N04 | 승인파일에새English주석추가 → hash불일치+원검사새finding; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N05 | 승인finding삭제후다른위반추가 → stale approved set/hash불일치; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N06 | 예외entry를다른file에복사 → 승인scope digest불일치; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N07 | 미등록역사파일헤더누락 → 기존FAIL,예외없음 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N08 | 일반Source를새예외대상으로변조 → 승인scope불일치/역사범위위반; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N09 | 다른일반file신규English주석 → 기존FAIL유지 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N10 | 다른file신규용도표식누락 → 기존FAIL유지 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N11 | approved=true/authority/ref위조 → 자기신고를승인으로인정하지않고신뢰된receipt/scope digest불일치; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N12 | metadata내용과그자체hash동시변경 → verifier고정anchor와불일치; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N13 | 지원하지않는policy/exception version → 정책오류,예외0,Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N14 | wrong originalFindingId 또는identity digest → 정확tuple/digest불일치; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N15 | findingtype header↔English변경 → 승인종류불일치; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N16 | 동일문구다른line또는문맥 → 위치/rawbytes/hash불일치; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N17 | 추가Header예외·6번째finding삽입 → 3파일5finding set/anchor불일치; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N18 | leaf/ancestor symlink, 경로이탈, 비정규경로 → identity검증거부; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N19 | 중복/누락entry·잘못된타입·unknown critical field → strict schema/set검증실패; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N20 | 승인record누락/철회/다른proposal digest → 예외비활성화,기존FAIL; Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N21 | 헤더를정상추가하여정책위반을없애려는보존file변경 → 바이트불변계약실패는독립적으로Exit1 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-N22 | 동일basename, 동일bytes의다른file → 원래3경로외에는예외없음; 해당finding FAIL | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-C01 | 검사대상집합과rawfinding전후비교 → 기존1586대상/확장자/exclude/원규칙유지; 승인5개이외finding완전동일 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-C02 | 예외오류중원래검사결과수집 → 유효정책하에서는fail-fast로다른finding소실금지; malformedJSON은명시정책오류로닫음 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |
| CC02-C03 | Source/Manifest admission에정책+verifier를동시변조한후제시 → 기존승인Source/packagehash불일치로진입차단; checker자체만으로이공격방어PASS주장금지 | 제품 없는 표적 | 비대체 | 비대체 | 비대상 |

모든필수 회귀 통과 후에만 고정 Node로 후보 `verify_code_comments.mjs` 전체검사를 최대1회 수행한다. 예상 Exit1과잔여1275는 전체PASS가 아니다. 실제Finding identity를 CC01 원장과대조한다. 제품/Build/Predev/Commit은 실행하지 않는다. fixture는새Evidence의 TMPDIR 아래에만 만들고 자식정상반환·소유root부재를 확인한다. 외부승인기록/원장/기준Source는 hash결속된불변Evidence 의존성이며 새로운SourceFreeze/패키지승계는별도작업이다.


## CC-DEV 기존 주석 정책의 개발 단계 Feedback

파일 작성·수정 직후와 Commit 전에는 `./server.sh verify-code-comments --files <저장소 상대 경로>...`로 해당 파일을 검사한다. 무인자 명령과 개발 브랜치 Push/PR CI는 기존 전체 Source 검사를 유지한다. 파일 선택 PASS는 전체 Source PASS가 아니며, 승인된 역사 5건과 기존 보존 헤더의 결속은 선택 검사에서도 항상 검증한다. 새 언어·문체 규칙 또는 예외를 추가하지 않는다.

제품 없는 `node scripts/internal/recording_preserved_header.test.mjs --selected-files`의 사전 기대값:

| 기능 ID | 정상·오류·경계 기대값 | 검증 영역 |
| --- | --- | --- |
| CC-DEV01~03 | 정상 선택 파일 Exit0·선택 범위 표시, 같은 파일 영문 주석/용도 누락 각각 Exit1 | 표적 정적; Runtime·30분·120분·UI 비대체 |
| CC-DEV04 | 선택하지 않은 위반은 선택 결과에 포함하지 않고 무인자 전체 검사는 Exit1 | 표적 정적; 전체 검사 유지 |
| CC-DEV05~10 | 빈 목록·절대 경로·상위 경로 이탈·누락 파일·심링크·비대상 파일은 Exit2 | 표적 정적; 입력 오류 |
| CC-DEV11~12 | 선택 Python 구문 오류 Exit1, 중복 경로는 한 번만 검사하고 역사 5건 결속 유지 | 표적 정적; 구문·중복 경계 |
| CC-DEV13 | 선택 파일이 정상이더라도 역사 파일 바이트 변경은 Exit1 | 표적 정적; 보호 경계 |

기존 `verify-ci-local-gate-parity`는 Preflight의 모든 개발 브랜치 Push 연결과 위 회귀 명령을 확인하며 main 전용 Push로 되돌린 음성 fixture를 거부한다. 기존 PH01~PH15, CC03 29개, CC04 Python 15개 및 전체 Inventory 검사는 별도로 유지한다.


CC-DEV의 CI 이식성: `config/code-comment-approval/`은 승인 기록과 요청문의 정확한 원본 바이트를 보존한다. 기록 안의 과거 절대 경로는 출처이며 실행 의존성이 아니다. 검사기는 정책의 정규 상대 경로와 같은 디렉터리의 요청문을 읽고 기존 고정 SHA256을 검증한다. 누락·변조·심링크는 외부 경로로 우회하지 않고 실패한다. 승인 범위는 기존 5건 그대로다.

CC03 회귀의 독립 기대값은 `test/fixtures/code-comment-policy/`에 보존한다. 1280건 원장은 무손실 gzip으로 보관하고 해제한 전체 바이트의 기존 SHA256을 확인한다. 과거 검사기·정책과 CC01-0578 원문도 실행하지 않는 고정 입력이다. CC02-P01은 상대 경로의 실제 검사를, CC02-N20은 기존 누락·철회·계약 변조와 함께 요청문 누락·변조·심링크 및 비정규 상대 경로 거부를 검증한다. PH15·CC03 29·Python15·선택13 회귀를 개발 브랜치 Push CI에 함께 연결한다. 이 자료는 새 승인이나 새 Runtime PASS가 아니다.


CC-DEV Python 지시문 분류: Python COMMENT 토큰 중 명시한 오류 코드 목록이 있는 `noqa: CODE`와 `type: ignore[code]`만 도구 문법으로 분리한다. 파일 전체를 제외하거나 정책의 경로·Finding 예외를 늘리지 않는다. `#`로 구분한 후행 설명은 기존 한글 설명 규칙으로 검사한다. 문법이 맞지 않는 입력·설명 앞의 텍스트·범위 없는 전체 억제는 기존 판정을 유지한다. 원본 8개 파일의 지시문 17건과 물리적 위치는 변경하지 않는다.

근거는 [Ruff의 행 단위 문법](https://docs.astral.sh/ruff/linter/#line-level), [Python typing 지시문](https://typing.python.org/en/latest/spec/directives.html#type-ignore-comments), [mypy 오류 코드 문법](https://mypy.readthedocs.io/en/stable/error_codes.html#silencing-errors-based-on-error-codes)이다. 실제 프로젝트에서 도구가 실행되었다는 근거는 없으며 해당 소비 결과는 UNPROVEN이다. 이번 검증은 언어 정책의 문법 오인 제거와 원본 바이트 보존에 한정한다.

최신 RELEASE COMPLETION 요청의 정확한 문법 분류 승인에 따라 CC04-PY12는 명시된 `noqa: BLE001`의 언어 정책 오탐 제거를 기대한다. 이전 PY12의 FAIL 기대와 그 실행 Evidence는 보존하며 이전 15개 계약이 모두 그대로라는 표현을 사용하지 않는다. 나머지 PY01~15의 문자열·실제 주석·구문 오류·파서 부재 기대값은 그대로다. 제품 없는 `--python-comments` 회귀는 아래 경계를 추가한 30개다.

| 기능 ID | 정상·오류·경계 기대값 | 검증 영역 |
| --- | --- | --- |
| PY16~19 | 코드가 지정된 type ignore 및 noqa 코드 목록을 설명으로 오인하지 않음 | 표적 정적; Runtime·30분·120분·UI 비대체 |
| PY20~23 | 두 지시문의 후행 영문 설명 Exit1, 한글 설명 Exit0 | 표적 정적 |
| PY24~28 | 잘못된 코드 문법·빈/미완성 목록·선행/후행 영문 설명은 Exit1 | 표적 정적 |
| PY29~30 | 범위 없는 전체 억제를 새 언어 정책 예외로 만들지 않음, Exit1 | 표적 정적 |


## CC-SUC 주석 변경본의 별도 Source/Fixture 결속

기존 역사 Source·Fixture·고정 기대 해시와 Evidence는 원본 바이트로 유지한다. 주석 수정본은 별도 버전으로 검증하며 과거 제품 Runtime 판정을 승계하지 않는다. 다음 내부 검사는 안정화의 표적 정적·합성 검사이며 제품 실행·30분·120분·UI를 대신하지 않는다.

| 기능 ID | 정상·오류·경계 계약 | 실행 |
| --- | --- | --- |
| CC-SUC01 | 과거 NativeLifetime prefix를 기존 SHA로 검증하고 현행 prefix를 별도 SHA로 결속한다. 검토한 주석 3줄만 역변환하면 과거 전체 prefix와 바이트가 같아야 한다. 기존 StatePreseed·Retention 기능 검사는 유지한다. | `node scripts/internal/recording_mixed_generation_check.test.mjs` |
| CC-SUC02 | 현행 prefix에 임의 바이트를 추가하면 거부한다. | 위와 같음 |
| CC-SUC03 | 보존된 과거 prefix에 임의 바이트를 추가하면 거부한다. | 위와 같음 |
| CC-SUC04 | 과거 prefix를 현행 수정본 대신 제공하면 거부한다. | 위와 같음 |

`test/fixtures/recording_mixed_generation_lifetime_v1.h.txt`는 과거 검사에서 결속한 prefix의 정확한 원본 바이트다. 실행 소스가 아니며 기존 불변 해시 Assertion의 입력으로 보존한다. 현행 실행 fixture는 `scripts/internal/recording_mixed_generation_fixture.h`이고 검토한 차이는 301·357·370행의 설명 주석뿐이다. 새 기능·진단·Deadline 예외를 추가하지 않는다.


주석 수정본의 producer 결속은 과거 파일 23개의 정확한 바이트를 `recording_producers_historical_v1.json.gz`에 무손실 보존하고 `recording_comment_successor_v1.json`에 과거·제품 기준 Commit·현행 파일 해시를 구분한다. 과거부터 제품 기준 Commit까지 이미 존재하던 기능 변경을 주석 변경으로 분류하지 않는다. 기존 capacity/report 기대 해시는 과거 원본에 그대로 적용하고, 현재 파일은 별도 해시와 기존 vocabulary·format·산술·실제 JS collector 조건을 모두 통과해야 한다. 두 fixture 자체의 SHA도 검사 코드에 고정한다. Runtime 용량·Build·장시간 판정은 부여하지 않는다.

| 기능 ID | 정상·오류·경계 계약 | 실행 |
| --- | --- | --- |
| CC-SUC05 | 기존 capacity/report/R153 대상 23개와 manifest 집합이 정확히 같고 과거·현재 바이트를 각각 검증한다. | 아래 Node 표적 실행 |
| CC-SUC06~07 | 현재 파일 또는 과거 원본에 1바이트를 추가하면 각각 거부한다. | 위와 같음 |
| CC-SUC08~09 | 과거 바이트를 현재 파일 대신 쓰거나 미등록·상위·절대 경로를 요청하면 거부한다. | 위와 같음 |
| CC-SUC10 | 기존 R153 해시 Assertion은 과거 원본에 유지하며 현행 fixture는 별도로 결속한다. | 아래 R153 표적 실행 |
| CC-SUC11~12 | 현재 R153 또는 과거 원본에 임의 바이트를 추가하면 거부한다. 기존 HTTP 비용·손실·경계 Assertion은 유지한다. | 위와 같음 |

Node 표적 실행: `node --test --test-name-pattern='ledger capacity regression|official report producers: bound|CC-SUC0[5-9]' scripts/internal/recording_accumulated_cost.test.mjs`.

R153 표적 실행: `python3 -B scripts/internal/recording_http_cost_run.test.py Contract.test_r153_unchanged Contract.test_r153_current_comment_successor Contract.test_r153_current_drift_rejected Contract.test_r153_historical_drift_rejected`. 전체 파일의 과거 제품 해시·R155 실제 child/fixture 검사는 별도 자산과 소유 root를 요구하며 이 4개 사례의 성공으로 전체 파일 PASS를 대신하지 않는다.

## OPS-174 현행 독립 Source 승인 결속

과거 REVIEW4 approval/proof/envelope는 원본 바이트로 보존한다. 별도 `ops174_current_source_review_v1.json`은 독립적으로 검토한 OPS-174 현행 소스 흐름만 승인한다. 기존 역할 해석·과거 digest·현행 semantic edge 검사는 유지하고, exact predecessor/current proof 및 제품·dispatch 12개 입력의 바이트를 대조한다. 다른 기능의 승인이나 제품 Runtime·UI·장시간 PASS가 아니다.

제품 없는 명령: `node --test scripts/internal/verify_review4_locator_resolution.test.mjs`. 기존 R4L 검사는 유지하며 아래 케이스를 추가한다. 이 내부 승인 소비자 변경은 안정화의 정적 사전검사에 해당하고 30분/120분/UI 실행을 대신하지 않는다.

| ID | 정상·오류·경계 기대값 |
| --- | --- |
| R4S01 | 실제 기능 목록의 OPS-174 entry가 신규 독립 승인으로 검증되고 과거 entry 객체는 변경되지 않는다. |
| R4S02 | 과거 fixture 4개와 applied proof가 원래 바이트/digest를 유지한다. |
| R4S03 | 승인 원본 변조·누락은 successor를 허용하지 않고 기존 hard-trust 실패를 유지한다. |
| R4S04 | 제품 바이트 변조와 symlink 입력을 거부한다. |
| R4S05 | OPS-174 승인을 다른 기능에 적용하지 않으며 기존 불일치는 거부한다. |
| R4S06 | 과거 proof 변조를 거부한다. |
| R4S07 | stale 위치·과거 binding 대입·edge 변조를 거부한다. |
| R4S08 | 과거 source identity를 현행 결속으로 대입하면 거부한다. |
| R4S09 | 소스 입력 누락으로 fixture 준비가 실패해도 생성한 임시 디렉터리는 제거되고 원래 오류를 전파한다. |


### STATE45-RETENTION-PEAK-01 — 소유된 결과 뒤 사본 조기 반환과 유한 준비 Admission

- 내부 Catalog/Retention 경로. 두 개 capture/scan permit을 기존 Scratch Owner가 소유한다. 전체 Workspace 예약을 의미하지 않는다. 수치 채택은 동일 고수위 입력의 실제 Anonymous Peak·Writer/검색 진행 비교에 종속된다.
- 정상: 실제 Finalize API로 확장한 3569 후보, 서로 다른 세 Cut, 전체 현재 oracle/hold/삭제 재기준화, decision 전 사본 FD 반환, 두 동시 준비와 필수 Writer 우선·유한 대기, 주기 연기 뒤 실제 재개. Generation/Checkpoint 및 기존 Structured/Visual·Writer 영향 검증을 유지한다.
- 오류·경계: 두 permit 포화에서 내부 주기 두 번 연기, 세 번째 명시적 starvation; 필수 요청 1000ms 상한 거부, 예외·Finish·취소 반환, 손상·현재성 overflow는 기존 실패. close 미확인은 과금을 유지하고 새 admission 거부. 실패를 성공이나 State45 PASS로 바꾸지 않는다.
- Native는 기존 generation request proof와 보존 Catalog 비교에 국한한다. 실제 제품은 최종 Build/Writer/일반·blocker Smoke/공식 Admission 뒤 별도 조건부 State45 한 번으로 Workspace 각448MiB·검색 오류/Timeout0·2700/2880초·정상 Cleanup을 판정한다. UI/120분·Memory P0·Release 자격을 부여하지 않는다.

### CKCUT-01 — Checkpoint 전용 불변 페이지 Cut

- MEDIA-012 내부 Native 안정화. 정상: 원본 공유·변경 페이지 사본, 서로 다른 고정 Cut, Writer 갱신/append 중 고정 내용·순서·Digest, source/reader 선후 Close, 반복 Checkpoint·Recovery·Retention 진행.
- 오류/경계: Cut 쓰기 거부, 원본 손상, 부분 쓰기/공간·FD 예약 실패, 예외/Stop/취소 후 실제 FD·disk·RAM 반환. 원본 append 실패의 기존 Poison 의미를 유지한다.
- 같은 정상 API의3569개 이상 Catalog로 Snapshot spool과 COW 실제 논리/할당량, Root/Parent Workspace, Writer/Search/Retention 지연을 대조한다. 작은 페이지 fixture를 제품 장시간 PASS로 승격하지 않는다.
- 변경 영향 Native·새 Build/Writer/30초 일반 Smoke/Blocker/공식 Admission 후 조건 충족 시에만 별도 승인된 State45 단회를 소비한다. UI 비대상.

STATE45-ROOT-COLLECTION-CLOSEOUT 사전 정의 (Test-only, 제품/UI 변경 없음): 현재 Root 전체 재스캔의 ENOENT 2회·Generation 31회·Media/Review 공유 31회 재시도와 기존 총 Deadline/15초 Sample 간격을 유지한다. 정상 rename/unlink/nlink0·Generation Stage/Media/Review 게시·SQLite journal의 좁은 기존 예외는 결정적 실제 파일 전이 및 별도 OS 작업 주체로 검증한다. 완료 표본은 독립 합계와 일치해야 하며 부분 합계는 폐기한다. 지속 경합·필수 파일/Root 교체·권한/IO·불안전 링크·크기/Entry/시간 한도·취소는 실패한다. 최초/최종 원본 code·syscall·관측 metadata와 표본/시도 구분을 고정 실패 슬롯에 보존하고 자식 프로세스→공식 Receipt까지 전파한다. 공개 출력은 경로 식별값만, 소유 비공개 슬롯은 제한된 상대경로만 기록한다. 제품 Build/Writer/Smoke는 바이트 불변 근거로 재사용하며 실제 State45는 조건부 승인 단회와 별도로 판정한다.

### V450 Visual 준비 원인 진단 (격리 Test-only)

V450-VR01~VR11은 `visual_readiness_observation.test.mjs`의 대응 ID로 사전 정의한다.
대상은 기존 `visual_search_ui_fixture.mjs --diagnose-readiness --evidence`,
`visual_search_ui_seed.cpp`의 읽기 전용 이중 정책 probe와
`GET /ops/api/recordings/visual-search/status`다. 기존 `--cache-check`는 변경하지 않는다.
정상: 제품 정책의 유한/정규화 768차원 8개와 현행 Seed의 채널/segment/hash/PTS 결속,
실제 ready/live publication API를 함께 관측한다. 오류/경계: 자산 누락/손상, 초기화 실패가 드러나는503,
Health200+미완료, embedding만 완료, 늦은 응답/60초 경계, 과거source/index, 조기종료, cleanup 실패를 거부한다.
VR11은 실제 Store를 사용하는 합성 native cache이며 실제 모델 성공 증거가 아니다.
실제 진단 최대1회/재시도0, 원래60초 판정 유지, 총180초는 종료 보호 상한이며 합격 기한이 아니다.
새 API 필드·모델 완료시각을 생성하지 않는다. API에 없는 내부 진행은 관측 불가로 표시한다.
안정화: 이 단기 진단/직접 단위 검사만. 30분/120분/UI 풀테스트: 이번 미실행, 기존 증거 범위 유지.

이번 Oracle 최소 수정의 V450-VR12는 실제 native Store의 누락/손상/다른 정책 파일을 거부하고 현재 정책 복원을 수락한다. V450-VR13은 현재 Seed/API 결속,60초 경계,조기 종료·cleanup 실패 전파를 검사한다. VR01~11은 유지하며 VR11의 수정된 Cache 기대값은 실제 제품 정책과 동일한 정상 cache Exit0이다. `--readiness-preflight --evidence`는 동일 준비 시작점의 compile/codec/seed/spawn/health/cache/API 전체60초를 적용하고 즉시 정상 종료한다. 기존 진단의 명시적 정책 비교는 유지한다. 안정화 집중 검사만이며 30분/120분/실제 UI는 이번 범위가 아니다.

### V440-U01 통합 종료 및 추가 Inventory 직접 검증

기존 11 Browser Action/5 Context 순서는 유지한다. 별도 `partial`, `expired`, `duplicate-click`, `disabled` Inventory 결과를 집계하며 기존 Action PASS로 대체하지 않는다. partial은 소유 채널 2의 실제 Retention 삭제 뒤 제품 Builder의 부분 패키지, expired는 실제 검색 Snapshot 8개 용량 초과에 따른 기존 Snapshot 소실, 중복 클릭은 실제 응답 보류 중 Browser 이중 클릭, disabled는 같은 Browser 세션의 격리 제품 정상 종료 후 Evidence 비활성 재시작으로 확인한다. 모의 HTTP 응답은 사용하지 않는다. 410/503은 정확한 Action·Admin Scope·실제 응답 본문·UI 문구·Trace 결속을 함께 만족해야 한다. 일반 Network Failure 및 Visual 예외 정책은 변경하지 않는다.

Trace 결속 실패에도 안전한 수집 저장, Gate 시도, First Failure/후속 오류, 미실행 Action, 제품 종료를 각각 보존한다. Raw Trace는 최종 Evidence에 등록하지 않는다. 반응형 캡처 전에 실제 8개 이미지의 로드·decode 완료를 확인하며 Light/Dark의 원본 픽셀과 개별 Screenshot을 별도로 비교한다. 이미지 생성 사실과 시각 적격 판단은 구분한다.

### V450 Memory Owner 실패 경계 집중 검사

- `MEMORY-OWNER-SHAREDSTREAM-FAILURE`: `scripts/internal/memory_owner_boundary.test.cpp`. Client/Analysis/Recorder 구독 등록의 합성 할당 실패에서 등록 잔존 0·callback owner 해제·잘못된 drained callback 0; DrainHandle 두 할당 실패는 기존 구독 보존 후 정상 정리. 기존 제품 원본의 직접 반례는 예상 RED, 격리 후보는 동일 반례 PASS를 요구한다.
- 정상/경계: 반복 생성·중복 등록/제거, 기존 queue count=2와 payload byte accounting, callback 오류·join, 공유 예약 정상/경계/초과/복사 실패/이동/분할/동시 예약/OOM 반환. 검사별 실제 PASS/FAIL은 새 Evidence에 기록한다. 기존 LC01–LC06 영향 회귀 유지. 구독 Added/Removed 계측의 할당 실패가 종료를 중단하지 않는지와 Trace 활성 상태의 counter 균형을 함께 검사한다. 새 상한·OS Hard RSS를 검증하지 않는다.
- 안정화: 후보 Binary 단기 실행 최대1회·10분 이하. 기존45분/120분 증거를 대체하지 않는다. 내부 Owner 변경이며 실제 UI 검사는 이번 범위 아님. 장기/전체UI 재실행은 NOT_RUN.

- 단기 Runtime 정의: `scripts/internal/memory_owner_runtime.mjs`; 제품 기동1회, 기존 파일 입력의 Recorder 구독 enable/active/disable 6주기, 각 active3.5초·조건대기15초·전체300초(사용자상한600초). Added/Removed6:6·큐계측6개·공유예약 최종0·관측RSS 기존4GiB 이하·Exit0·PID/PGID/port/temp 부재. 기본 queue256과 기존 예약640MiB 유지; 합성 OOM은 native 직접 검사에서만 수행한다.

### V450 Packet/GOP/Subscription Owner 경계

- `MEMORY-PACKET-ACCOUNTING`: SharedStream Client/Analysis/Recorder의 실제 payload.size와 payload.capacity, callback 이동 소유, dequeue/drop/cancel/close 반환, 실패한 push의 미게시·거부량, count 한도 및 경쟁 불변식. 동적 byte admission은 미구현이며 640MiB Search domain으로 전용하지 않는다. `scripts/internal/packet_queue_boundary.test.cpp`.
- `MEMORY-GOP-CACHE`: SharedStream과 PublishedWebRtcSource의 기존4096개 상한에서 keyframe을 잃은 suffix를 priming하지 않음, 다음 keyframe부터 복원. live fan-out/녹화 packet을 새 정책으로 버리지 않는다. H264/H265 keyframe metadata, cache 할당 실패, source stop 회수 확인. bitstream 전체 호환성을 metadata 검사로 대체하지 않는다.
- `MEMORY-PACKET-FAILURE`: 산술 overflow/underflow는 관측 valid=false, callback 예외·재진입, 다중 producer·close/drain, 부분 등록 실패 및 기존113개 Owner 회귀 유지. StopAll snapshot 할당 실패의 원본 반례를 먼저 보존하고 node ownership 이전을 검증한다. Native 직접묶음 최대3회.
- `MEMORY-RECORDING-DISCONTINUITY`: 기존 R116 MarkerCases를 같은 assertion으로 재사용: delivery/source flag, video/audio loss 구분, 실제 managed writer의 accepted sample set·keyframe 재시작. 새로운 손실 허용·포맷/PTS/DTS 의미를 도입하지 않는다.
- 실제 제품 단기 Runtime 최대1회·600초 이하. 기존 녹화 구독6주기, packet-owner/cache current/peak/release, shared resource 최종0·RSS 관측·Exit0·cleanup. 기존 headless 환경을 적용하고 직접 관련 CRITICAL은 실패로 처리한다. UI/45분/120분을 대체하지 않는다.

- `MEMORY-PACKET-RUNTIME-ORACLE`: 단일 source를 6개 Recorder 수명이 재사용한다. Source 종료 보고는 구독 개수와 같다고 가정하지 않는다. 종료·소멸의 반복 보고를 허용하되 source 수 미확정, 다중 source, 누락, invalid/잔존 byte, 비정상 제품 종료·잔여 프로세스는 거부한다. 직접 검사: `node scripts/internal/packet_runtime_gate.test.mjs` (정상 2, 오류 14). 실행 결과는 별도 Evidence에 보관하며 실패한 Runtime을 사후 PASS로 승격하지 않는다.

- `MEMORY-PACKET-RUNTIME-ORACLE` 실제 Source 결속: 기존 `SESSION_TRACE=1`의 StreamKey·created/source_running과 `SHUTDOWN_PROBE=1`의 scope id begin/end를 사용한다. 단일 file Source 실제 생성1·재사용5·Worker start/stop1·branch join3, Recorder stopId6개·join/owner release/예약 반환·queue callback 계상을 구독 수와 별도로 대조한다. 누락·중복·잔존·불명확한 결속은 FAIL. 기존16개와 추가 수명 반례를 실행하며 제품 Source/Binary 및 실행 deadline·6주기 계약은 변경하지 않는다.


### V450 GStreamer 수명 집중 검증

기능 ID `V450-GSL-SOURCE-REF`, `V450-GSL-WRITER-PARTIAL`, `V450-GSL-BUS-CALLBACK`: Source branch 부분 생성/연결 제거·Sample map 예외, Writer 부분 생성/Buffer 거부, RTSP Bus Watch default/custom context 및 진행 중 callback 종료를 직접 검사한다. 정상은 해당 owner 최종 ref0, 오류도 정확한 거부와 잔존0을 요구한다. `gstreamer_source_lifetime.test.cpp`, `gstreamer_writer_lifetime.test.cpp`, `gstreamer_bus_lifetime.test.cpp`가 제품 TU를 직접 사용한다. 기존 Count/Drop/Discontinuity는 불변. 실제 서버 검증은 직접 PASS 후 독립 후보1회/600초 이내이며 별도 `V450-GSL-RUNTIME`으로 Pipeline 생성·종료와 정상 제품 종료를 결속한다. 장시간/전체 UI는 실행하지 않는다.

### V450 실제 RTSP Media 메시지 Owner 마감

`V450-RTSP-MEDIA-OWNER`: SDK가 실제 Pipeline Bus/GSource/Thread를 소유하며 제품은 정상 순서의 handle-message/prepared/unprepared signal만 관찰한다. 정상 Factory/Prepare/Message/Unprepare, SDK 기본 반환·오류 처리, callback 해제·중복/종료 후 재등록 거부, 부분 설치/할당/Prepare 실패 및 진행 중 callback의 해제를 실제 Media fixture로 검사한다. 직접 SDK client PLAY/TEARDOWN2주기와 별도 제품 Runtime2주기를 구분한다. 실제 제품 Runtime은 직접 전체 PASS 뒤 독립 후보1회/600초 이내, CRITICAL/미분류 오류/수집 누락/Identity·참조·종료 불일치를 FAIL로 한다. 기존 일반 Pipeline 3개 수명 사례는 실제 Media default/custom/concurrent 사례로 영향 재검증하고 Source/Writer50개는 해당 Source와 의존성 불변 시 기존 증거를 재사용한다.


### V450-MEMORY-EXTERNAL-OWNER (격리 후보 직접 검사)

제품 외부 Owner의 예외 해제 경계. `scripts/internal/external_owner_{sqlite,ort}_probe.test.cpp`는 실제 SQLite/ORT를 사용한다. 정상/반복 생성·해제, C++ 할당 실패 후 Statement·오류 문자열·GLib 문자열 반환, 부분 Session 생성 실패, Run 실패, 입력 Buffer 수명과 join 후 Session 종료를 확인한다. Baseline 예상 RED와 최종 후보를 분리하며 임의 내부 예외는 검사 FAIL이다. SQLite 쓰기 transaction 소유권은 caller/자체 소유를 각각 검사한다. UI 없음. 장시간 안정성·SDK 전체 Heap·OS Hard RSS는 이 직접 검사의 PASS 범위가 아니다.


### V450-EXTERNAL-OWNER-CLOSURE

기존 외부 Owner 14개 ORT/GLib case를 보존하고 설치된 OrtApi noexcept 타입, Env 수명, Tensor 생성 실패, Callback 예외의 실패 Status 변환, GLib NULL/복사본/중복 해제 경계를 추가한다. 실제 고정 SigLIP2 모델과 CPU Provider를 사용하며 SQLite 36개는 Source/Test-only/의존성 동일 시 기존 증거를 재사용한다. 모든 직접 검사 후 새 제품 Binary의 격리 API Runtime 1회(600초 이내)에서 실제 ORT·GLib·SQLite Owner 수명 및 RSS를 관측한다. Fault 주입은 직접 fixture에 한정한다. UI·45분·120분·RSS Hard Cap의 성공 판정으로 대체하지 않는다.

### V450-EXTERNAL-RUNTIME-EVIDENCE-GATE (Test-only, UI 해당 없음)

제품 변경 없이 기존 외부 Owner Binary의 실제 5회 추론·빈 입력 거부 후 복구 계약을 유지한다.
`external_owner_evidence_gate.test.mjs`의 P01–P12는 제품/Run/Owner Sequence, 실제 자식 관계, 입증된 외부 Stream 분리, RSS 및 정상 종료 결속을 검사한다. N01–N24는 PID/Run 재사용·미상 실행 파일·Sequence 누락/중복/역전·수집 내부 오류/중단·Owner 잔존·RSS0/미확정 종료·후속 Gate 미실행·로그 삭제를 정확한 원인으로 거부한다. H01은 과거 혼입 원자료의 UNKNOWN 거부, R01–R03은 RSS/Parser/최종 경계, L01–L02는 실제 Test-only 자식 프로세스와 수집 파일 변경/삭제를 검증한다. 합성 Policy 반례와 실제 native 수집 검증 및 실제 제품 Runtime을 구분한다.
제품 Runtime은 동일 Binary, 독립 Run/Store/Log에서 최대1회/600초이며 모든 직접 검사 통과 후 수행한다. Stream별 start/final·연속 Sequence·실행 파일/시작 Identity와 부모를 결속한다. 미상 출처/불완전 수집은 FAIL이다. RSS 종료 후 조회 불가는 EXITED_UNAVAILABLE/null이며 RSS0 또는 Hard RSS PASS가 아니다. 제품/Runner Exit0, Owner 최종0, Cleanup 및 Manifest 재조회가 필수다.

### V450-MEMORY-CANDIDATE-INTEGRATION (내부 수명, UI 해당 없음)

기존 SharedStream/Packet/GOP/GStreamer/ORT/SQLite/GLib 제품 변경 포함을 Hash·Diff로 확인한 동일 Source를 전체 새 Build한다. 이번 영향 직접 회귀는 Owner113, Packet25, Source/Writer50, 실제 RTSP Media15, ORT/GLib27, SQLite36 및 실제 사용하는 Media/외부/통합 Gate 검사를 현재 Source에서 수행한다. 과거 baseline RED 재현과 대형 Suite는 반복하지 않는다.
`memory_integration_runtime.mjs`는 기존 외부 Owner 인증·추론5/입력400/복구, 기존 Writer 녹화1주기(3.5초), RTSP2주기(각2.5초/75frame fixture)를 한 제품 실행에서 연결한다. 기존 조건대기15초/Client20초와 외부 준비60초를 유지하며 사용자 전체600초 이내 단1회다. 종료 후 Packet/GOP/SDK 최종0, Media 신호/SourceWorker close, RSS 상태 판정, Product/Runner Exit0, Cleanup을 모두 요구한다. 미실행 Owner는 NOT_RUN이며 통합 Gate PASS 불가. Packet Byte Cap/Drop/Hard RSS/미채택 모델은 변경하지 않는다.

### Memory 통합 Fixture의 동일 Source 전환 직접 검사

- ID: `V450-MEMORY-INTEGRATION-REGISTRY` — UI 없음. `memory_integration_registry.test.mjs/.cpp`.
- 실제 Runner의 초기/활성 Fixture를 사용한다. 정상: 초기 비활성 Source 1개, 동일 ID PUT 활성화, 녹화 켜기/끄기 후 동일 Source 1개 유지. 오류: 다른 ID의 같은 파일은 409/duplicateSourceId=1, 잘못된 입력은 400이며 상태/Callback 변화 없음.
- Runtime 중단 후 이 직접 검사는 SourceViewRegistry만 실행한다. 실패한 Runtime 또는 미실행 RTSP를 PASS로 승격하지 않는다.

### V450-MEMORY-INTEGRATED-RUNTIME-FINAL (추가 승인 단1회)

기존343/19회귀의 Source 동일 범위를 재사용한다. Source Store 행 삽입 없이 제품 default Source1을 인증 PUT으로 변경하고 HTTP200·응답/목록 ID·canonical file·전체 ID집합 불변을 결속한다. 동일 파일 다른ID/409, 잘못된 응답/목록/파일/녹화상태를 정상 등록으로 인정하지 않는다. `memory_integration_evidence.test.mjs`는 이 결속과 실제 녹화 segment/source/store/hash/index/디코딩 Gate의 정상·실패를 검증한다. 기존 통합 Gate12개를 보존하며 Source/Segment/Shared resource 누락4개를 추가한다. 실제 녹화 journal/MP4와ffprobe결과를 보존하고 RTSP file locator·Source shared key를 결속한다. 제품Source/Timeout/Drop/ByteCap/HardRSS 변경 없음. Runtime 최대1회600초, 실패 후 재실행 없음.

- `V450-MEMORY-INTEGRATED-CATALOG-READBACK`: Test-only 녹화 증거 수집. 제품 종료 뒤 기존 managed generation Catalog의 V2 위치/SourceBinding을 읽기 전용으로 조회한다. 합성 generation + 빈 legacy journal 정상, 손상 marker/component와 잘못된 channel의 명시적 거부, 원본 바이트 보존을 직접 검사한다. 기존 Source/Media identity·hash·index·decode 및 Runtime 전체 Gate를 유지하며 기존 실패 Runtime은 재판정하지 않는다.

### V450-MEMORY-INTEGRATED-GENERATION-RTSP-CLOSURE

추가 승인: 직접 묶음 최대2회, 실제 제품Runtime 기본1회+입증된Test-only결함 수정·직접PASS·보호확인 때만 추가1회, 각600초. 기존 제품405/Binary불변. 공식 Encode packet Fixture를 실제RecordingRuntimeStorage/GStreamerSegmentWriter에 전달해 Generation게시·Writer/CatalogFinish·소유자0을 확인하고 동일 readonly reader로 Source1/Store/Segment/Generation/Byte/hash/decode를 조회한다. Generation부재/미게시·빈Segment·손상Metadata/StoreID·잘못된Source/RecordingID·Reader내부예외·부분결과를 거부한다. 최종화1회,FirstFailure보존,제품Exit와RunnerGate분리,Cleanup오류FAIL을 직접검사한다. 실제제품단계는Source→추론→녹화→RTSP2주기→정상종료→Metadata후처리→필수Gate→Cleanup 순서를 유지한다. Metadata실패는최종FAIL이며제품동작의독립결과를삭제하지않는다.


### V450-RTSP-LIFECYCLE-FRAME75

내부 Test-only SDK 관측·RTSP client 검증. UI 없음. 실제 product Binary/Source 유지.
- LIFE-ACTIVE: OK 정상, 종료 증거 없는 FLUSHING/다른 Media·Client·Generation 종료는 FAIL/UNKNOWN.
- LIFE-END: 같은 nonshared Media의 accepted TEARDOWN→target NULL→동일 AppSrc mutex setter/reject→Push 반환, 강한 참조/기존 queue drain 및 join direct 검증과 실제 owner/packet aggregate closure. 개별 Queue callback trace 주장 금지.
- FRAME75: 실제 decoder framehash 75행·progress=end·Exit0·dup/drop0 모두 필수. 74행, Push75/Client74, 불완전 progress, 비정상 종료는 FAIL. 입력 fixture 불변, timeout20초 유지.
- TRACE-BOUNDED: 고정 숫자 ring(비재사용), overflow/drop/missing SDK/identity mismatch FAIL. SDK hook 내 stack/format/file/추가mutex 없음. 별도 background sink 및 종료 drain 확인.
- LIFE-OWNER: source direct cutoff 신규 admission 거부·기존 drain 허용·join 후 callback 없음, 실제 per-cycle owner closure·최종 packet/GOP live0.
- FAILURE-CLEANUP: First Failure 유지·미실행 구분·소유 PID/포트/임시 Store 부재·SIGKILL0.
검증 매핑: 이번 승인 focused/native 및 최대2회/합산600초 Runtime. 장시간30분/120분·실제UI는 이번 실행범위 아님. 변경 source 없는 기존 native/source 증거는 fingerprint별 재사용하며 SDK observer/Frame75/gate는 신규 직접 회귀로 검증한다.


### V450-ADOPTION-STARTUP-PUBLICATION

Test-only 채택: Frame75는 원본120frame/30fps fixture 기준 framehash timebase1/30, stream0, PTS/DTS·duration1·인접PTS+1, SHA25664자리, progress종료/통계 및 정상Exit 모두필수. gap/74/timeout/증거누락은FAIL. 최종observer events/summary필수. Runtime은명시root/build/output/fixture/model과direct의source/binary/observer/SDK identity를결속.
제품 Startup: per-bridge 초기화/pending replay/callback/Stop 동일operation mutex, operation→pending lock순서. sharedproducer·다른subscriber·SDKblock=false계약유지. 초기callback, 초기화중Stop, Stop전Start·중복Start거부, 초기화실패/예외·등록실패·worker join·참조반환을native latch로검사. 구본정적race증명과Stop-during-init 반례RED를보존한다. UI없는내부기능; focused및이번최대1회/600초Runtime에매핑,장시간/UI미실행.

### V450-STARTUP-COMPOSITE-OWNER-01

SDK factory 잠금 밖의 기존 Native harness에서 실제 SharedStream worker → RtspEgressSession::HandleSample 완료 ack → Start를 순서화한다. Fixture packet 입력과 제품 구현을 구분한다. 두 Owner/Generation 각각 pending2 + post-publication1의 실제 appsink payload·정규화 PTS·정확히1회 consume, 중복 등록/Start 거부, 종료 EOS/weak Owner·Stream/Gst3개 반환을 요구한다. Publication 실패는 실제 pending 정리와 오류 전파·소비0. 과거 Startup/Stop RED→PASS 및 실패/예외/등록 회귀는 제품/SDK identity 동일 범위에서 재사용한다. Native receipt의 중복·다른 Generation·callback 미발생·replay/consume 누락·Owner 잔존은 독립 gate에서 거부한다. 동일 bytes의 별도 입력을 dedup하는 신규 계약은 만들지 않는다.

정상 통합 Runtime의 필수는 초기화/worker/소유 종료, 실제 두75프레임·dup/drop0·미확정FLUSHING0, Recording/Packet/External 최종 gate·Exit0·cleanup이다. RTSP pending>0은 adoption 진단 oracle 출처이며 과거 필수 실행의 FAIL을 보존한다. 최신 사용자 §3/7/9 승인에 따라 실제 Owner Native proof를 현재 Source/Archive/Runner와 결속한 native-plus-runtime-v1에서 범위를 분리한다. 실제 RTSP replay는 event 결속 없으면 NOT_COVERED 또는 COUNTER_OBSERVED_EVENT_BINDING_NOT_VERIFIED이며 E2E PASS가 아니다. 기존 strict MEDIA_INTEGRATION_REQUIRE_STARTUP_PENDING=1 조건은 유지한다. 내부 기능: focused 및 승인된 단회 Runtime만, UI/30분/State45/120분 미실행.

### V450-PACKET-BYTE-ADMISSION-CORE (정책 비활성, 내부 기능)

직접 실행: `scripts/internal/packet_byte_budget.test.cpp`를 현재 `media_server_runtime` archive에 link한다.
합성 cap만 사용하며 Packet/SharedStream의 기존 allocator·count limit·drop·GOP 정책은 변경하지 않는다.
기존 `packet_queue_boundary.test.cpp` 25개 경계를 동일 archive로 재실행한다. Compile/Link와 static 검사를 먼저 수행하며 직접 묶음 최대3회다.

| 기능 ID | 내부 action 및 정상/오류/경계 기대값 |
| --- | --- |
| MEMORY-ADMISSION-RESERVE | TryReserve/Commit: exact cap 성공, 초과/active out/잘못된 capacity 거부 후 counters 불변, shrink refund, 0 cap/0 ticket |
| MEMORY-ADMISSION-CONCURRENT | 독립 ticket을 쓰는 16 producers: 동시에 보유한 8byte ticket 최대8개/64byte, 취소 후0; close와 admission/commit 경쟁은 직렬화 지점 전후로만 성공 |
| MEMORY-ADMISSION-ALLOCATION | allocator.allocate 전에 capacity 예약 관측; OOM rollback; free 시점까지 charge 유지; vector 재할당은 old+new를 동시에 charge, 실패 시 old bytes 보존 |
| MEMORY-ADMISSION-OWNER | 정상 Packet-like payload 해제, queue 취소/종료, GOP 무효화, 구독 해제, callback 예외/이동, 마지막 공유 참조 반환, 독립 복사 별도 charge |
| MEMORY-ADMISSION-GENERATION | owner close는 outstanding 보고/새 reserve·commit 거부, 기존 ticket 해제 허용; 같은 숫자 generation의 별개 budget도 혼입 거부; owner 소멸 후 allocator 신규 할당 거부 |
| MEMORY-ADMISSION-ARITHMETIC | UINT64_MAX 경계, n*sizeof(T)+header overflow, 중복 commit/rollback/release·moved-from 거부, underflow/잔존0, over-aligned allocation |
| MEMORY-ADMISSION-LEGACY | 기존 실제 SharedStream/GOP/queue/callback/4096 count/독립 payload 복사/부분 OOM 경로 동일 기대값, 동일 입력 자동 dedup 없음 |

위 기능은 focused native/direct 영역에만 매핑한다. 신규 Runtime/30분/120분/State45/실제 UI는 모두 NOT_RUN(승인0회); UI 없는 내부 기능이다.
Queue/GOP/shared reference 신규 검사는 allocator를 사용하는 명시적 합성 소유 fixture이며 실제 제품 queue byte admission 증거가 아니다.
이 단계의 기준 구현은 기본 allocator의 std::vector<unsigned char>를 사용했다. 이후 ALLOCATION 단계의 현행 PacketPayload는 예산 추적이 가능한 PacketAllocator<unsigned char>를 사용한다. 전체 제품 상한/Overflow 정책/SDK heap/OS RSS 보증은 별도 미완료다.

v4.5.0 자원 반환 회귀는 SAFE-009와 MEDIA-013에 묶는다. ICE 참조 수집의 첫 할당·부분 수집 실패에서 참조 반환, 부분 시작 후 격리와 재시작 차단, 중복·경쟁 종료를 확인한다. 세션 구독 후 지속 할당 거절에서 세션 수·lease·stream 수가 원래대로 돌아오고 다른 소유자의 lease가 유지되어야 한다. SRC-024·CLIENT-005·MEDIA-002·003·008·011·012·SAFE-008은 해당 Owner와 기존 각 기능의 화면·신호·재생 계약을 함께 참조한다. LAB-063의 네 텍스트 투영은 JSON 결정성과 비공개 값 제거를 확인하며, SQLite 증거는 `verify-v250-incident-text-projection --require-sqlite`에서 FTS5 저장 및 네 문서의 검색까지 확인한다.

### V450-PACKET-ADMISSION-ALLOCATION (기본 비활성, 내부 기능)

실행 정의: `packet_allocation.test.cpp`, `packet_allocation_gst.test.cpp`를 현재 전체 새 archive/제품 source에 결속한다.
`PacketAllocation{payload, containers}` 명시 주입만 허용하고 서비스 기본값은 두 영역 모두 비활성이다.
Compile/Link 및 직접 회귀는 최대3묶음. 기존 core25(기본 CopyOwner=false 불변), Packet/GOP25를 변경 영향에 따라 재실행한다.

| 기능 ID | 내부 action / 정상·오류·경계 기대값 |
| --- | --- |
| MEMORY-ALLOCATION-PACKET | 실제 media::Packet의 capacity 예약 후 allocation/commit, exact cap/초과 불변, deep copy/대입 owner 전달·move 및 원본 재사용·재할당 old+new peak |
| MEMORY-ALLOCATION-SHARED | shared_ptr<const Packet> 참조는 동일 storage 한 번만 charge, 실제 fan-out 구독별 깊은 복사는 각각 charge, 마지막 참조 반환0 |
| MEMORY-ALLOCATION-QUEUE | 실제 SharedStream worker/Queue/callback: payload와 deque block/map을 별도 budget으로 관측, enqueue cap/구조 비용 거부 시 원래 in-flight 보존, drain/cancel/예외/구독 종료 후 payload0 및 owner 소멸 후 container0 |
| MEMORY-ALLOCATION-GOP | SharedStream와 PublishedWebRtcSource의 실제 cache 부족 시 전체 GOP 무효화·suffix 저장 없음·keyframe 회복; priming 실패 등록 및 callback owner 회수, 동시 재등록 identity 보호 |
| MEMORY-ALLOCATION-CONCURRENT | 실제 Packet vector를 16 producer가 동시에 보유할 때 합성64byte/8ticket 이내, Close 경쟁과 closed publisher 재캐시 없음, 최종 allocation/ticket0 |
| MEMORY-ALLOCATION-FAILURE | 실제 aligned new에서 예약 관측 후 합성 OOM/Close 주입, free 시점 charge 유지/rollback, 기존 중복 commit/release·정수 경계 재사용, 서로 다른 owner/generation 혼입 거부 |
| MEMORY-ALLOCATION-GST | 실제 SourceFactory/WHIP BuildSampleFromGst 정상·cap초과·OOM·비활성, bytes/PTS/DTS/keyframe 불변; 실제 GstSample/Buffer/Memory weak owner 3개 반환·map 예외 해제 |
| MEMORY-ALLOCATION-WORKER | 실제 File SourceWorker와 subscriber callback 최소3sample, payload/container 구성 전달 및 Stop/join/캐시·구독 반환0. 격리 sample_h264_video_only.mp4를 읽기만 한다 |
| MEMORY-ALLOCATION-DISABLED | 기본 std::allocator 저장 경로와 무제한 기존 Packet 처리, 실제 기존 Packet/GOP25·기존 Owner 회귀. C++ allocator 타입/layout 변경으로 전체 새 build 필수 |

위 기능은 focused native/direct 영역에만 매핑한다. Source/WHIP builder native는 실제 제품 함수와 SDK allocation이며 network WHIP나 제품 서버 Runtime이 아니다.
Runtime/30분/120분/State45/전체 실제 UI는 승인0회 NOT_RUN. 변경된 RTSP Startup/Visual seed helper는 allocator-generic source 호환 Compile만 확인하고 해당 Runtime/UI 실행은 하지 않는다.
새 native cap은 fixture 전용이다. container로 명시 연결한 deque block/map은 포함하고 문자열·subscriber map·callback snapshot·header/padding·SDK 내부 heap·OS RSS는 제외한다.

직접 영향 묶음에는 기존 SharedStream 등록 실패3역할×32·drain4·반복/queue/callback3의103 cases를 포함한다.
미변경 SearchModelResidency 전용4·기존 lifecycle6은 과거 결과를 보존하고 이번 실행 수에 넣지 않는다.
Vcl allocator-generic 변경은 기존 `recording_file_evidence_capture_smoke.cpp`의 byte/hash/framing/Accept 오류·기존 profile assertion을 유지한 focused 검사를 포함한다.

추가된 동일 묶음 경계: 기존 StopContext를 통한 queued2 취소/in-flight1 완료, 실제 SharedStream 종료와 producer4/Close/Release 경쟁, Published 중복 등록 시 기존 false·callback target copy 미실행을 직접 확인한다.


### V450 Packet service admission 구성·등록 실패 경계

실행 전 정의. 배포 A/B/C/D 미승인 상태에서는 service 기본 cap 없음, 운영 env 활성화 없음.
실행 명령은 기존 제품 flags/archive로 `scripts/internal/packet_admission_service.test.cpp`를 compile/link한 native의 다음 mode다.

| 기능 ID | 실제 route/control/action | 정상 / 오류 / 경계 기대값 | 안정화 / 30분 / 120분 / 실제 UI |
|---|---|---|---|
| V450-PAS01 | AppConfig → PacketAdmissionService → StreamRegistry → SourceFactory | disabled 기존 allocator; enabled 명시 cap·같은 payload/container State·dedup·실제 File callback/정상 반환. `disabled`, `binding`, `file` | focused / 활성화 이후 영향 판단 / 별도 승인 / 내부 기능 N/A |
| V450-PAS02 | 실제 Packet 저장소·service Budget | 정상 reserve/commit/free, exact cap/초과/OOM, copy/move/growth/shared·16 thread/Close 정합. `boundary`, `oom`, `concurrent`, `close-race` 및 PAS01 | focused / 별도 / 별도 / N/A |
| V450-PAS03 | Registry Acquire 두 map·SessionManager Create/auxiliary | 주입 실패/Closed/count/source 시작 실패 시 부분 등록/lease/count0, 기존 Source 보존. `registry-fault 0..11`, `closed-source`, `count-limit`, `source-failure`, `client` | focused / 별도 / 별도 / 기존 transport 의미 유지 |
| V450-PAS04 | AnalysisManager AddAnalysisSubscriber 예외 | 실제 frame worker가 시작된 뒤 cap 거부: stop/join, tap 미게시, auxiliary lease 회수, 기존 subscriber 보존. `analysis` | focused / 별도 / 별도 / Event 정책 변경 없음 |
| V450-PAS05 | 같은 SessionManager의 WebRTC media adapter → WHIP session | Close 뒤 Start false/기존 오류경로, publisher 미등록, 반복 Stop 안전. `whip`. 실제 network/sample catch 실행은 별도 NOT_RUN | focused / 별도 / WHIP 포함시 승인 / N/A |
| V450-PAS06 | 외부 Stream 참조·새 service generation·종료 | Registry/서비스 반환 뒤 Stream의 Budget 객체 생존, 실제 storage 먼저 반환, 동일 숫자 generation의 다른 State 혼입 거부, Close 후 신규 거부/drained. `ownership`, `generation`, `close` | focused / 별도 / 별도 / N/A |
| V450-PAS07 | 기존 Queue/GOP/priming/callback와 Recorder | `recorder`: 실제 RecordingSessionService 등록 실패/lease/Writer 반환(Writer/Store 경계 fixture); 새 소유 handle 영향의 기존 allocation 대표 검사, 별도 실제 Writer accepted prefix/marker 계약. 정책에 없는 live drop/복구는 비활성. 누락/조기 반환/불완전 suffix/무음 Recorder 손실은 실패 | focused / 활성화 이후 / 별도 승인 / 저장 형식 변경 없음 |

정상/오류 결과는 실행 Evidence에만 기록한다. 합성 cap·native/File 직접 검사는 승인 배포 cap·실제 RTSP/WHIP 네트워크 통합·RSS 상한의 증거가 아니다. 새 Runtime은 요청의 여덟 선행조건 충족 시에만 1회/600초. 현재 기존 187 검사는 fingerprint별 재사용하며 일괄 재실행하지 않는다.


### V450 VP01 검증 전용 Admission / Live Failure

실행 전 정의. 승인 프로파일은 V450-VALIDATION-PROFILE-01: 2 실제 Source(RTSP/File), 기본 8/중첩10구독, H264 Baseline 720p15, AU256KiB/Config16KiB/GOP1MiB, normal30s, Global33554432byte. 운영 default disabled, WHIP/Audio 제외. 이 표는 결과가 아니다.

| 기능 ID | route/control/action | 정상 / 오류 / 경계 | 검증 영역 |
|---|---|---|---|
| VP01-01 | 명시 C++ 검증 composition / AppConfig / Service | 운영 disabled; VP01만 동일32MiB; 임의cap 거부; 기본 경로 보존 | focused / 단회600초통합 / 30·120분별도승인 / UI N/A |
| VP01-02 | SourceFactory 실제 File·RTSP → SharedStream | 실제2source/worker공유/8~10구독/중복등록거부; actual AU capacity, GOP, PTS/DTS, monotonic burst 계측; 한계 초과·누락FAIL | focused + 통합 / soak별도 / UI N/A |
| VP01-03 | FanOut → subscriber queue/callback | 실제cap거절은 해당구독 Failure, cutoff/prefix/drain; Producer 예외유출금지; 독립거절만 허용; count silent drop 금지 | focused + 통합 / soak별도 / UI N/A |
| VP01-04 | Source input/cache allocation | CapExceeded vs OOM 구분; cache invalidation; source전체 Failure; 다른source 임의종료금지; 제어Owner Stop/Join | focused + 통합 / soak별도 / UI N/A |
| VP01-05 | RTSP/WebRTC client / Analysis tap / Recorder | 실제제품Owner 실패/정리, Analysis sampling제외와 선택frame미완료/gap 구분, Recorder prefix·generation·명시Failed·원자확정; 네트워크/Native범위분리 | focused + 통합 / UI풀테스트 아님 |
| VP01-06 | 실제allocator pressure owner / recovery | 동일State 실제Storage로 CapExceeded; counter조작/mock금지; pressure free후 수동재개최대1; 동일Budget/새Owner generation; 자동retry0 | focused + 통합 |
| VP01-07 | allocation-origin 계측 / logical Queue→callback | reservation/commit/OOM rollback/free후refund, deep-copy 별도/shared alias1, old+new, container block/map; 수명최종0. Origin과현재논리보유를분리 | focused + 통합 |
| VP01-08 | 최종 통합 Gate | normal30초/RTSP각2x75framehash연속PTS·DTS dupdrop0/Recording실파일sizehash·read-onlycatalog/실제ORT/SQLite·GLib·SDK gate/Exit/정리/manifest. native pending을E2E로승격금지 | 통합1회600초cleanup포함; 장시간/UI는NOT_RUN |

직접 회귀는 Compile/Link 뒤 최대3묶음. 기존41/187 일괄재실행이 아니라 변경 allocator/Owner/소비자 영향 검사만 선정한다. Runtime은 모든 preflight PASS 뒤1회, 최초실패보존/자동재실행0. 외부운영데이터·WHIP·Audio를 검증했다고 주장하지 않는다.


### VP01 Blockers 원인 진단 사전 정의

- VP01-BC-D01: 기존 MP4를 읽기 전용으로 mvhd/tkhd/mdhd/stts/ctts/elst/Frame Count/기간 교차 대조. 기존 artifact 수정 없음. 정상 파일과 현행 File Evidence 발급 가능 여부를 구분.
- VP01-BC-D02: 실제 RTSP Source에서 SampleObservation의 generation/ordinal/PTS/DTS를 FanOut→Subscriber 동일 identity로 대조. 내부 정규화 DTS와 원본 부재를 구분. 누락을 PASS로 승격하지 않음.
- VP01-BC-D03: 기존 WebRTC Native 실패/정상 종료의 phase/PID/thread/SDK 객체/FD 관측. Warning 원출력과 최초 실패를 보존. causal diagnostic은 제품 합격 회귀가 아니며 직접묶음3회 한도에 포함.
- 모두 단기 원인 진단. 정상30초/30분/120분/UI 대체 아님. Runtime 선행 Gate 미충족이면 NOT_RUN 유지.

- VP01-BC-W01: 수정된 제품/Native Peer READY→Close→NULL 종료. 실제 ICE/DTLS/RTP/decoder, 실패 종료·정상 종료·중복 Stop·Start 실패 Stop, 원출력 WARNING/CRITICAL 0, weak SDK owner 반환, Budget Drained. SDK 경고 미확정이면 FAIL.
- VP01-BC-A01: 실제 ORT 결과 Observer를 조건변수로 보류하여 이미 선택된 대기 프레임을 만든 뒤 실제 Packet Allocation CapExceeded로 Tap 실패. queue cancellation/loss>0·sampling 제외 별도·실패 후 입력 미처리·새 Tap 복구·Join 확인. Synthetic Counter 조작 없음.
- VP01-BC-E01: 두 실제 Source의 각30AU/2IDR 이상 관측·8~10 역할 구독. 정상30초 대체 금지. V1 File Evidence 계약은 유지하며 별도 승인 V2의 원본 부재/HRD 근거/실제 파일 Gate를 함께 확인.


### VP01 승인 File Evidence V2 및 최종 통합 직접 묶음

- VP01-BC-FV2-01: 실제 15fps/30AU/2segment writer에서 movie3000/media1500, 1초 duration3000/1500, STTS15×100, native DTS/PTS, original DTS, accepted Packet30/finalized Segment2 및 두 파일 Sample 합30, 실제 파일 SHA·size·각 sample hash를 교차 검증. V1 equal-timescale 거부와 기존 capture 오류 회귀는 그대로 유지.
- VP01-BC-FV2-02: 별도 version2 strict roundtrip; 원본 부재 UNKNOWN, SPS만 존재한 파생값 거부, 원본/파생 혼합 거부, source/timebase/반올림 출처 불일치, 0.5tick 양쪽 경계, signed overflow, sample order/실파일 STTS 변조(재계산 SHA 포함) 거부.
- VP01-BC-FV2-03: 실제 RTSP x264 HRD SEI 입력→원본 DTS 부재 유지→V2의 별도 derived DTS 및 method/source timebase/SPS/picture-timing/decode ordinal/PTS/source generation 결속→실제 MP4 SEI/SPS와 비교. 근거 불충분은 UNKNOWN 및 필수 Gate FAIL. File 입력 원본 DTS와 혼용 금지.
- VP01-BC-R01: 실제 Application ValidationController에 14phase 연결. 별도 C++ PhaseGate/Node Runner 단기 반례는 순서·최초 실패·후행 NOT_RUN·기한·원본보호/컴파일/Runtime사용 한도·75프레임/15fps·dup/drop·Manifest 변조를 검사한다. 이 도구 검사는 제품 Runtime 성공 증거가 아니다.
- VP01-BC-R02: 위 직접 필수 Gate 및 원본보호가 모두 PASS일 때만 동일 archive의 validation executable 1회, 600초 cleanup 포함. 정상30초, 2Sources/8→10구독, 실제 allocation 압박, 소비자/Source 범위, 같은 Budget 수동복구1, 각 Source 네트워크2×75프레임, actualORT/Recording V2/SQLite·GLib·SDK Owner 및 RSS/독립 Manifest. 운영 default disabled, 30분/120분/UI 미실행.

직접 최종 묶음은 V2 file/capture V1/Writer prefix, Runner·Phase negative, WebRTC 정상·오류·반복·Start실패·Stop경쟁, Analysis 선택 손실, Recording 복구, 두 Source Envelope, 변경 SourceFailed 관측 callback과 Admission 대표 범위를 실행한다. 독립 직접 검사는 각 격리 경로·프로세스 종료가 확인되는 범위에서 결과를 수집한다. 필수 실패 이후 통합 Runtime은 NOT_RUN이며 남은 직접 한도를 추가하지 않는다.

VP01-BC-E01 fixture 설정: RTSP IDR14frame(15fps에서 nominal14/15초), File IDR15frame. 실제 관측의 최대15frame/1초 Gate는 불변이며 14frame 설정만으로 PASS하지 않는다. VP01-BC-FV2-03은 buffering-period SEI의 실제 SPS ID/initial delay 검증과 다음 AU cpb restart도 결속한다.

VP01-BC-FV2-04: Ready의 V2 실제 파일 검사와 version별 envelope 크기, Catalog source-binding exact 비교/retained byte 계상에 V2를 포함. 정상 Ready 재처리와 재계산 hash를 갖는 STTS 변조의 publish 이전 거부를 같은 최종 직접 묶음에서 검증한다. V1-only seek/visual/derived native 소비자는 V2를 unsupported로 유지한다.

VP01-BC-R03: 통합 Runtime의 SDK causal gate가 요구하는 MediaOwner 적격성을 새 archive에서 `gstreamer_media_owner_probe` two-cycles/concurrent 두 대표 경계로 확인한다. 정상 실제 SDK prepare→unprepare→weak release 및 callback/close 경계를 재사용하며 75프레임 네트워크 결과로 승격하지 않는다.

VP01-R02 사전 정의: 동일 30AU 입력의 V1/V2 Writer StopObserved 반환(완료/outcome/accepted Packet/finalized Segment/cancelled/durable/catalog/reservation 및 호출·반환 monotonic 시각)을 기록하고, 실제 Catalog 두 Segment의 중복 없는 ordinal1..30 및 파일 Sample 합30을 교차 검증한다. V2 Generation/Prefix 불일치·음수/Overflow·불완전 MP4·실제 publish 충돌의 확정 Prefix 보존을 직접 검사한다. 기존 V1 결과·계약은 변경하지 않는다. WebRTC 정상/실패/복구/반복/경쟁·SDK weak owner, Analysis 실제 선택 손실, 두 Source 30AU/2IDR, 80초/1200frame 입력을 첫 통합 묶음에 포함한다. Runtime 정상30초는 별도로 각 Source의 해당 구간450AU 이상·PTS기간과 결속한다. 정상·오류·경계는 focused 안정화 범위이며 30분/120분/UI는 승인 밖 NOT_RUN이다. Runtime Gate에는 필수 직접 case 누락/중복·Source/Binary/Archive 불일치 반례와 별도 프로세스 Manifest Readback을 포함한다.

VP01-R02 Batch2 원인 기반 영향 정의: 실제 MP4 SPS에서 nal_hrd_present=0이 관측되어 x264enc의 전용 nal-hrd=vbr 속성으로 Fixture 설정을 바로잡는다. 동일 GStreamer1.28.1 Source에서 nicesrc는 PLAYING locked 상태이며 TransportReceiveBin READY→NULL에서만 해제됨을 확인했으므로 제품/Peer의 전체 NULL 완료 뒤 Close를 검증한다. SDK 내부 Mutex를 취득하거나 직접 FD를 닫지 않는다. 첫 묶음 Binary의 기존 경고를 읽기 전용 interpose 관측기로 재현해 Agent/Socket/FD를 결속하는 진단은 Batch2 안에서 별도 OBSERVED이며 수정 제품 PASS에 합산하지 않는다.

R02 최종 직접 묶음 정의: READY 뒤 nicesrc NULL 완료 → Close → 전체 NULL 경계를 제품·Peer에서 함께 확인한다. SDK weak notification은 실패 때도 출력한다. 기존 실패 원문을 보존하며 V2 Mux 캡처의 고정 단계/코드를 그대로 보고한다. baseline FD 진단은 설치 GLib의 select EBADF와 NiceAgent socket FD를 결속해야 적격이며 제품 PASS 수와 분리한다. 모든 필수 직접 결과와 진단 적격 전 Runtime 금지.

R03 `VP01-R03-DTS-01` (내부 Writer, UI 해당 없음): V2 Original DTS가 없는 H.264 AU에서만 h264parse → h264timestamper 1.28.1 → identity(single-segment) → mp4mux를 사용한다. 원본 DTS null, HRD/SEI·SPS/PPS·AU order·Source/Generation·실측 Mux DTS·실제 MP4의 결속을 요구한다. SDK weak owner/buffer notification과 입출력 수를 EOS/Stop 후 대조한다. 충분한 근거 없는 입력·reordering·순서/PTS·SPS/PPS·timebase·overflow·Mux/Evidence mismatch·Generation 혼입은 부적격이다. V1과 DTS-present File V2, Finalization 실패 prefix, WebRTC/Analysis/Admission, 두 Source Envelope, Controller gate를 같은 직접 묶음에서 검증한다. 직접 Gate 전부 PASS 후에만 기존 단회600초 Runtime으로 진행한다. State45/Recovery/GENERAL_MEDIA120/전체UI는 이번 범위에서 미실행이다.
R03 Runner 정리 경계: 소유 프로세스 종료 뒤 GStreamer 캐시의 확인된 Homebrew Plugin 링크만 unlink하고 대상 바이트 불변을 대조한다. Manifest는 링크 없는 실제 보존 파일을 검증한다. 외부 링크 대상·소유 불명 링크는 삭제하지 않고 FAIL한다.
R03 `VP01-R03-SOURCE-02`: 실제 AVC NAL 길이389의 prefix `00000185`를 Annex-B IDR로 오판한 실패를 보존한다. Source는 실제 Sample Caps의 stream-format/codec_data NAL 폭으로 구문을 선택하며 known AVC를 Annex-B로 재해석하지 않는다. 길이1/2/3/4, H264 IDR/non-IDR, H265 IRAP/non-IRAP, Annex-B, 잘린 payload의 직접 반례와 실제 두 Source Envelope/Recording/각 소비자를 함께 검증한다.

### VP01 R04 Application RTSP Startup 통합 경계

- `VP01-R04-START-01`: `vp01_application_startup.test.cpp`의 실제 custom-context 제품 RTSP server와 SourceWorker. 기본 Context 미구동 반례는 기존 3000ms 샘플 timeout·Packet0·Admission 거절0으로 실패해야 한다. Fixture 전용 Context Dispatch 뒤 DESCRIBE/SDP/SETUP/PLAY·RTP·Parsed AU·실제 Source/SharedStream 전달은 성공해야 한다. Port Listen은 Sample Ready를 대신하지 않는다.
- `VP01-R04-START-02`: 실제 RTSP/File 두 Source와 서로 다른 Generation, Global32MiB, 첫 Packet CapExceeded의 SourceInput 귀속, Startup/Stop 경합·Stop 이후 Callback 없음·등록/Charge 반환을 검사한다.
- `VP01-R04-INTEGRATED-01`: 기존 topology를 기본 MainLoop 없이 실행하고 Recording V2, WebRTC, Analysis/Admission 영향을 함께 검사한다. 제품412파일/Binary/Archive가 동일한 이전 직접 결과는 실행 Binary와 의존성 SHA가 같은 항목만 재사용한다.
- `VP01-R04-RUNNER-01`: 3개 직접 묶음, 진단1회/최종1회, 합산1200초 한도를 검사한다. 최종 실행은 원인 반례·영향 회귀 PASS 후에만 허용하며 기존 600초 단회 상한도 유지한다. 실패 전파·NOT_RUN·Manifest·Cleanup Gate는 유지한다.
- 네 영역 매핑: 위 직접 검사는 안정화에 해당한다. 최종 VP01 Runtime은 승인된 단기 통합 검사이며, 30분/120분/UI 전체 검증으로 승격하지 않는다. UI 없는 내부 Fixture 변경이므로 UI 신규 Case는 없다.

### VP01 R05 요청 결속·Application Recording 직접 정의

- `VP01-R05-CONSUMER`: 실제 RTSP/WebRTC 소비자 rtsp0→rtc0 순서. 정상 decoded frame, 정확한 Source/Generation/Allocation request, 실제 CapExceeded, failure publication, service 제거, pressure 반환, producer 지속, 다른 Source 정상. 별도 동시 Global 고갈의 두 Owner 실패를 구별한다. UI/장시간 미대상.
- `VP01-R05-RECORDING`: 실제 RTSP/File 두 Source, Application과 동일 RuntimeStorage/Retention/Writer factory. 미등록 정책 반례의 Writer 거절과 Source별 집계/accepted0, Supervisor 등록 후 accepted>0·segment·native V2 readback·원본/파생 DTS, 최종 owner0. 기존 recorder-live의 실패 prefix/manual recovery 직접 증거를 함께 사용한다.
- R05 Controller: 위 두 직접 검사와 기존 phase-order/runner-gates, startup/roles 영향 회귀가 적격이어야 단회 최종 Runtime 진입. 정상 30초에 실제 Catalog V2 파일 readback과 양쪽 accepted>0를 요구한다. Source/Queue만으로 Recording PASS 금지. Phase6→7 pressure0 및 실제 target service 제거, 요청별 개별 조건 기록. Phase8–14 미실행은 NOT_RUN.
- 관측 TU는 원본 Budget/Writer/Session 소스에서 observation만 추가해 별도 링크한다. 원본 정상 Binary/Archive 유지, 생성기·원본·생성 TU·object·Controller hash를 결속한다. 판정값/반환값/Cap/Lock Order를 변경하지 않는다.

R05 표적 검사는 모든 live callback이 제품/SDK lock 밖에서 다음 실제 Packet을 보유한 채 event barrier에 도착하고, 비표적 Source가 appsink pull 반환 뒤 Input checkpoint에 도착한 것을 확인한다. 준비 500ms/대기 1초 한도, Timeout UNKNOWN/FAIL, 실제 Reserve 뒤 pressure storage 반환 후 즉시 해제. 이 명시적 시험 순서 제어는 운영 Producer blocking 정책 변경이 아니다. 별도 무제어 Global 고갈 검사에서는 두 독립 Owner의 실제 거절을 보존한다.

### VP01 R06 비동기 준비와 통합 진입 경계

- `VP01-R06-READINESS`: 실제 SourceView 등록·Retention 정책·RecordingSession/Writer를 사용한다. 정상 등록/Keyframe 전 NOT_READY/실제 Keyframe Writer 시작/첫 Accepted/준비 PASS/정책 미등록/등록 오류/Keyframe Deadline 분류/Writer 실제 Start 실패/Stop 선행/이전 Generation/Callback 선행 후 관측/Callback 중 Stop/새 Owner Accepted0을 각각 검사한다. Writer Ready 직후 accepted0도 별도 관측하며 첫 Accept와 혼합하지 않는다. Deadline 반례는 기존 90초 기한의 만료 입력을 평가하고 장시간 sleep으로 재현하지 않는다. 실제 Callback을 제품 lock 밖 조건변수로 보류하는 종료 경쟁은 SDK Mutex를 잡지 않는다.
- `VP01-R06-SOURCE-RECOVERY`: 실제 File Source Cache allocation의 CapExceeded, pressure 반환·SourceFailure 제거, 같은 Budget State와 새 Source Generation으로 수동 재생성 1회, 최종 Owner/Budget0. 기존 두 Source/독립 소비자 실패 증거와 함께 해석한다.
- `VP01-R06-EXTERNAL`: 실제 SigLIP2 tokenizer/텍스트 추론/lower/digest 경로. 전체 SDK Lifetime 적격성은 단회 Application 종료 뒤의 독립 External Gate에서 별도로 확인한다.
- Phase4는 준비 snapshot 이후 accepted 증가, reject 증가0, Source별 신규 finalized segment와 실제 V2 file/catalog를 요구한다. Phase10도 새 Owner/Generation 준비를 다시 확인한다. Phase6–8 pressure는 요청별 객체 게시로 이전 요청의 완료가 새 요청을 충족시키지 못한다.
- Runner 한도는 R06에 한해 직접3묶음, 진단0, 최종1/600초(cleanup 포함)이며 진단 실행·한도 증가·재실행을 거부한다. 수정 Binary 의존 직접 검사는 다시 실행하고 동일 의존성의 과거 증거는 provenance를 유지해 재사용한다.
- 네 영역 매핑: 위는 focused 안정화 및 승인된 단기 통합. State45/Recovery/GENERAL_MEDIA120/30분/120분/실제 UI/Release는 미승인 NOT_RUN/HOLD. 내부 Observer에는 제품 UI Case를 추가하지 않는다.

R06 직접1 실패 후 영향 정의: 설치 libc++ vector allocator 교체가 빈 pointer/0을 반환하는 실제 경로에서 PacketBudgetAllocator가 Header를 역참조해 SIGSEGV. 제품 deallocate의 null 반환을 안전한 no-op으로 제한하고, 할당된 non-null zero-size Header는 원래 Release를 수행한다. 서로 다른 enabled Budget 간 빈/비어있지 않은 Packet 대입·enabled→disabled 대입·zero-size 실제 할당 반환을 검증한다. 제품 header 변경으로 fresh 전체 Archive/Binary와 28 직접 필수 Case를 새 Source에 다시 결속하며 과거 제품 성공은 역사 증거로만 유지한다.

R06 직접3 영향 정의: Readiness fixture도 실제 RecordingRuntimeStorage Open/WriterOptions/Finish와 수명이 유지되는 root를 사용한다. 실제 StopSource가 이전 Priming payload를 회수한 뒤 새 Recorder의 accepted0을 확인하고, 실제 새 Callback으로 Ready를 검증한다. 이는 이전 캐시 재생을 금지하는 제품 변경이 아니다. 앞 묶음 Retention 거절/accepted0은 실패 원문으로 유지한다.

### VP01 R07 Writer progression / reservation 경계

- `VP01-R07-PROGRESSION`: 실제 Recorder/Retention/RuntimeStorage/V2 Writer. 종전 expected_segment_bytes=1에서 첫Keyframe 수락→후속Delta 실제 예약소진→정상Prefix Finalize→다음실제IDR 재개. 실제 RESERVED/overhead/payload/Owner/Generation/Segment 및 동일callback 순서를 확인한다. 정상구성은 제품동일64MiB Storage 예상예약, 20실제AU 연속수락·1초Keyframe rotation·2확정Segment·exact ordinal2..21·nativeMP4/catalog/metadata/size/SHA. Packet Global32MiB와 Storage 예약은 별개다.
- `VP01-R06-READINESS` R07 영향: 정상 진행 검사를 유지하고 독립 그룹별 실패를 수집한다. 미등록policy/등록오류/실제WriterStart실패/Stop선행/oldGeneration/stop경쟁/lateObserver/중복Ready, actual Writer 실패의 readiness 전파를 확인한다. API반환/Accepted/Finalized 단위는 그대로다.
- `VP01-R07-ALLOCATOR`: nullptr0 no-op와 실제 allocate0(non-null) Header/Reservation 반환을 구분. 정상할당/이동/복사/실제OOM rollback/commit직전Close/duplicate ticket/State owner수명·최종drain. raw pointer 이중해제는 유효계약이 아니므로 실행하지 않는다.
- V1/V2 timestamp·duration·generation·actual MP4 변조/Finalization충돌과 acceptedprefix는 같은제품/의존Binary의 R06 직접증거를 재사용한다. Source/Binary가 달라지면 재사용하지 않는다.
- 네영역: focused와 조건부단회600초통합만 승인. 장시간/UI/Release 미승인; 내부검증으로UI대체안함. Runtime preflight는 새 progression/allocator/readiness/기존필수case 모두PASS일때만 허용, 실패후NOT_RUN/cleanup/독립manifest 유지.


### 일반 녹화의 15fps 원본 DTS File Evidence V2

- FE15-WRITER. 기존 GStreamer 1.28.1 기본 MP4 구성에서 비실시간 H.264 AVC/AU 1280×720, 15/1 입력을 대상으로 한다. 입력과 파일 SPS, 연속 수락 Ordinal, Generation, 모든 원본 DTS·PTS, VCL, mux 표본 및 파일 해시를 확인한다. Movie 3000과 Track 1500에서 표본당 100 Track tick, 단일 정상 edit와 무재정렬 조건에만 일반 V2를 발급한다. 증명 부재 입력도 기존 녹화 종료 규칙을 따른다.
- FE15-VISUAL. 주기 색인의 원본 프레임을 선택할 때 채널·원본·세대·Ordinal·PTS와 파일 표본을 연결하고 현재 원본 FD에서 재검증·디코딩한다. VP01의 DTS 재구성 경로와 Event Snapshot은 기존 범위다.
- FE15-FRAME. 실제 검색 범위와 현재 원본에서만 PNG를 생성한다. 원본 증명이 없으면 Partial 규칙을 적용한다. V1 동일 시간척도·손상 반례, V2의 범위·해시·원본 시각·세대·편집 및 MP4 표 변조 거부는 기존 기준을 따른다. 직접 검증은 내부 Writer·Visual Source·Evidence Package 진입점을 사용한다. 전체 제품 관측은 최종 통합 후보에서 별도 판정한다.

- FE15-OPTION / VP01-BC-FV2-01. validation_file_evidence_v2의 기본값 false는 일반 Writer, true는 VP01 증명 수집기를 선택한다. 동일한 비실시간 적격 15fps 입력은 양쪽에서 V2를 발급한다. 원본 DTS가 있는 같은 15개 AU에 live descriptor를 적용하면 일반 경로는 미발급, VP01 경로는 실파일 V2가 기대값이다. 원본 DTS 한 개가 빠지고 HRD 근거도 없는 VP01 입력은 녹화만 확정한다. 일반 30fps 3000/3000 입력은 V1 발급과 위조 sample hash 거부를 확인한다.
- VP01-BC-FV2-04. V2 Ready의 Catalog 없는 게시 거부와 재시작 시 실제 MP4 검증을 각각 확인한다. 후자는 정확한 order 예약과 Segment 경로로 Ready를 영속화하고 SHA를 다시 계산한 STTS 변조본을 전달한다. 실파일 불일치 오류, 새 Finalize mutation 0건, final 부재, partial 및 Ready 보존이 합격 기준이다. 두 항목은 내부 단기 직접 검사에 해당한다.

SAFE-009·MEDIA-013의 WebRTC 시작 회귀는 HTTP ID 복사를 코어 등록 직후 거절한다. 지속 할당 거절 중 구독·세션·소스 수를 복원하고 다른 lease와 같은 ID의 후속 등록을 보호해야 한다. 일반 HTTP와 WHEP는 실제 생성·삭제 및 오류 응답을 확인한다. 이전 PLAYING 전이가 실패해도 새 READY 요청을 시도한다. 확인된 READY 이후 ICE 종료 및 최종 NULL 확인이 필요하며, 미확정 시 격리를 유지한다. CLIENT-002 정상 종료에 이어 CLIENT-005·019·020·021 및 MEDIA-016·017을 동일 서버에서 확인한다. SDK 종료 미확정 시에는 위 6046행의 부분 시작·격리 계약과 `quarantine-oom` 사례에 따라 재시작을 요구한다. `final-null`은 최종 상태 요청 실패, 제한 시간 안의 비동기 완료·미완료, 현재 및 대기 상태 불일치에서 참조 반환 또는 격리를 판독한다.

## 현행 기능 등록 승인 범위

| 기능 ID | 대상 버전 | 등록 종류 | 120분 | 승인 범위 | 비범위 |
| --- | --- | --- | --- | --- | --- |
| `UI-001` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 / 진입 후 제품 시작 route로 이동 | 기존 기능 범위와 검증 영역 유지 |
| `UI-002` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /setup 최초 관리자 설정 화면 | 기존 기능 범위와 검증 영역 유지 |
| `UI-003` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /login 로그인 화면 | 기존 기능 범위와 검증 영역 유지 |
| `UI-004` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /password/change 비밀번호 변경 화면 | 기존 기능 범위와 검증 영역 유지 |
| `UI-005` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /logout 세션 종료 | 기존 기능 범위와 검증 영역 유지 |
| `UI-006` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /auth/whoami 현재 세션 확인 | 기존 기능 범위와 검증 영역 유지 |
| `UI-007` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /invite/setup 초대 기반 계정 설정 | 기존 기능 범위와 검증 영역 유지 |
| `UI-008` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /client/request-access 시청자 접근 요청 | 기존 기능 범위와 검증 영역 유지 |
| `UI-009` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/home 운영 Home | 기존 기능 범위와 검증 영역 유지 |
| `UI-010` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/dashboard 운영 Dashboard | 기존 기능 범위와 검증 영역 유지 |
| `UI-011` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/sources 채널 / 소스 관리 | 기존 기능 범위와 검증 영역 유지 |
| `UI-012` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/rules VA 룰 / 프로파일 / 이벤트 템플릿 관리 | 기존 기능 범위와 검증 영역 유지 |
| `UI-013` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/users 사용자 관리 | 기존 기능 범위와 검증 영역 유지 |
| `UI-018` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /lab, /lab/rules, /lab/import, /webrtc/test 제품 UI 미제공 / 404 | 기존 기능 범위와 검증 영역 유지 |
| `UI-019` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 light/dark theme-aware 공통 UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-020` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 desktop 반응형 화면 | 기존 기능 범위와 검증 영역 유지 |
| `UI-047` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/sources ONVIF credential gate | 기존 기능 범위와 검증 영역 유지 |
| `UI-049` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/rules ReEntry cross-zone review control | 기존 기능 범위와 검증 영역 유지 |
| `UI-052` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/events Operational Action Pack | 기존 기능 범위와 검증 영역 유지 |
| `UI-053` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/events Rule What-if Preview | 기존 기능 범위와 검증 영역 유지 |
| `UI-073` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V330 Step 9 Source Reliability Search and Metrics UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-074` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V330 Step 10 Ops Backup and Recovery Source Handoff UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-075` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V340 Step 6 Ops Continuity Drill Workspace UI | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-003` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 auth mode token | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-004` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 auth mode session | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-005` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 users file 없음 또는 admin passwordHash 없음 시 setup 유도 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-007` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 passwordless admin login 금지 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-011` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 invite token hash 저장 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-016` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 session cookie 로그인 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-017` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 현재 사용자 whoami 조회 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-018` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 사용자 생성 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-019` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 사용자 수정 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-020` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 사용자 삭제 또는 비활성화 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-021` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 사용자 활성화 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-022` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 사용자 비밀번호 초기화 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-023` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 마지막 admin 비활성화 방지 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-024` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 role: admin | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-028` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scope: ops 읽기 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-029` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scope: source/rule 쓰기 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-030` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scope: client/view 접근 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-031` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scope: lab 읽기 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-032` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 Lab API operator 또는 lab:read guard | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-033` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 초대 생성 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-034` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 초대 수락 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-035` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 초대 만료/무효 처리 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-036` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 client 접근 요청 생성 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-037` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 client 접근 요청 승인 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-038` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 client 접근 요청 거절 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-039` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 승인 전 client self-signup scope 미부여 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-040` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 route guard | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-041` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 API 권한 guard | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-042` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 CORS / origin guard | 기존 기능 범위와 검증 영역 유지 |
| `SRC-001` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 file source 등록 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-006` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 source 목록 조회 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-008` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 source 생성 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-009` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 source 수정 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-010` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 source 비활성화 (DELETE) | 기존 기능 범위와 검증 영역 유지 |
| `SRC-011` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 source 활성/비활성 상태 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-012` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 source health 조회 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-013` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 source health bulk 조회 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-014` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 ONVIF import draft | 기존 기능 범위와 검증 영역 유지 |
| `SRC-015` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel bulk API | 기존 기능 범위와 검증 영역 유지 |
| `SRC-016` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 PublishedView 목록 조회 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-017` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 PublishedView 생성 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-018` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 PublishedView 수정 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-019` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 PublishedView 비활성화 (DELETE) | 기존 기능 범위와 검증 영역 유지 |
| `SRC-020` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 PublishedView 활성/비활성 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-023` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 View별 viewer 접근 범위 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-024` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 View별 WebRTC client wrapper | 기존 기능 범위와 검증 영역 유지 |
| `SRC-025` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 View별 dashboard | 기존 기능 범위와 검증 영역 유지 |
| `SRC-026` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 View별 events | 기존 기능 범위와 검증 영역 유지 |
| `SRC-027` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 View별 metadata | 기존 기능 범위와 검증 영역 유지 |
| `SRC-028` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 Client preview as admin 표시 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-029` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer에게 source URL 비노출 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-030` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer에게 developer URL 비노출 | 기존 기능 범위와 검증 영역 유지 |
| `SRC-031` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 ONVIF credential binding/store gate | 기존 기능 범위와 검증 영역 유지 |
| `SRC-033` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V330 Step 2 Source Registry Snapshot and Identity | 기존 기능 범위와 검증 영역 유지 |
| `SRC-034` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V330 Step 3 Source Onboarding Quality Summary | 기존 기능 범위와 검증 영역 유지 |
| `SRC-035` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V330 Step 4 Reliability Timeline and Health History | 기존 기능 범위와 검증 영역 유지 |
| `SRC-038` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V330 Step 7 client-safe source status context | 기존 기능 범위와 검증 영역 유지 |
| `SRC-039` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V330 Step 9 source reliability search metrics view model | 기존 기능 범위와 검증 영역 유지 |
| `SRC-040` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V330 Step 10 backup recovery source handoff view model | 기존 기능 범위와 검증 영역 유지 |
| `SRC-041` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V340 Step 3 recovery candidate package read model | 기존 기능 범위와 검증 영역 유지 |
| `SRC-042` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V340 Step 5 source health replay drift diff read model | 기존 기능 범위와 검증 영역 유지 |
| `SRC-043` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V340 Step 10 ONVIF real-device condition gate | 기존 기능 범위와 검증 영역 유지 |
| `SRC-044` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 2 live operations source graph projection | 기존 기능 범위와 검증 영역 유지 |
| `SRC-045` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 3 source recheck/recovery command candidates | 기존 기능 범위와 검증 영역 유지 |
| `SRC-046` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 5 source/view staged change candidate | 기존 기능 범위와 검증 영역 유지 |
| `SRC-047` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 11 ONVIF field evidence intake | 기존 기능 범위와 검증 영역 유지 |
| `SRC-048` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 12 source relation explanation context | 기존 기능 범위와 검증 영역 유지 |
| `SRC-049` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 2 SourceRegistry/PublishedView simulation input | 기존 기능 범위와 검증 영역 유지 |
| `SRC-050` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 4 command plan dry-run source candidates | 기존 기능 범위와 검증 영역 유지 |
| `SRC-051` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 5 source health impact diff | 기존 기능 범위와 검증 영역 유지 |
| `SRC-052` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 12 ONVIF simulation field evidence adapter | 기존 기능 범위와 검증 영역 유지 |
| `SRC-053` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 13 source simulation explanation context | 기존 기능 범위와 검증 영역 유지 |
| `SRC-054` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 2 site/source group contract | 기존 기능 범위와 검증 영역 유지 |
| `SRC-055` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 3 site-aware source registry projection | 기존 기능 범위와 검증 영역 유지 |
| `SRC-056` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 4 site health rollup source grouping | 기존 기능 범위와 검증 영역 유지 |
| `SRC-057` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 5 site impact graph source linkage | 기존 기능 범위와 검증 영역 유지 |
| `SRC-058` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 6 site simulation input source projection | 기존 기능 범위와 검증 영역 유지 |
| `SRC-059` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 7 cross-site readiness source scope | 기존 기능 범위와 검증 영역 유지 |
| `SRC-060` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 14 site/runbook field evidence source refs | 기존 기능 범위와 검증 영역 유지 |
| `SRC-061` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 15 source recheck pilot candidate | 기존 기능 범위와 검증 영역 유지 |
| `SRC-062` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 16 source outcome reconciliation | 기존 기능 범위와 검증 영역 유지 |
| `SRC-063` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V380 Step 14 ONVIF field connector evidence refs | 기존 기능 범위와 검증 영역 유지 |
| `SRC-064` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V380 Step 15 source readiness explanation context | 기존 기능 범위와 검증 영역 유지 |
| `SRC-065` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Step 11 ONVIF provider readiness status summary | 기존 기능 범위와 검증 영역 유지 |
| `SRC-066` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 ONVIF paired source/view save | 기존 기능 범위와 검증 영역 유지 |
| `SRC-067` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Step 15 staging restore validation source/view refs | 기존 기능 범위와 검증 영역 유지 |
| `SRC-068` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Step 17 field evidence source approval boundary | 기존 기능 범위와 검증 영역 유지 |
| `RULE-001` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/rules VA rule/channel analysis setting 목록 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-002` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/rules event template 목록 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-003` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /ops/rules analysis profile 목록 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-004` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting 생성 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-005` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting 수정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-006` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting 삭제 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-007` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting 상세 보기 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-008` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting apply/active 상태 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-009` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting source 선택 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-010` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting event template 연결 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-011` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting analysis profile 연결 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-012` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting region geometry 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-013` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting line geometry 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-014` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting output URL 표시 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-015` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 channel analysis setting status 표시 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-016` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 vaRule numeric id 자동 생성 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-017` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 vaRule id 직접 입력 방지 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-018` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 event template 생성 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-019` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 event template 수정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-020` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 event template 삭제 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-021` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 event template 상세 보기 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-022` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 analysis profile 생성 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-023` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 analysis profile 수정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-024` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 analysis profile 삭제 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-025` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 analysis profile 상세 보기 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-026` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 detector: YOLO/ONNX | 기존 기능 범위와 검증 영역 유지 |
| `RULE-027` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 detector: dummy | 기존 기능 범위와 검증 영역 유지 |
| `RULE-028` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 profile FPS 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-029` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 profile queue 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-030` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 profile confidence 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-031` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 profile NMS 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-032` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 profile input size 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-033` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 profile tracking category 표시 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-034` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 tracker none | 기존 기능 범위와 검증 영역 유지 |
| `RULE-040` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 tracker=none이면 Re-ID off 강제 또는 거부 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-054` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: default | 기존 기능 범위와 검증 영역 유지 |
| `RULE-055` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: road | 기존 기능 범위와 검증 영역 유지 |
| `RULE-056` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: retail | 기존 기능 범위와 검증 영역 유지 |
| `RULE-057` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: park | 기존 기능 범위와 검증 영역 유지 |
| `RULE-058` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: indoor | 기존 기능 범위와 검증 영역 유지 |
| `RULE-059` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: lobby | 기존 기능 범위와 검증 영역 유지 |
| `RULE-060` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: platform | 기존 기능 범위와 검증 영역 유지 |
| `RULE-061` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: entrance | 기존 기능 범위와 검증 영역 유지 |
| `RULE-062` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: doorway | 기존 기능 범위와 검증 영역 유지 |
| `RULE-063` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: parking | 기존 기능 범위와 검증 영역 유지 |
| `RULE-064` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: elevator | 기존 기능 범위와 검증 영역 유지 |
| `RULE-065` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 scenario preset: custom | 기존 기능 범위와 검증 영역 유지 |
| `RULE-066` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 intrusion-dwell zone 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-067` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 intrusion-dwell candidate time 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-068` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 intrusion-dwell dwell time 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-069` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 intrusion-dwell cooldown 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-070` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 re-entry polygon zone 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-071` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 re-entry window 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-072` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 re-entry cooldown 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-073` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 wrong-direction line geometry 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-074` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 wrong-direction allowed direction 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-075` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 wrong-direction cooldown 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-076` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 intrusion-after-line-crossing trigger line 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-077` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 intrusion-after-line-crossing crossing direction 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-078` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 intrusion-after-line-crossing target zone 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-079` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 intrusion-after-line-crossing max delay 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-080` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 intrusion-after-line-crossing dwell 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-081` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 intrusion-after-line-crossing cooldown 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-082` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 loitering target zone 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-083` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 loitering min dwell 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-084` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 loitering movement radius 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-085` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 loitering trajectory points 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-086` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 loitering cooldown 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-087` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 loitering ground-plane 옵션 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-088` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 zone-occupancy target zone 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-089` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 zone-occupancy threshold 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-090` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 zone-occupancy min dwell 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-091` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 zone-occupancy cooldown 설정 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-092` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 duplicate id 검증 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-093` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 missing template/profile 검증 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-094` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 inactive template/profile 검증 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-095` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 source mismatch 검증 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-096` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 inactive channel/View 검증 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-097` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 client view 권한 없음 검증 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-098` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 va-rule not allowed 검증 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-099` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 existing connection allowed rule 검증 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-100` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 same channel/priority conflict 검증 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-101` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 class mismatch 검증 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-105` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 3 rule follow-up command candidate boundary | 기존 기능 범위와 검증 영역 유지 |
| `RULE-106` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 5 rule follow-up staged change candidate | 기존 기능 범위와 검증 영역 유지 |
| `RULE-107` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 4 rule follow-up dry-run candidate | 기존 기능 범위와 검증 영역 유지 |
| `RULE-108` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 5 rule impact diff | 기존 기능 범위와 검증 영역 유지 |
| `RULE-109` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 10 Rule/VA what-if candidates | 기존 기능 범위와 검증 영역 유지 |
| `RULE-110` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 13 site-scoped Rule/VA what-if candidates | 기존 기능 범위와 검증 영역 유지 |
| `RULE-111` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Step 13 VLM review-to-rule draft bridge | 기존 기능 범위와 검증 영역 유지 |
| `EVT-001` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 ops runtime status 조회 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-002` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab runtime status 조회 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-003` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 ops source health 표시 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-004` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 ops diagnostics log tail | 기존 기능 범위와 검증 영역 유지 |
| `EVT-005` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 event post status | 기존 기능 범위와 검증 영역 유지 |
| `EVT-006` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 event storage status | 기존 기능 범위와 검증 영역 유지 |
| `EVT-007` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 event records 조회 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-012` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 evidence bundle token 발급 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-013` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 evidence bundle 조회 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-016` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 ops events status | 기존 기능 범위와 검증 영역 유지 |
| `EVT-017` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 alert deliveries 조회 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-018` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 alert delivery test | 기존 기능 범위와 검증 영역 유지 |
| `EVT-019` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 Operator event review 목록 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-021` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 Operator event review 상태/action 저장 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-022` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 audit log 조회 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-024` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 dashboard runtime 요약 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-025` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 dashboard source/channel 요약 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-026` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 dashboard VA 상태 요약 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-036` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM rule suggestion draft correlation state | 기존 기능 범위와 검증 영역 유지 |
| `EVT-038` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 Alert dry-run payload preview and delivery attempt log state | 기존 기능 범위와 검증 영역 유지 |
| `EVT-073` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V340 Step 3 EventRecord/audit context projection | 기존 기능 범위와 검증 영역 유지 |
| `EVT-074` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 2 EventRecord graph projection | 기존 기능 범위와 검증 영역 유지 |
| `EVT-076` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 12 incident/source relation explanation context | 기존 기능 범위와 검증 영역 유지 |
| `EVT-077` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 2 EventRecord simulation input | 기존 기능 범위와 검증 영역 유지 |
| `EVT-078` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 10 EventRecord what-if replay input | 기존 기능 범위와 검증 영역 유지 |
| `EVT-079` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 13 event risk simulation explanation context | 기존 기능 범위와 검증 영역 유지 |
| `EVT-080` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 5 EventRecord site impact graph aggregate | 기존 기능 범위와 검증 영역 유지 |
| `EVT-081` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 6 EventRecord site simulation input aggregate | 기존 기능 범위와 검증 영역 유지 |
| `EVT-082` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 13 EventRecord what-if by site aggregate | 기존 기능 범위와 검증 영역 유지 |
| `EVT-083` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 16 EventRecord outcome reconciliation | 기존 기능 범위와 검증 영역 유지 |
| `EVT-084` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V380 Step 12 EventRecord outcome observer | 기존 기능 범위와 검증 영역 유지 |
| `EVT-085` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V380 Step 13 EventRecord receipt reference | 기존 기능 범위와 검증 영역 유지 |
| `EVT-086` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V380 Step 15 outcome hint explanation context | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-002` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer live WebRTC session 생성 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-004` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer live ICE candidate 처리 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-005` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer live session 종료 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-006` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer dashboard 조회 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-007` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer events 조회 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-008` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer metadata 조회 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-009` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 live layout preference 저장 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-010` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 live layout preference 조회 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-013` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer에게 Lab navigation 숨김 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-014` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer에게 raw JSON 비노출 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-015` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer에게 debugCounters 비노출 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-016` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer에게 BBox diagnostics 비노출 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-017` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 viewer에게 rule/profile editor 비노출 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-018` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 admin client preview 표시 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-019` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 video viewport 표시 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-020` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 video control 표시 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-021` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VA overlay 표시 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-022` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 status/caption 표시 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-023` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 Client-safe incident digest API/UI | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-024` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 Client-safe follow-up digest API/UI | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-025` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V310-S04 Client-safe event digest API/UI | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-026` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V310-S05 Scoped Integrator Search API | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-027` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V320 Step 9 Client-safe resolution digest API/UI | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-028` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V330 Step 7 Client-safe source status digest API/UI | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-029` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V340 Step 8 client-safe maintenance digest API/UI | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-030` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 2 client impact graph projection boundary | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-031` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 8 client impact forecast API/UI | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-032` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 9 client-safe operations notice API/UI | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-033` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 5 client impact diff | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-034` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 9 client notice preview | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-035` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 5 site impact client summary boundary | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-036` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 7 affected client refs boundary | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-037` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 12 site/view group client notice preview boundary | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-038` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 15 notice queue pilot candidate | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-039` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 16 client impact outcome reconciliation | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-040` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V380 Step 11 client-safe action notice preview API/UI | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-041` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V380 Step 12 client impact outcome observer | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-042` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V380 Step 13 client-safe receipt redaction | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-002` | v4.6.0 | change | 필수 | VMS-BUNDLE의 공유 파일 변경 후 generic WebRTC session | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-003` | v4.6.0 | change | 필수 | VMS-BUNDLE의 공유 파일 변경 후 WHEP session | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-004` | v4.6.0 | change | 필수 | VMS-BUNDLE의 공유 파일 변경 후 WHIP publish session | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-005` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 WebRTC SDP offer 생성 | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-006` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 WebRTC SDP answer 수신 | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-007` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 WebRTC ICE candidate 수신 | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-008` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 WebRTC session 삭제 | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-016` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 H.264 sample playback | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-019` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 DataChannel metadata 송신 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-001` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 /lab/analysis/capabilities 조회 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-002` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab analysis profile 목록 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-003` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab analysis profile 생성 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-004` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab analysis profile 수정 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-005` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab analysis profile 삭제 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-006` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab analysis rule 목록 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-007` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab analysis rule 생성 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-008` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab analysis rule 수정 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-009` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab analysis rule 삭제 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-010` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab va-rule 목록 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-011` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab va-rule 생성 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-012` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab va-rule 수정 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-013` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab va-rule 삭제 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-014` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 analysis image endpoint | 기존 기능 범위와 검증 영역 유지 |
| `LAB-015` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 metadata stream | 기존 기능 범위와 검증 영역 유지 |
| `LAB-016` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 WS VA metadata /ws/va-metadata | 기존 기능 범위와 검증 영역 유지 |
| `LAB-017` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 analysis tap 목록 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-020` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 tap metadata stream | 기존 기능 범위와 검증 영역 유지 |
| `LAB-021` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 tap metadata endpoint | 기존 기능 범위와 검증 영역 유지 |
| `LAB-022` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 tap bbox diagnostics | 기존 기능 범위와 검증 영역 유지 |
| `LAB-023` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 tap state dump | 기존 기능 범위와 검증 영역 유지 |
| `LAB-024` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 tap metrics dump | 기존 기능 범위와 검증 영역 유지 |
| `LAB-025` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 tap events | 기존 기능 범위와 검증 영역 유지 |
| `LAB-026` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 tap snapshot jpg | 기존 기능 범위와 검증 영역 유지 |
| `LAB-027` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 tap overlay jpg | 기존 기능 범위와 검증 영역 유지 |
| `LAB-028` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 global metadata endpoint | 기존 기능 범위와 검증 영역 유지 |
| `LAB-029` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 global bbox diagnostics | 기존 기능 범위와 검증 영역 유지 |
| `LAB-030` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 global state dump | 기존 기능 범위와 검증 영역 유지 |
| `LAB-031` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 global metrics dump | 기존 기능 범위와 검증 영역 유지 |
| `LAB-032` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab files 조회 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-033` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab reports 조회 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-034` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab report content 조회 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-036` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM recommendation engine | 기존 기능 범위와 검증 영역 유지 |
| `LAB-037` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM install/connection dry-run contract | 기존 기능 범위와 검증 영역 유지 |
| `LAB-038` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM profile storage API contract | 기존 기능 범위와 검증 영역 유지 |
| `LAB-042` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM privacy transfer guard contract | 기존 기능 범위와 검증 영역 유지 |
| `LAB-044` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM Rule suggestion candidates | 기존 기능 범위와 검증 영역 유지 |
| `LAB-051` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM profile invalid-case matrix | 기존 기능 범위와 검증 영역 유지 |
| `LAB-126` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 incident-to-rule provenance save/readback | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-003` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 SSE metadata schema 유지 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-004` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 WS metadata schema 유지 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-010` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 SourceRegistry API 계약 유지 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-011` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 PublishedView API 계약 유지 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-012` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 Rule/Profile 저장 payload 계약 유지 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-013` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 vaRule=<id> 호출 정책 유지 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-015` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 lab 개발 UI 제품 화면 embed 금지 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-017` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 구 /lab 제품 UI route 404 처리 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-019` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 auth material 비노출 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-020` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 운영 UI와 client UI 권한 경계 분리 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-025` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM default-off / no runtime auto-start | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-027` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM cloud external transfer opt-in 필수 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-028` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM prompt/raw response/credential/source redaction | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-029` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM sidecar와 외부 event/metadata 분리 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-035` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 VLM cloud provider credential/redaction boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-069` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V280-S06 client-safe follow-up digest boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-096` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V310-S04 client-safe event digest boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-110` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V320 Step 9 client-safe resolution digest boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-119` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V330 Step 7 client-safe source status digest boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-140` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V350 Step 6 Ops command workspace UI boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-190` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V380 Step 11 Client-safe Action Notice Preview redaction boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-217` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Analysis Registry failed-write no-publish boundary | 기존 기능 범위와 검증 영역 유지 |
| `OPS-098` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V340 Step 8 Client-safe Maintenance Digest 게이트 | 기존 기능 범위와 검증 영역 유지 |
| `OPS-120` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V360 Step 6 Safe Apply Readiness Gate 게이트 | 기존 기능 범위와 검증 영역 유지 |
| `OPS-135` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V370 Step 7 Cross-Site Safe Apply Readiness 게이트 | 기존 기능 범위와 검증 영역 유지 |
| `OPS-170` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Step 11 ONVIF provider status gate | 기존 기능 범위와 검증 영역 유지 |
| `OPS-171` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 ONVIF source/view atomicity gate | 기존 기능 범위와 검증 영역 유지 |
| `OPS-172` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Step 13 VLM draft bridge decision gate | 기존 기능 범위와 검증 영역 유지 |
| `OPS-173` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 VLM promotion trust boundary gate | 기존 기능 범위와 검증 영역 유지 |
| `OPS-174` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Step 15 backup/recovery validation handoff gate | 기존 기능 범위와 검증 영역 유지 |
| `OPS-175` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Step 16 action execution deferral gate | 기존 기능 범위와 검증 영역 유지 |
| `OPS-176` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Step 17 field evidence bridge gate | 기존 기능 범위와 검증 영역 유지 |
| `OPS-177` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Re-ID readiness consistency gate | 기존 기능 범위와 검증 영역 유지 |
| `OPS-184` | v4.6.0 | change | 비대상 | VMS-BUNDLE의 공유 파일 변경 후 V390 Analysis Registry durable write gate | 기존 기능 범위와 검증 영역 유지 |
| `VMS-BUNDLE` | v4.6.0 | new | 비대상 | 동일 출처 번들 배포와 역할별 접근, 본문 바로가기 | 기존 메뉴·미디어 처리 |
| `UI-014` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Operator Event Review Inbox | 기존 기능 범위와 검증 영역 유지 |
| `UI-015` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /client/live 시청자 Live | 기존 기능 범위와 검증 영역 유지 |
| `UI-016` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /client/dashboard 시청자 Dashboard | 기존 기능 범위와 검증 영역 유지 |
| `UI-017` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /client/events 시청자 이벤트 route | 기존 기능 범위와 검증 영역 유지 |
| `UI-022` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm VLM 설치/연결 준비 | 기존 기능 범위와 검증 영역 유지 |
| `UI-023` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm VLM profile 저장 | 기존 기능 범위와 검증 영역 유지 |
| `UI-024` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm VLM Privacy/전송 guard | 기존 기능 범위와 검증 영역 유지 |
| `UI-025` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm PC capability/recommendation 요약 | 기존 기능 범위와 검증 영역 유지 |
| `UI-026` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm local model dry-run 후보 선택 | 기존 기능 범위와 검증 영역 유지 |
| `UI-027` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm cloud connection dry-run 후보 선택 | 기존 기능 범위와 검증 영역 유지 |
| `UI-028` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm profile 활성화/fallback/disable control | 기존 기능 범위와 검증 영역 유지 |
| `UI-029` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm profile 삭제 action | 기존 기능 범위와 검증 영역 유지 |
| `UI-030` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm evaluation/prompt profile 표시 | 기존 기능 범위와 검증 영역 유지 |
| `UI-031` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm raw details 접힘 영역 | 기존 기능 범위와 검증 영역 유지 |
| `UI-032` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events VLM review detail control | 기존 기능 범위와 검증 영역 유지 |
| `UI-033` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm VLM runtime status panel | 기존 기능 범위와 검증 영역 유지 |
| `UI-034` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/vlm VLM evaluation result workflow | 기존 기능 범위와 검증 영역 유지 |
| `UI-035` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events VLM review action workflow | 기존 기능 범위와 검증 영역 유지 |
| `UI-036` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/rules VLM Rule suggestion draft workflow | 기존 기능 범위와 검증 영역 유지 |
| `UI-037` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Event Action and Incident Workflow | 기존 기능 범위와 검증 영역 유지 |
| `UI-038` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Alert Dry-run and Delivery Attempt Log | 기존 기능 범위와 검증 영역 유지 |
| `UI-039` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Semantic Incident Search | 기존 기능 범위와 검증 영역 유지 |
| `UI-040` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Incident Timeline Graph | 기존 기능 범위와 검증 영역 유지 |
| `UI-041` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Explainable Incident Brief | 기존 기능 범위와 검증 영역 유지 |
| `UI-042` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Similar Incident Lookup | 기존 기능 범위와 검증 영역 유지 |
| `UI-043` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Redacted Incident Evidence Bundle | 기존 기능 범위와 검증 영역 유지 |
| `UI-044` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Semantic Incident Memory UI 풀테스트 준비 기준 | 기존 기능 범위와 검증 영역 유지 |
| `UI-045` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events VLM Summary Candidate Review | 기존 기능 범위와 검증 영역 유지 |
| `UI-046` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Incident-to-rule suggestion review | 기존 기능 범위와 검증 영역 유지 |
| `UI-048` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/dashboard Runtime dashboard trend card | 기존 기능 범위와 검증 영역 유지 |
| `UI-050` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Incident Triage Board | 기존 기능 범위와 검증 영역 유지 |
| `UI-051` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Incident Decision Scorecard | 기존 기능 범위와 검증 영역 유지 |
| `UI-054` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Operator Outcome Memory | 기존 기능 범위와 검증 영역 유지 |
| `UI-055` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Incident Action Readiness Queue | 기존 기능 범위와 검증 영역 유지 |
| `UI-056` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/rules Approval-gated Rule Draft Readiness | 기존 기능 범위와 검증 영역 유지 |
| `UI-057` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Evidence Intake and Field Readiness | 기존 기능 범위와 검증 영역 유지 |
| `UI-058` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events Runtime Evidence Window | 기존 기능 범위와 검증 영역 유지 |
| `UI-059` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events V300 Event Evidence Search UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-060` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events V310 Replay Timeline UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-061` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 /ops/events V310 Operator Feature Correction | 기존 기능 범위와 검증 영역 유지 |
| `UI-062` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V320 Step 3 Unified Ops Events Workspace UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-063` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V320 Step 4 Evidence Quality Layer UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-064` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V320 Step 5 Source Reliability Context UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-065` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V320 Step 6 AI Review Quality Context UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-066` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V320 Step 7 Operator Resolution Flow UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-067` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V320 Step 8 Action Readiness Checklist UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-069` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V320 Step 10 Resolution Search & Metrics UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-070` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V330 Step 5 Incident-to-Source Correlation UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-071` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V330 Step 6 Operator Recheck and Recovery Queue UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-080` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V350 Step 4 incident command handoff detail | 기존 기능 범위와 검증 영역 유지 |
| `UI-081` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V350 Step 6 Ops Command Workspace UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-082` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V350 Step 7 Drill Run Ledger and Plan Comparison UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-085` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V350 Step 10 Operations Export Bundle and Handoff Map UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-086` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V350 Step 11 Field Evidence Intake UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-087` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V350 Step 12 VLM-assisted Ops Explanation UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-088` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V360 Step 7 Ops Simulation Workspace UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-089` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V360 Step 8 Simulation Run Ledger and Comparison UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-090` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V360 Step 9 Client Notice Preview UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-091` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V360 Step 10 Rule/VA What-if Replay Pack UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-092` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V360 Step 11 Simulation Export Bundle UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-093` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V360 Step 12 Field Evidence Simulation Adapter UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-094` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V360 Step 13 VLM-assisted Simulation Explanation UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-095` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V370 Step 11 Site Operations Workspace UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-096` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V370 Step 12 Client Notice by Site/View Group UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-097` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V370 Step 13 Rule/VA What-if by Site UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-098` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V370 Step 14 Field Evidence Attachment UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-099` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V370 Step 15 Limited Safe Execution Pilot UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-100` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V370 Step 16 Outcome Reconciliation UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-101` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V370 Step 17 Export / Handoff Bundle UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-102` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V380 Step 10 Ops Action Control Workspace UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-104` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V380 Step 12 Outcome Observer and Reconciliation UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-105` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V380 Step 13 Action Receipt Bundle UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-106` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V380 Step 14 Field Connector Evidence Package UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-107` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V380 Step 15 Default-off Action Explanation UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-110` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V390 Step 13 VLM rule suggestion draft bridge UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-111` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V390 VLM server-verified promotion UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-114` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V390 Step 17 field evidence bridge decision UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-115` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V390 Re-ID server readiness evidence UI | 기존 기능 범위와 검증 영역 유지 |
| `RULE-035` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 tracker lite | 기존 기능 범위와 검증 영역 유지 |
| `RULE-036` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 tracker kalman-lite | 기존 기능 범위와 검증 영역 유지 |
| `RULE-037` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 tracker bytetrack | 기존 기능 범위와 검증 영역 유지 |
| `RULE-038` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 Re-ID off | 기존 기능 범위와 검증 영역 유지 |
| `RULE-039` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 Re-ID assist | 기존 기능 범위와 검증 영역 유지 |
| `RULE-041` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 basic event: presence | 기존 기능 범위와 검증 영역 유지 |
| `RULE-042` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 basic event: enter | 기존 기능 범위와 검증 영역 유지 |
| `RULE-043` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 basic event: exit | 기존 기능 범위와 검증 영역 유지 |
| `RULE-044` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 basic event: line-crossing | 기존 기능 범위와 검증 영역 유지 |
| `RULE-045` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 line direction: any | 기존 기능 범위와 검증 영역 유지 |
| `RULE-046` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 line direction: forward | 기존 기능 범위와 검증 영역 유지 |
| `RULE-047` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 line direction: reverse | 기존 기능 범위와 검증 영역 유지 |
| `RULE-048` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 scenario: intrusion-dwell | 기존 기능 범위와 검증 영역 유지 |
| `RULE-049` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 scenario: re-entry | 기존 기능 범위와 검증 영역 유지 |
| `RULE-050` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 scenario: wrong-direction | 기존 기능 범위와 검증 영역 유지 |
| `RULE-051` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 scenario: intrusion-after-line-crossing | 기존 기능 범위와 검증 영역 유지 |
| `RULE-052` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 scenario: loitering | 기존 기능 범위와 검증 영역 유지 |
| `RULE-053` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 scenario: zone-occupancy | 기존 기능 범위와 검증 영역 유지 |
| `RULE-102` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 Rule/Scenario 저장 전 review loop | 기존 기능 범위와 검증 영역 유지 |
| `RULE-103` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 re-entry cross-zone A→B 후보 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-104` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 approval-gated staged rule draft 후보 | 기존 기능 범위와 검증 영역 유지 |
| `RULE-112` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V390 (17) Development 15 generated rule provenance persistence | 기존 기능 범위와 검증 영역 유지 |
| `EVT-014` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 evidence 조회 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-020` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 Operator event review 상세 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-023` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 dashboard event 요약 | 기존 기능 범위와 검증 영역 유지 |
| `EVT-028` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 VLM Ops event review evidence panel | 기존 기능 범위와 검증 영역 유지 |
| `EVT-030` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 VLMObservation sidecar correlation state | 기존 기능 범위와 검증 영역 유지 |
| `EVT-031` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 VLM explanation/hint review state | 기존 기능 범위와 검증 영역 유지 |
| `EVT-035` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 VLM review action state correlation | 기존 기능 범위와 검증 영역 유지 |
| `EVT-037` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 Event Action and Incident Workflow state | 기존 기능 범위와 검증 영역 유지 |
| `EVT-048` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 dashboard runtime baseline/sparkline summary | 기존 기능 범위와 검증 영역 유지 |
| `EVT-049` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 ScenarioEngine cross-zone re-entry candidate | 기존 기능 범위와 검증 영역 유지 |
| `EVT-056` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 Ops approval-gated rule draft readiness state | 기존 기능 범위와 검증 영역 유지 |
| `EVT-057` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 Ops evidence intake field readiness view model | 기존 기능 범위와 검증 영역 유지 |
| `EVT-058` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 Ops runtime evidence window view model | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-012` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 viewer에게 Ops navigation 숨김 | 기존 기능 범위와 검증 영역 유지 |
| `LAB-072` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V260-S04 runtime dashboard trend static guard | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-038` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 VLM rule suggestion draft no-auto-save boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-045` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V250-S03 incident search UI redaction boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-052` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V260-S01 VLM summary candidate productization boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-053` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V260-S02 incident-to-rule draft-only boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-055` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V260-S04 runtime trend storage/schema boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-058` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V270-S01 incident triage board boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-059` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V270-S02 decision scorecard boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-060` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V270-S03 operational action pack boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-061` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V270-S04 rule what-if preview boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-104` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V320 Step 3 unified workspace boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-138` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V350 Step 4 handoff read-only boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-189` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V380 Step 10 Ops Action Control Workspace UI no-action/no-leak boundary | 기존 기능 범위와 검증 영역 유지 |
| `OPS-065` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V310-S06 Operator Feature Correction 게이트 | 기존 기능 범위와 검증 영역 유지 |
| `OPS-180` | v4.6.0 | change | 비대상 | 탐색 경로 이관 후 V390 incident-to-rule provenance closure gate | 기존 기능 범위와 검증 영역 유지 |
| `VMS-SHELL` | v4.6.0 | new | 비대상 | 역할별 반응형 메뉴와 녹화·검색 독립 경로, 기존 URL과 관리자 미리보기 | 녹화 시간축·검색 결과 상세의 후속 제품 구현 |
| `UI-021` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 mobile 반응형 화면 | 기존 기능 범위와 검증 영역 유지 |
| `UI-068` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V320 Step 9 Client-safe Resolution Digest UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-072` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V330 Step 7 Client-safe Source Status Digest UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-077` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V340 Step 8 Client-safe Maintenance Digest UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-083` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V350 Step 8 Client Impact Forecast UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-084` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V350 Step 9 Client-safe Operations Notice UI | 기존 기능 범위와 검증 영역 유지 |
| `UI-103` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V380 Step 11 Client-safe Action Notice Preview UI | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-006` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 기본 admin username admin | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-014` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 tokenHash API/UI 비노출 | 기존 기능 범위와 검증 영역 유지 |
| `AUTH-015` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 invite tokenHash API/UI 비노출 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-001` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 viewer live view 목록 조회 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-003` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 viewer live SDP answer 처리 | 기존 기능 범위와 검증 영역 유지 |
| `CLIENT-011` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 viewer 권한 없는 view 숨김 | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-017` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 multi-channel playback | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-016` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 undefined route 404 처리 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-021` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 UI blocking dialog policy | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-024` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 VLM Privacy/전송 guard | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-031` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 VLM viewer/client 비노출 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-033` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 VLM Ops-only debug details boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-042` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V240-S03 alert dry-run external delivery boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-046` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V250-S04 incident timeline graph boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-047` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V250-S05 explainable incident brief boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-048` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V250-S06 similar incident lookup boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-049` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V250-S07 client-safe incident digest boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-050` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V250-S08 redacted incident evidence bundle boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-054` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V260-S03 ONVIF credential redaction boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-056` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V260-S05 scenario schema/media boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-062` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V270-S05 operator outcome memory boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-065` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V280-S02 incident action readiness queue boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-066` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V280-S03 approval-gated rule draft boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-068` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V280-S05 runtime evidence window boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-098` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V310-S06 operator correction boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-105` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V320 Step 4 evidence quality boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-106` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V320 Step 5 source reliability boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-107` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V320 Step 6 AI review quality boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-108` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V320 Step 7 operator resolution boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-109` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V320 Step 8 action readiness boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-111` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V320 Step 10 resolution search metrics boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-117` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V330 Step 5 incident source correlation boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-118` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V330 Step 6 operator recheck recovery boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-121` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V330 Step 9 source reliability search metrics boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-122` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V330 Step 10 backup recovery source handoff boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-130` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V340 Step 7 approval-gated recovery no-auto boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-131` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V340 Step 8 client-safe maintenance digest boundary | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-132` | v4.6.0 | change | 비대상 | 인증 화면·공유 스크립트 변경에 따른 V340 Step 9 drill evidence export cleanup boundary | 기존 기능 범위와 검증 영역 유지 |
| `VMS-AUTH` | v4.6.0 | new | 비대상 | 서버 렌더링 설정·로그인·초대·접근 요청·암호 변경·접근 거부와 역할별 복귀 | 인증 방식·계정 및 세션 저장·권한·가입 승인 정책 변경 |
| `MEDIA-015` | v4.6.0 | change | 비대상 | codec capability의 WebRTC 송출 구현 검토 | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-018` | v4.6.0 | change | 비대상 | media path와 metadata path 분리의 WebRTC 송출 구현 검토 | 기존 기능 범위와 검증 영역 유지 |
| `MEDIA-020` | v4.6.0 | change | 비대상 | WebRTC media 실패와 DataChannel 실패 분리의 WebRTC 송출 구현 검토 | 기존 기능 범위와 검증 영역 유지 |
| `SAFE-009` | v4.6.0 | change | 비대상 | WebRTC media path 유지의 WebRTC 송출 구현 검토 | 기존 기능 범위와 검증 영역 유지 |
| `VMS-LIVE` | v4.6.0 | new | 필수 | 허용 카메라의 실영상과 운영 모니터, 채널별 이벤트·복귀와 시청 세션 반환 | 녹화 시각 탐색 및 검색 결과의 원본 상세 |
| `EVT-008` | v4.6.0 | change | 비대상 | event records compact의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `EVT-009` | v4.6.0 | change | 비대상 | event records compaction 목록의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `EVT-010` | v4.6.0 | change | 비대상 | event records compaction cleanup의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `EVT-011` | v4.6.0 | change | 비대상 | event records compaction file 조회의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `EVT-015` | v4.6.0 | change | 비대상 | evidence 삭제의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `EVT-027` | v4.6.0 | change | 비대상 | VLM event evidence refs extraction의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `EVT-029` | v4.6.0 | change | 비대상 | VLM evidence availability runtime state의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `EVT-059` | v4.6.0 | change | 필수 | V310-S02 encoded event clip encoder pipeline의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `EVT-060` | v4.6.0 | change | 비대상 | V300-S02 frame bundle extraction sidecar의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `SAFE-083` | v4.6.0 | change | 비대상 | V310-S02 encoded clip non-VMS boundary의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `SAFE-084` | v4.6.0 | change | 비대상 | V300-S02 frame bundle boundary의 사건별 저장 및 종료 영향 | 연속 녹화·보관 API 확장 |
| `VMS-SEARCH-DETAIL` | v4.6.0 | new | 필수 | 검색 결과 선택·상세·현재 권한으로 확인한 원본 재생과 선택 해제 | 임의 UTC 탐색, 검색 조건 전체 이관과 신규 증거 생성 |
| `VMS-CHANNELS` | v4.6.0 | new | 필수 | 채널 등록·연결 재조회와 누락 복구, 실제 시청·반환 및 분석 대상 전달 | 실기기 접속, 규칙 작성·저장 이관 |
| `AUTH-012` | v4.6.0 | change | 비대상 | passwordHash API/UI 비노출 | 저장·인증 계약 유지 |
| `AUTH-013` | v4.6.0 | change | 비대상 | passwordHistory API/UI 비노출 | 저장·인증 계약 유지 |
| `AUTH-025` | v4.6.0 | change | 비대상 | role: operator | 역할별 기존 접근 계약 유지 |
| `AUTH-026` | v4.6.0 | change | 비대상 | role: viewer | 역할별 기존 접근 계약 유지 |
| `AUTH-027` | v4.6.0 | change | 비대상 | role: integrator | 역할별 기존 접근 계약 유지 |
| `VMS-USERS` | v4.6.0 | new | 비대상 | 사용자 역할·배정·승인·거절·초대·회수와 목록 복구 | 기존 인증 및 역할 계약 유지 |
| `VMS-RULES` | v4.6.0 | new | 필수 | Rule·Profile 저장, 영상 좌표 편집과 채널 연결 복구 | Scenario 적용은 VMS-SCENARIOS에서 확인 |
| `VMS-SCENARIOS` | v4.6.0 | new | 비대상 | 시나리오 초안·저장 복구와 채널 적용 | 판단 엔진 불변, 영상 좌표 편집은 VMS-RULES |
| `VMS-TIMELINE` | v4.6.0 | new | 필수 | UTC와 검증한 원본 프레임의 대응, 그래픽 구간·파일 시작 재생 | 파생 영상 시각 탐색과 다채널 동기 재생 제외 |
| `VMS-EVENTS` | v4.6.0 | new | 필수 | /ops/events 필터·검토 저장 재조회, 사진·클립과 연결 원본 재생, 누락·권한 회수·선택 전환 | 시각 추정 연결과 전체 UI 인수 제외 |
| `VMS-SEARCH` | v4.6.0 | new | 필수 | /ops/search 구조화 20+1 순서·스냅샷·취소·오류 복구, 실제 장면 범위·색인과 원본 프레임 | 모델 정확도 평가와 전체 UI 인수 제외 |
| `VMS-EVIDENCE` | v4.6.0 | new | 필수 | /ops/search·/ops/events 증거 생성·목록 재조회·원본과 보존 자료 대조, 오류·접근 종료 | A 검토와 전체 UI 인수 제외 |
| `VMS-REVIEW` | v4.6.0 | new | 필수 | /ops/events·/ops/search A 기록 표본 대조·명세 확인·실행·재진입 복구·취소·결과 재조회·접근 종료 | 외부 모델과 전체 UI 인수 제외 |
| `VMS-OPS-DASHBOARD` | v4.6.0 | new | 필수 | /ops/home·/ops/dashboard 운영 요약·부분 가용성·진단 이동과 권한 회귀 | Client 요약·연동 설정·전체 UI 인수 제외 |
| `VMS-CLIENT-DASHBOARD` | v4.6.0 | new | 필수 | /client/dashboard 허용 뷰 비교·이벤트 이동·접근 요청·관리자 미리보기 | 신규 이벤트 생성·실제 외부 통지·전체 UI 인수 제외 |
| `VMS-INTEGRATIONS` | v4.6.0 | new | 필수 | /ops/vlm 후보·프로필과 /ops/events 알림 설정·모의 전송·권한 회귀 | 외부 호출·실제 발송·전체 UI 인수 제외 |
| `VMS-ACCEPTANCE` | v4.6.0 | new | 필수 | 개발 후보 버전·배포·공식 인수 통합 판정. 각 화면 조작과 독립 기대는 해당 기능 ID를 따른다. | 최종 마감·발행·다음 버전 제외 |
| `OPS-041` | v4.6.0 | change | 비대상 | 소스 목표·공개 관측 분리와 로컬 metadata 판정 | 과거 버전 기록과 실제 발행은 유지 |
| `EVT-034` | v4.6.0 | change | 비대상 | VLM runtime disabled/queue readiness state 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `EVT-061` | v4.6.0 | change | 비대상 | V310-S06 operator feature correction state 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `EVT-063` | v4.6.0 | change | 비대상 | V320 Step 2 resolution state contract 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `MEDIA-022` | v4.6.0 | change | 비대상 | V340 Step 10 external WHEP/TURN condition gate 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-060` | v4.6.0 | change | 비대상 | VLM review action workflow fixture 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-091` | v4.6.0 | change | 비대상 | V340 Step 10 real cloud/VLM provider condition gate 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-111` | v4.6.0 | change | 비대상 | V380 Step 2 action route boundary harness 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-112` | v4.6.0 | change | 비대상 | V380 Step 3 action capability contract harness 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-113` | v4.6.0 | change | 비대상 | V380 Step 4 action request ledger contract harness 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-114` | v4.6.0 | change | 비대상 | V380 Step 5 approval decision gate harness 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-115` | v4.6.0 | change | 비대상 | V380 Step 6 action readiness preflight harness 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-116` | v4.6.0 | change | 비대상 | V380 Step 7 source recheck action pilot harness 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-117` | v4.6.0 | change | 비대상 | V380 Step 8 client notice draft queue harness 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-118` | v4.6.0 | change | 비대상 | V380 Step 9 rule draft action package harness 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-119` | v4.6.0 | change | 비대상 | V380 Step 12 Outcome Observer harness 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `LAB-120` | v4.6.0 | change | 비대상 | V380 Step 13 Action Receipt Bundle harness 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `SAFE-037` | v4.6.0 | change | 비대상 | VLM review action external schema boundary 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `SAFE-041` | v4.6.0 | change | 비대상 | V240-S02 EventRecord/Event POST incident workflow boundary 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `SAFE-103` | v4.6.0 | change | 비대상 | V320 Step 2 resolution boundary 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `SAFE-116` | v4.6.0 | change | 비대상 | V330 Step 4 reliability timeline boundary 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `SAFE-125` | v4.6.0 | change | 비대상 | V340 Step 2 continuity drill contract boundary 공유 구현 영향 확인 | 기존 동작과 검증 영역 유지 |
| `UI-076` | v4.6.0 | change | 비대상 | 승인 대기 복구 목록의 메모·모의 결과와 감사 링크를 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `UI-078` | v4.6.0 | change | 비대상 | 보존 대상과 정리 후보, 민감 자료 검사 목록을 응답과 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `UI-079` | v4.6.0 | change | 비대상 | ONVIF·외부 WHEP/TURN·클라우드와 VLM의 실행 조건을 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `UI-108` | v4.6.0 | change | 비대상 | ONVIF 입력을 열어 기본 제공자와 메모리 대체 경로, 영속 저장 상태를 확인한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `UI-109` | v4.6.0 | change | 비대상 | ONVIF 초안을 적용하고 명시 저장·활성 전환의 쌍 요청과 두 목록을 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `UI-112` | v4.6.0 | change | 비대상 | 스테이징 복원 점검표와 결과물 계약을 인계 응답과 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `SRC-002` | v4.6.0 | change | 비대상 | RTSP 입력을 선택한다. 신규 입력과 공개 연결을 각각 POST로 생성하고 두 목록에서 다시 읽는다. 기존 항목 수정은 해당 ID에 PUT한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `SRC-003` | v4.6.0 | change | 비대상 | HTTP 또는 HLS 입력을 선택한다. 신규 입력과 공개 연결을 각각 POST로 생성하고 두 목록에서 다시 읽는다. 기존 항목 수정은 해당 ID에 PUT한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `SRC-004` | v4.6.0 | change | 비대상 | 외부 WHEP 입력을 선택한다. 신규 입력과 공개 연결을 각각 POST로 생성하고 두 목록에서 다시 읽는다. 기존 항목 수정은 해당 ID에 PUT한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `SRC-005` | v4.6.0 | change | 비대상 | 게시된 WHIP 입력 ID를 선택한다. 신규 입력과 공개 연결을 각각 POST로 생성하고 두 목록에서 다시 읽는다. 기존 항목 수정은 해당 ID에 PUT한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `SRC-007` | v4.6.0 | change | 비대상 | 상세를 열고 해시로 재진입해 선택한 입력의 위치·녹화 설정과 연결을 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `SRC-021` | v4.6.0 | change | 비대상 | 입력 상세에서 실제 연결된 공개 뷰를 열어 영상 원본을 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `SRC-022` | v4.6.0 | change | 비대상 | 허용 규칙을 저장하고 공개 목록·상세의 ID와 세션·메타데이터 적용을 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `SRC-032` | v4.6.0 | change | 비대상 | 채널 목록과 상태를 확인하고 이벤트 검토 화면의 입력 재확인 준비 상태와 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `MEDIA-009` | v4.6.0 | change | 비대상 | WHIP 게시 ID와 레지스트리·공개 연결을 대조한 뒤 게시와 소비를 종료한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `MEDIA-010` | v4.6.0 | change | 비대상 | WHEP 입력의 저장된 주소와 공개 세션 생성·종료를 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `SAFE-129` | v4.6.0 | change | 비대상 | 연속성 훈련 패키지·검증 상태와 상태 차이를 읽기 전용으로 대조한다. | 기존 검증 영역을 유지하며 실제 장비·외부 제공자 검증은 해당 실행 증거가 필요하다. |
| `SAFE-212` | v4.6.0 | change | 비대상 | 실제 UI 수집 상태와 독립 적격 판정, 미실행·실패 표시를 대조한다. | 수집만으로 전체 UI·장시간·릴리즈 합격을 선언하지 않는다. |
| `OPS-179` | v4.6.0 | change | 비대상 | 공식 인수의 실행 순서·소유권·종료와 최초 실패를 대조한다. | 수집만으로 전체 UI·장시간·릴리즈 합격을 선언하지 않는다. |
| `SAFE-202` | v4.6.0 | change | 비대상 | 최초 진입 역할이나 요청값을 실제 조작으로 오인한 판정을 거부한다. | 실제 UI 최종 판정과 운영 권한 변경 제외 |
| `OPS-169` | v4.6.0 | change | 비대상 | 실제 주 조작의 계정과 화면을 원본 추적·Policy 행·현행 조작에 연결한다. | 실제 UI 최종 판정과 운영 권한 변경 제외 |
| `SAFE-201` | v4.6.0 | change | 필수 | 최초 실패와 정리 결과를 보존하고 누락되거나 변조된 관측을 거부한다. | 발행 및 실제 UI 판정 제외 |
| `OPS-168` | v4.6.0 | change | 필수 | 장시간 단계별 실측과 반복 순서를 종료 뒤 대조한다. | 발행 및 실제 UI 판정 제외 |
| `SRC-036` | v4.6.0 | change | 비대상 | 사건과 소스의 관계를 기존 신뢰도와 상태 변경 감사 기록으로 설명한다. | 제품 범위 확대와 외부 실행 제외 |
| `SRC-037` | v4.6.0 | change | 비대상 | 실패한 소스만 재확인 대상으로 표시하고 재시도 후보를 요약한다. | 제품 범위 확대와 외부 실행 제외 |
| `LAB-018` | v4.6.0 | change | 비대상 | 생성한 탭의 ID와 소스 및 규칙 연결을 목록과 상세에서 대조한다. | 제품 범위 확대와 외부 실행 제외 |
| `LAB-019` | v4.6.0 | change | 비대상 | 삭제한 탭은 활성 목록에서 사라진다. | 제품 범위 확대와 외부 실행 제외 |
| `LAB-043` | v4.6.0 | change | 비대상 | 요약 검색 후보의 스키마와 사건 ID 연결을 확인한다. | 제품 범위 확대와 외부 실행 제외 |
| `SAFE-006` | v4.6.0 | change | 비대상 | 선 통과 사건의 기존 line-crossing 타입을 보존한다. | 제품 범위 확대와 외부 실행 제외 |
| `SAFE-152` | v4.6.0 | change | 비대상 | 소스 상태와 사건 위험 및 시청 영향의 차이를 읽기 전용으로 표시한다. | 제품 범위 확대와 외부 실행 제외 |
| `SAFE-153` | v4.6.0 | change | 비대상 | 준비 여부와 차단 근거를 함께 표시한다. | 제품 범위 확대와 외부 실행 제외 |
| `SAFE-168` | v4.6.0 | change | 비대상 | 사이트 간 적용 준비 상태와 차단 근거를 읽기 전용으로 표시한다. | 제품 범위 확대와 외부 실행 제외 |
| `SAFE-064` | v4.6.0 | change | 비대상 | 2.8.0 소스와 공개 v2.7.0, 2.9.0까지의 유지 범위를 구별한다. | 제품 범위 확대와 외부 실행 제외 |
| `SAFE-071` | v4.6.0 | change | 비대상 | 2.9.0 소스와 공개 v2.8.0 및 마지막 2.x 로드맵을 대조한다. | 제품 범위 확대와 외부 실행 제외 |
| `SAFE-204` | v4.6.0 | change | 비대상 | ONVIF 수동 저장은 소스와 공개 연결을 한 요청에 결속한다. | 제품 범위 확대와 외부 실행 제외 |
| `SAFE-214` | v4.6.0 | change | 비대상 | 과거 소유자 결정 다섯 건의 출처와 비범위를 대조한다. | 제품 범위 확대와 외부 실행 제외 |
| `OPS-181` | v4.6.0 | change | 비대상 | 저장소 소유자와 결정별 근거·후속 의존성을 대조한다. | 제품 범위 확대와 외부 실행 제외 |
| `LAB-125` | v4.6.0 | change | 비대상 | 두 C++ 구성과 실제 HTTP 사례의 준비 상태와 근거를 대조한다. | 제품 범위 확대와 외부 실행 제외 |
| `SAFE-210` | v4.6.0 | change | 비대상 | 서버가 판정한 준비 상태와 허용한 요약만 반환한다. | 제품 범위 확대와 외부 실행 제외 |
| `SAFE-200` | v4.6.0 | change | 비대상 | 기능별 검증 경로의 누락과 잘못된 연결을 거부하고 정의의 범위와 실제 실행을 구분한다. | 제품 실행 합격과 발행 제외 |
| `EVT-066` | v4.6.0 | change | 비대상 | 인증된 사건 조회와 기존 신뢰도 표본 검사의 공통 판독 | 기존 기능과 검증 영역을 유지하며 제품 동작 변경은 제외 |
| `OPS-089` | v4.6.0 | change | 비대상 | 백업 인계 검사에서 과거 기록과 현행 입력을 구분 | 기존 기능과 검증 영역을 유지하며 제품 동작 변경은 제외 |
| `SAFE-001` | v4.6.0 | change | 비대상 | 중복 억제 변경 후 Event POST payload와 키 구성의 호환성을 검증한다. | payload 변경과 전송 보장 확대 제외 |
| `SAFE-014` | v4.6.0 | change | 필수 | Event POST 접수별 만료와 비동기 전송·미디어 비차단을 검증한다. | payload 변경과 전송 보장 확대 제외 |
| `EVT-041` | v4.6.0 | change | 비대상 | Ops incident memory search view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-042` | v4.6.0 | change | 비대상 | Ops incident timeline graph view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-043` | v4.6.0 | change | 비대상 | Ops explainable incident brief view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-044` | v4.6.0 | change | 비대상 | Ops similar incident lookup view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-045` | v4.6.0 | change | 비대상 | Redacted incident evidence bundle export | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-046` | v4.6.0 | change | 비대상 | Ops VLM summary candidate review view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-047` | v4.6.0 | change | 비대상 | Ops incident-to-rule suggestion review view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-050` | v4.6.0 | change | 비대상 | Ops incident triage board view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-051` | v4.6.0 | change | 비대상 | Ops incident decision scorecard view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-052` | v4.6.0 | change | 비대상 | Ops operational action pack view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-053` | v4.6.0 | change | 비대상 | Ops rule what-if preview view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-054` | v4.6.0 | change | 비대상 | Ops operator outcome memory view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-055` | v4.6.0 | change | 비대상 | Ops incident action readiness queue view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-064` | v4.6.0 | change | 비대상 | V320 Step 3 unified resolution workspace view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-065` | v4.6.0 | change | 비대상 | V320 Step 4 evidence quality view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-067` | v4.6.0 | change | 비대상 | V320 Step 6 AI review quality view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-068` | v4.6.0 | change | 비대상 | V320 Step 7 operator resolution flow view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-069` | v4.6.0 | change | 비대상 | V320 Step 8 action readiness checklist view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-070` | v4.6.0 | change | 비대상 | V320 Step 10 resolution search metrics view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-071` | v4.6.0 | change | 비대상 | V330 Step 5 incident source correlation view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-072` | v4.6.0 | change | 비대상 | V330 Step 6 operator recheck recovery queue view model | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `EVT-075` | v4.6.0 | change | 비대상 | V350 Step 4 EventRecord to command handoff projection | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-061` | v4.6.0 | change | 비대상 | VLM rule suggestion draft workflow API/fixture | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-065` | v4.6.0 | change | 비대상 | Incident timeline graph fixture linkage | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-066` | v4.6.0 | change | 비대상 | Explainable incident brief fixture guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-067` | v4.6.0 | change | 비대상 | Similar incident deterministic scoring fixture | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-068` | v4.6.0 | change | 비대상 | Release-safe incident evidence bundle fixture | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-069` | v4.6.0 | change | 비대상 | V260-S01 VLM summary productization fixture/static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-070` | v4.6.0 | change | 비대상 | V260-S02 rule suggestion review static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-074` | v4.6.0 | change | 비대상 | V270-S01 incident triage board static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-075` | v4.6.0 | change | 비대상 | V270-S02 incident decision scorecard static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-076` | v4.6.0 | change | 비대상 | V270-S03 operational action pack static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-077` | v4.6.0 | change | 비대상 | V270-S04 rule what-if preview static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-078` | v4.6.0 | change | 비대상 | V270-S05 operator outcome memory static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-079` | v4.6.0 | change | 비대상 | V280-S02 incident action readiness queue static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-080` | v4.6.0 | change | 비대상 | V280-S03 approval-gated rule draft static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-081` | v4.6.0 | change | 비대상 | V280-S04 evidence intake field readiness static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `LAB-082` | v4.6.0 | change | 비대상 | V280-S05 runtime evidence window static guard | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `SAFE-002` | v4.6.0 | change | 비대상 | WebRTC DataChannel schema 유지 | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `SAFE-030` | v4.6.0 | change | 비대상 | VLM 자동 rule/profile 적용 금지 | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `SAFE-043` | v4.6.0 | change | 비대상 | V250-S01 incident projection redaction boundary | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `SAFE-044` | v4.6.0 | change | 비대상 | V250-S02 incident memory index dependency boundary | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `SAFE-067` | v4.6.0 | change | 비대상 | V280-S04 evidence intake field readiness boundary | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `SAFE-097` | v4.6.0 | change | 비대상 | V310-S05 scoped integrator search redaction boundary | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `OPS-075` | v4.6.0 | change | 비대상 | V320 Step 7 Operator Resolution Flow 게이트 | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `SAFE-094` | v4.6.0 | change | 비대상 | V310-S01 encoded clip contract boundary | 기존 기능과 권한 범위를 유지하며 새 실행의 판정은 해당 관측에 한정한다. |
| `MEDIA-001` | v4.6.0 | change | 필수 | 공유 codec matrix의 RTSP egress 재생과 세션 수명 | 기존 안정화·30분·120분 범위에서 실행하며 추가 부하를 만들지 않는다. |
| `LAB-050` | v4.6.0 | change | 비대상 | 설치 모의 검사의 공유 판독 변경과 기존 비활성 사유·동의 경계 | 설치·실제 공급자 호출 및 제품 동작 변경 없음 |
| `AUTH-001` | v4.6.0 | change | 비대상 | auth mode auto 공유 인증 검사와 직접 관측 | 기존 동작과 필수 영역을 유지하며 원문 자격 자료는 기록하지 않는다. |
| `AUTH-002` | v4.6.0 | change | 비대상 | auth mode off 개발/검증 모드 공유 인증 검사와 직접 관측 | 기존 동작과 필수 영역을 유지하며 원문 자격 자료는 기록하지 않는다. |
| `AUTH-008` | v4.6.0 | change | 비대상 | password hash 저장 공유 인증 검사와 직접 관측 | 기존 동작과 필수 영역을 유지하며 원문 자격 자료는 기록하지 않는다. |
| `AUTH-009` | v4.6.0 | change | 비대상 | password history 저장 공유 인증 검사와 직접 관측 | 기존 동작과 필수 영역을 유지하며 원문 자격 자료는 기록하지 않는다. |
| `AUTH-010` | v4.6.0 | change | 비대상 | token hash 저장 공유 인증 검사와 직접 관측 | 기존 동작과 필수 영역을 유지하며 원문 자격 자료는 기록하지 않는다. |
| `SAFE-018` | v4.6.0 | change | 비대상 | client/viewer debug 정보 비노출 공유 인증 검사와 직접 관측 | 기존 동작과 필수 영역을 유지하며 원문 자격 자료는 기록하지 않는다. |
| `SAFE-039` | v4.6.0 | change | 비대상 | External TURN/WHEP credential and endpoint redaction boundary 공유 인증 검사와 직접 관측 | 기존 동작과 필수 영역을 유지하며 원문 자격 자료는 기록하지 않는다. |
| `SAFE-095` | v4.6.0 | change | 비대상 | V310-S03 replay timeline UI boundary 공유 인증 검사와 직접 관측 | 기존 동작과 필수 영역을 유지하며 원문 자격 자료는 기록하지 않는다. |
| `LAB-073` | v4.6.0 | change | 비대상 | 기존 교차 구역 재진입 계약의 실행 단언별 원본과 대조 | 분석 상태와 재생 입력의 정적 대조이며 실제 재생 결과와 구분한다. |
| `LAB-059` | v4.6.0 | change | 비대상 | VLM 평가 후보의 선택값과 출처 및 초안 경계 | 선택 시 운영자 초안과 권한을 보존하고 실제 실행 결과와 정적 계약을 구분한다. |
| `VMS-LIVE-SEARCH-REGRESSION` | v4.6.0 | new | 비대상 | VMS-LIVE 허용 카메라의 실영상과 운영 모니터, /client/live viewer 4타일·상세 요약 9종·내부 용어 비노출·1440px 4분할 헤더 한 줄, 레이아웃 PUT 200·원래 채널 DELETE 200·va-rule 링크의 ruleId, 겹친 조작의 마지막 선택·반환 중 이탈·권한별 캐시 제거·저장 순서·초기 조회와 복원 대기 중 최신 레이아웃 선택·등급과 복사 항목을 집중 대조한다. UI-068·072는 허용 채널·응답 상태와 한영 표시 및 운영 메모·주소 비노출을 확인한다. VMS-SEARCH·SEARCH-DETAIL은 원본 재생 후 두 번의 화면 갱신을 거쳐 캡처한다. | 브라우저 동작은 집중 검사에서 확인한다. 안정화는 기존 verify-client-saved-views-layout-presets의 저장·복원 계약 검사를 공유한다. |
| `VMS-CONSOLE-LIVE-SEARCH` | v4.6.0 | new | 비대상 | /ops/live 운영자 허용·미인증과 시청자 거부, 두 채널 영상·이탈 반환, 정확히 연결된 사진의 가시성·취소·권한 회수 및 녹화 띠, 시청자 사진·녹화 비노출, /ops/search 원본 재생, 역할별 세로 메뉴와 모바일 메뉴를 양 테마로 확인한다. | 기존 저장 형식과 API를 유지한다. 집중 화면 검사는 후보 승인과 별도로 수행한다. |
| `VMS-CONSOLE-PRESENTATION` | v4.6.0 | new | 비대상 | VMS-CONSOLE-LIVE-SEARCH의 운영·시청 라이브 및 검색에서 한 줄 머리, 모바일 접힌 계정, 더보기와 상태 패널의 기존 조작, 이름·현지 시각·기술 정보 분리, 화면 안의 검색 단추와 4개 실제 영상·원본 재생을 확인한다. | 기존 저장 형식과 API를 유지한다. 집중 화면 검사는 후보 승인과 별도로 수행한다. |
| `VMS-CONSOLE-REFINEMENT` | v4.6.0 | new | 비대상 | /ops/live, /client/live, /ops/search에서 운영 라이브는 허용 채널 전체 이벤트의 최신순·상세와 타일 조작·두 밀도의 실제 간격을, 시청자는 선택 카메라 제목과 정보 비노출을 양 테마로 대조한다. 검색은 접힌 조작·실행 중 취소·대상 한영 표시와 원래 검색값·미등록 값·카메라 이름 갱신·페이지·보존·사진 유무와 원본 재생을 확인한다. 메뉴 9개와 순서도 대조한다. | API·권한·저장·미디어 수명은 유지한다. |
