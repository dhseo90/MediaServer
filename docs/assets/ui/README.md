# UI 스크린샷 자산

이 디렉터리는 README와 `docs/ui-guide.md`에서 사용할 제품 UI 스크린샷을 역할 기준
파일명으로 보관합니다.

v4.6.0 개발 후보의 README 대표 이미지는 이전 버전의 제품 shell 설명용입니다.
v4.1.0에서 촬영해 v4.5.0에서도 사용했습니다. 현재 메뉴와 흐름은 [사용 안내](../../ui-guide.md)를 따릅니다.
manifest의 `sourceVersion`·
`releaseTarget`과 `publicReleaseStatus`의 source 부분은 현재 사용 대상 버전입니다.
`publishedRelease: v4.0.0`은 이미지 baseline에 남은 과거 공개 기준이며 현재 Latest가 아닙니다.
현재 저장소의 공개 관측은 [릴리즈 metadata](../../release-policy.md#소스와-기록된-공개-상태)를 따릅니다.
촬영·검토 시각, 이미지별 hash와 과거 검토 결과는 변경하지 않았습니다.
이 대표 이미지는 새 검색/A 화면·v4.5.0 UI 풀테스트·모델 품질의 검증 근거가 아닙니다.
현재 용도의 재사용 검토는 과거 `directReview`와 구분해 해당 실행 기록에 남깁니다.
실제 공개 상태는 [GitHub Latest](https://github.com/dhseo90/MediaServer/releases/latest)에서 확인합니다.
아래 이전 촬영 기록은 촬영 당시의 사실이며 현재 공개 완료 판정이 아닙니다.
v3.9.0 entry-baseline historical pin:
최신 공개 GitHub Release는 `v3.9.0` Feature Completion, Structure Stabilization, and Test Model Preparation
source-only baseline을 가리켰고, 직전 `v3.8.0` Operator-Gated Action Pilot & Outcome Loop은
그 당시 previous reference입니다. 이 이미지를 v4.0.0 source baseline,
UI 풀테스트, 공개 릴리즈 증거로 쓰지 않습니다. 특히
현재 Client Live 이미지는 전체 4신 영상·VA overlay·tile action·도구 모음의 완결된
작업 영역입니다. 별도 source tree·event dock은 긴 한 장에 억지로 넣지 않습니다.
Semantic Incident Memory 검색/timeline/brief 화면, VLM 전용 `/ops/vlm`, `/ops/events`
리뷰 보조 화면의 전체 UI 증거도 아니며, UI 풀테스트 PASS 증거도 아닙니다.
또한 REVIEW4-59의 viewport/theme별 `/client/live` ready video, VA overlay containment,
crop/control/geometry/contrast/focus current visual matrix evidence가 아닙니다.

README, README.en, `docs/ui-guide.md`, `docs/video-analysis.md`에서 참조하는 UI/VA
이미지는 `verify-docs-ui-assets` 정적 gate로 관리합니다. 정적 gate만 실행하고
수동 브라우저 재검수까지 완료했다고 과장하지 않습니다.
관리 대상 파일, 캡처 task, 최소 크기, 직접 이미지 검수 요구사항은
`config/docs_ui_assets.json`의 managed asset list에서 단일 관리합니다.
`ops-rules-preview`는 전체 페이지 캡처가 아니라 Rule preview/editor 대표 구간
캡처로 유지합니다.
기존 전체 재캡처 도구는 `scripts/internal/capture_docs_ui_assets.mjs`입니다. 실제
브라우저 사용과 증거 구분은 AGENTS.md를 따릅니다. 이 저장소의
2026-08-31 대표 이미지는 사용자가 잘림 없는 재촬영을 명시한 뒤 Google Chrome
CDP로 캡처하고 Grok이 PNG를 직접 검수한 결과입니다.
기준 검증은 `./server.sh verify-docs-ui-assets`로 수행합니다.
`ops-rules-preview` 캡처와 `verify-rule-ui` smoke는
`scripts/internal/rule_preview_fixture_helpers.mjs`의 공통 profile/event/VA rule
fixture를 사용해 preview prerequisite drift를 막습니다.

## v4.1.0 대표 이미지 정비 — 2026-09-28

한국어/영문 Rules·Users·Client Live·Client Dashboard 8개를 격리 샘플과 실제 Chrome으로
재촬영했습니다. 나머지 UI10개·VA2개는 직접 열람 후 유지했습니다. 촬영일과 검토일,
각 파일의 크기·해시·교체/유지 구분은 manifest의 `directReview.assets`에 남깁니다.
기존 `baseline.capturedAt`은 원래 이미지 세트의 촬영일이지 이번20개의 촬영일이 아닙니다.

Rules는 설정 유형·목록, Users는 사용자 목록, Dashboard는 요약 카드의 완결 영역입니다.
Live는 전체 영상·VA overlay·재생 버튼·toolbar를 모두 포함합니다. 이미지 늘리기·텍스트
합성·DOM/CSS 숨김은 하지 않았습니다. 긴 별도 도크는 Live 이미지에 포함하지 않습니다.
대표 이미지 교체는 UI 전수 테스트 결과를 변경하거나 대체하지 않습니다.

영문 Users는 전체 샘플 채널 조회 권한을 가진 viewer 예시입니다. 단일 숫자 채널 권한의
`채널 1` 문구는 현행 제품에서 영문으로 전환되지 않는 한계가 있어 release note에 남겼으며,
이번 이미지를 해당 문자열의 번역 수정·권한 검증 증거로 사용하지 않습니다.

## 이전 v4.0.0 source / v3.9.1 published 촬영 이력

2026-08-31에 현재 v4.0.0 source tree와 최신 공개 `v3.9.1` pin 기준으로 한국어 9개와
English 9개 제품 UI PNG를 다시 캡처했습니다. 구도는 v3.8.0 전체 요소 캡처를
참고했고, 2026-08-14 잘린 히어로/메트릭 clip은 쓰지 않습니다. 두 VA 기준
이미지까지 포함한 관리 대상 20개를 모두 직접 열어 화면 잘림, 현재 shell 구조,
영상 viewport와 control, 영문 화면의 한글 잔존, client/viewer 화면의 민감 정보
노출 여부를 확인했습니다.
이 직접 검수와 정적 gate는 대표 문서 이미지의 현재성 확인이며, UI 풀테스트나
공개 릴리즈 증거로 쓰지 않습니다.

## 이전 영문 촬영 상태 — 2026-08-31

On 2026-08-31 the nine English product UI PNGs under `docs/assets/ui/en/` were
recaptured from the live English UI (`?lang=en`) with the v3.8.0 full-element
composition. The published pin is `v3.9.1`. A second English recapture the same
day followed translation-map entries for channel scope policy, user scope
labels, and Rules VLM/what-if/approval draft copy. Direct PNG review of
channels, rules, and users found 0 Hangul residue without hiding those
sections. Scope tokens such as `ops:write` stay as identifiers. English README
images are `docs/assets/ui/en/*.png`. These images are not UI fulltest or
GitHub Release evidence.

v3.9.1 source 기준 공개 문서 묶음:

- `README.md`
- `README.en.md`
- `docs/README.md`
- `docs/en/README.md`
- `docs/ui-guide.md`
- `docs/assets/ui/README.md`

v4.0.0 source / v3.9.1 published 기준:

- v4.0.0 source roadmap과 latest published v3.9.1 baseline을 분리해 표시하고,
  직전 v3.9.0 / v3.8.0 baseline은 previous reference로 둡니다.
- 대표 이미지는 `config/docs_ui_assets.json`의 managed asset list 안에서만 README와
  UI guide에 노출합니다.
- 2026-08-31 재캡처는 사용자 명시 승인 아래 Chrome/CDP를 사용했습니다.
- image recapture, 직접 브라우저 검수, UI 풀테스트, 30분/120분, published metadata는
  서로 대체하지 않습니다. 이 source baseline에서는 앞의 두 항목만 이 작업에서
  갱신했습니다.

## Docs Image Review 기준

문서가 참조하는 전체 이미지 20개는 manifest 관리 대상입니다. static gate는
manifest와 링크/assets 기준을 확인하고, 현재 직접 검수 기록은
`config/docs_ui_assets.json`의 `directReview`에 남깁니다. 제품 기능 전체를 직접
조작하는 UI 풀테스트는 별도 승인과 별도 evidence가 필요합니다.
대상은 한국어 UI PNG 9개, English UI PNG 9개,
`docs/assets/va-four-scene-overlay-ko.jpg`, `docs/assets/va-four-scene-sample.png`입니다.

아래는 2026-08-31 당시 결론이며 현재 구도는 위 v4.1.0 절이 우선합니다.

- 2026-08-31 v4.0.0 source / v3.9.1 published 대표 제품 shell 캡처로 한국어/English
  UI PNG 18개를 교체했습니다.
- 운영 QA registry가 섞여 200개 채널을 길게 보여주는 캡처는 제품 대표 이미지로
  쓰지 않습니다.
- README/README.en 대표 이미지 12개는 crop 없이 핵심 화면과 control이 보입니다.
- `client-live`, `client-dashboard` 계열 screenshot은 source URL, Developer URL,
  raw JSON, debug counter, BBox diagnostics, model path, credential, session material을
  노출하지 않습니다.
- Ops channel/dashboard screenshot에는 운영자 화면의 sample input URL 또는 internal
  incident key가 보이지만 client/viewer 화면이 아니며, credential/auth material은
  보이지 않습니다.
- `ops-rules-preview`와 VA overlay 이미지는 4분할 sample video viewport, VA overlay,
  bbox/label, 영역/라인 control이 잘리지 않습니다.
- English UI PNG 9개에서 한글 잔존은 0건이며, nav/card/table/control이 English 상태로
  표시됩니다.
- VLM 전용 `/ops/vlm`, `/ops/events` review-assist 화면은 이 대표 이미지 세트로
  대체하지 않습니다.
- 이 직접 검수는 UI 풀테스트, 30분/120분, published release 검증을 대체하지 않습니다.

직접 이미지 검수 checklist:

- 재캡처 뒤 한국어/영어 PNG를 모두 직접 엽니다.
- 현재 source tree의 대표 shell 화면 구조와 맞는지 확인합니다.
- Semantic Incident Memory 또는 VLM 전용 화면이 필요한 release evidence로 이 대표
  이미지를 대신 쓰지 않습니다.
- 영상 screenshot은 video viewport, control, status, VA overlay가 잘리지 않는지 확인합니다.
- client/viewer screenshot에 source URL, Developer URL, raw JSON, debug counter,
  BBox diagnostics, model path, credential, session material이 보이지 않는지 확인합니다.
- 열지 않은 이미지는 PASS가 아니라 `미확인`으로 기록합니다.

English visual copy QA checklist:

- English 캡처는 `?lang=en` 또는 language selector로 실제 제품 English UI를 띄운 상태에서만 사용합니다.
- Ops primary nav는 Home, Live, Recordings, Search, Dashboard, Channels, Rules, Users, Client Preview로 보이는지 확인합니다.
- Client primary nav는 Live, Dashboard만 보이는지 확인합니다.
- nav, card title, table header, table action, tile control text가 부모 폭을 넘거나 줄바꿈으로 겹치지 않는지 확인합니다.
- English PNG에 Korean residue가 보이면 screenshot은 `FAIL`로 기록하고 translation map 또는 capture flow를 수정합니다.

재캡처 예시:

```bash
node scripts/internal/capture_docs_ui_assets.mjs --lang=ko
node scripts/internal/capture_docs_ui_assets.mjs --lang=en
```

Codex 세션에서 위 Chrome/CDP 기반 재캡처를 사용하려면 먼저 사용자 승인을 받습니다.

기본 기준:

- 문서 대표 이미지는 dark mode로 캡처한다.
- 한글 문서는 `docs/assets/ui/`, 영문 문서는 `docs/assets/ui/en/` 이미지를 사용한다.
- 영문 이미지는 실제 제품 UI의 English 선택 상태에서 캡처한다. 이미지 편집으로 텍스트만 바꾸지 않는다.
- English screenshots are stored in `docs/assets/ui/en/` with the same role-based
  filenames as the Korean captures. Do not keep a separate English README in
  that directory; these shared rules are the single screenshot policy.
- Before updating English README screenshots, review visible text for current
  live-only wording. Non-goal terms such as VMS, NVR, long-term recording,
  playback/search, and Profile G must appear only as explicit non-goals or
  short event evidence/debug context.
- Do not use client screenshots where source URLs, ONVIF endpoints, raw
  diagnostic JSON, or rule/profile editors are visible.
- 영상이 보이는 화면은 `va_four_scene_sample.mp4` 4신 영상 기준으로 캡처한다.
- VA overlay가 가능한 화면은 overlay를 켜고 객체 bbox/label이 실제로 표출된 상태를
  캡처한다.
- 영상이 보이는 화면은 실제 출력 프레임 전체가 보여야 한다. 상단, 하단, 좌우가
  잘린 이미지는 문서용으로 쓰지 않는다.
- 특히 video viewport 하단 control/status/overlay 영역이 잘린 스크린샷은 금지한다.
- 상하좌우 공백이 과하게 크거나 주요 UI/영상이 한쪽으로 치우친 이미지는 다시 캡처한다.
- 운영/개발 진단 화면은 대표 제품 화면과 섞지 않는다.

파일명 규칙:

- 날짜, 포트, 랜덤값을 넣지 않는다.
- 화면 역할을 기준으로 `ops-*.png`, `client-*.png`, `auth-*.png` 형식을 사용한다.
- README에는 대표 제품 화면만 사용하고, 운영/개발 진단과 분석 상세 흐름은 `docs/ui-guide.md`에서 분리한다.
- LAN IP, 개인 절대경로, 외부 민감 URL이 보이는 상태로 캡처하지 않는다.
- 상단/하단에서 버튼, 입력, 카드 제목, table row가 반쯤 잘린 이미지는 문서용으로 쓰지 않는다.
- 긴 화면은 section 경계가 자연스러운 지점에서 대표 구간을 캡처한다.

README 대표 후보:

- `ops-home.png`
- `ops-channels.png`
- `ops-rules.png`
- `ops-rules-preview.png`
- `ops-users.png`
- `client-live.png`

UI 가이드 상세 후보:

- `ops-dashboard.png`
- `client-dashboard.png`
- `auth-login.png`

주의:

- 개발자/진단 성격의 이미지는 대표 제품 화면으로 쓰지 않습니다.
- 제품 문서에서 사용할 때도 운영/개발 진단 맥락을 분명히 적고, 일반 사용자 화면처럼 배치하지 않습니다.
- primary nav에 없는 실시간 진단 화면은 대표 자산으로 보관하지 않고, 별도 검증 스크립트 결과로만 확인합니다.
