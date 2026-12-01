---
name: validation
description: MediaServer 변경의 검증 수준·실행 예산을 정하거나 기존 run의 증거를 후보에 승계할 때 사용한다.
---

# 검증 선택과 증거 승계

작업 base와 후보 사이의 변경 파일에서 진입점, 간접 소비자, 환경·수명 경계를 찾는다. Inventory의 기능 ID와 기존 직접 검사·fixture·독립 Oracle을 연결한다. 문서도 파서·해시·gate가 읽으면 실행 입력이다.

각 증거의 원래 Source·Binary·SDK·모델·설정·플랫폼·Runner·Fixture·Oracle과 소비자를 후보와 대조한다. 동일성이 확인된 판정, 영향받은 부분, 확인할 수 없는 부분을 분리한다. 이전 실패와 미실행을 보존한다. 사례별로 기대 관측과 최초 실패를 구별할 증거, 시간·횟수·재검증 범위를 실행 전에 정한다.

L0/L1은 정적·오프라인 검증, L2/L3는 승인된 제품 회귀·공식 인수다. 결과는 안정화·30분·120분·실제 UI 각각의 기준으로 보고한다. 120분의 필요성과 실제 실행 권한을 따로 대조한다. 공식 실행의 기준은 원격 SHA와 검사 Tree이며 이전 증거의 base는 실제 실행 Identity다. 적격성 판정과 실제 수행 여부는 별도 결과로 남긴다.

상세 명령은 저장소의 `docs/stream-verification.md`, UI 증거는 `docs/manual-ui-fulltest.md`, 독립 기대값은 `docs/project-feature-test-inventory.md`에서 영향받은 부분만 읽는다.
