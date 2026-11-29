# v4.5.0 macOS 메모리 계약

`contract.json`은 공식 B/R 계측과 운영 P0의 승인된 계약이다. B 변화량 기준은 8 MiB이고 R 증가율 기준은 1.5 MiB/min이다. 관리 할당기의 예약 상한은 4 GiB, 외부 할당 설계 예산은 4 GiB, 정상 관측 목표는 6 GiB, 전체 설계 예산은 8 GiB다.

`formal-controls.patch.in`은 보존된 B/R 기준 프로필에 적용하는 Test-only 변경이다. `controls.json`에 명시한 기준 디렉터리에서 각 원본 SHA256을 대조한다. 템플릿의 `@QUALIFIED_WORKSPACE@`와 `@QUALIFIED_TMP@`를 보존된 프로필의 워크스페이스 및 임시 루트로 복원한 뒤 격리 사본에 `git apply`로 적용하고 결과 SHA256을 대조한다. 추가되는 교정 소스는 `qualification-calibration/`에 있다. 실제 계측에는 보존된 사설 계측기, 전용 macOS 환경 및 프로필이 지정한 증거 입력이 필요하다. 프로필에 기록된 실행 예산은 해당 과거 실행에만 적용된다.
