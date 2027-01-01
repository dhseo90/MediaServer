---
name: development-session
description: MediaServer 개발 세션을 인계받거나 승인된 작업 브랜치의 변경 단위를 원격과 대조해 마감할 때 사용한다.
---

# 세션 복구와 원격 마감

[공통 개발 방법론](../../../docs/development-methodology.md)을 따른다. 차단이 해소된 기존 진행 단위는 명시적 재개 시 `resume 작업ID --resolved-unit 단위명`으로 복구한다. 반환된 hold와 단위 단계를 구분한다. 일반 오류는 해당 기능에서 복구하며 승인된 일반 revert도 즉시 게시한다.

[현재 상태](../../../docs/current-status.md)를 먼저 읽는다. Backlog는 필요한 절만 찾는다. 단위를 마치면 현재 상태를 덮어쓰고 Backlog에는 결과 한 줄만 더한다.

저장소 루트에서 `git status --short --branch --untracked-files=all`과 `git worktree list`를 확인하고 현재 상태의 작업·기준 커밋과 대조한다. 읽기 전용 작업이나 사용자가 금지한 작업에는 게시 절차를 적용하지 않는다. 별도 worktree를 만들거나 타인의 작업을 정리할 권한은 생기지 않는다.

개발 단위를 착수하거나 인계할 때는 [개발 단위 착수와 재개](../../../docs/development-guide.md#개발-단위-착수와-재개)의 비공개 상태부터 대조한다. 진행 단위는 해당 단계부터 마감하고 새 단위마다 실제 `start` 판정을 실행한다. 일반 중단을 관측하면 즉시 저장한다. 명시적인 재개나 새 실행 지시가 있어야 후속 착수를 다시 판정한다.

게시된 지점에서 다시 시작할 때는 [Backlog](../../../docs/development-backlog.md)의 최신 작업 행과 그 설명을 읽는다. 기존 마감 도구에 선택적으로 `--resume <작업-ID> <브랜치> <작업-base> <검토한-커밋>`을 주면 실제 원격과 동일한 커밋의 상태·남은 예산·소유권을 표시한다. 집중 잔여가 `plan`이면 기능별 누적 기록과 승인 범위를 확인한다. 숫자 상한·소유권·중단은 그대로 적용한다. 이 조회는 실행을 시작하지 않는다. 표가 없거나 checkout이 진행 중이면 현지 diff와 담당 실행 기록에서 직접 복구한다. Backlog의 현재 CI 행이 required이면 동일 commit/tree의 승인된 checkpoint 또는 dispatch run을 조회한다. unneeded·deferred는 조회 없이 해당 상태를 표시한다.

남은 예산만으로 과거 작업을 다시 시작하지 않는다. 중단·종료, 누적 실패, 살아 있는 자식·포트·cleanup, CI run ID를 먼저 대조한다. 소유권이 있는 경우 해당 실행을 관찰한다. 조회 실패로 실제 상태를 확인할 수 없다면 그 조건을 보고한다. 의미 있는 작업 종료 시 [개발 가이드](../../../docs/development-guide.md#개발-세션과-도구)에 따라 GPT와 Codex 각각의 유지·전환 근거와 다음 작업의 기준 SHA를 보고한다.

마감할 때 `git diff`, `git diff --cached`, untracked 목록에서 승인된 파일과 사용자의 기존 변경을 구별한다. 일반 push 전에 상대 원격에 새로 도입될 커밋과 blob을 확인한다. 첫 브랜치 게시 시 이미 원격에 있는 base를 기준으로 삼는다. 파일 내용뿐 아니라 커밋 작성자·메시지, 영상 출처와 라이선스도 확인한다. 정제한 상태를 기록하고 정확한 파일만 stage한다.

일반 commit·push 후 아래 명령에 작업 시작 SHA와 **검토한 커밋의 전체 SHA**를 넣는다. Git 조회 실패도 마감 보류다. 별도 사용자 변경이 남았으면 스크립트가 보류한 경로를 소유자와 대조하고 사용자 파일을 임의 정리하지 않는다.

```sh
sh .agents/skills/development-session/scripts/check-published.sh <branch> <work-base> <reviewed-commit>
sh .agents/skills/development-session/scripts/check-published.sh --resume <작업-ID> <branch> <work-base> <reviewed-commit>
```

Git 대조가 성공하면 원격 게시 완료다. CI 불필요·통합 경계 이연·진행 중·같은 후보 성공·실패·취소/대체·필수 미확인을 따로 기록한다. 필요한 gate가 열리기 전에는 그 결과에 의존하는 일만 보류한다. 최종 PR과 Release의 필수 검사 및 공식 인수는 해당 SHA·Tree에서 확인한다.
