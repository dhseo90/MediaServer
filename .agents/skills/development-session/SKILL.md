---
name: development-session
description: MediaServer 개발 세션을 인계받거나 승인된 작업 브랜치의 변경 단위를 원격과 대조해 마감할 때 사용한다.
---

# 세션 복구와 원격 마감

저장소 루트에서 `git status --short --branch --untracked-files=all`과 `git worktree list`를 확인하고 Backlog의 작업 ID·base·예산과 대조한다. 읽기 전용 작업이나 사용자가 금지한 작업에는 게시 절차를 적용하지 않는다. 별도 worktree를 만들거나 타인의 작업을 정리할 권한은 생기지 않는다.

마감할 때 `git diff`, `git diff --cached`, untracked 목록에서 승인된 파일과 사용자의 기존 변경을 구별한다. 일반 push 전에 상대 원격에 새로 도입될 커밋과 blob을 확인한다. 첫 브랜치 게시 시 이미 원격에 있는 base를 기준으로 삼는다. 파일 내용뿐 아니라 커밋 작성자·메시지, 영상 출처와 라이선스도 확인한다. 정제한 상태를 기록하고 정확한 파일만 stage한다.

일반 commit·push 후 아래 명령에 작업 시작 SHA와 **검토한 커밋의 전체 SHA**를 넣는다. Git 조회 실패도 마감 보류다. 별도 사용자 변경이 남았으면 스크립트가 보류한 경로를 소유자와 대조하고 사용자 파일을 임의 정리하지 않는다.

```sh
sh .agents/skills/development-session/scripts/check-published.sh <branch> <work-base> <reviewed-commit>
gh run list --branch <branch> --commit <reviewed-commit> --workflow preflight.yml --event push
gh run view <run-id> --json headSha,event,status,conclusion,jobs
```

Git 대조 성공과 해당 SHA의 push Preflight/static-gates 성공을 모두 확인한다. CI 대기·실패·미조회, PR 전용 검사, 미실행 공식 검증을 분리해 보고한다. 새 커밋이 생겼으면 이전 CI를 승계하지 않는다.
