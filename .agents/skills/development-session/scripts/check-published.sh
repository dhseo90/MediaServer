#!/bin/sh
# 파일 용도: 검토한 작업 커밋의 로컬·upstream·실제 원격 결속을 읽기 전용으로 확인한다.
set -eu
fail() { echo "$1" >&2; exit 1; }
resume_task=
if [ "${1:-}" = "--resume" ]; then
    [ "$#" = 5 ] || fail "usage: check-published.sh --resume task branch work-base reviewed-commit"
    resume_task=$2
    case "$resume_task" in ''|*[!A-Za-z0-9_-]*) fail "invalid work ID";; esac
    shift 2
fi
[ "$#" = 3 ] || fail "usage: check-published.sh branch work-base reviewed-commit"
branch=$1
base=$2
candidate=$3
[ "$branch" != main ] && [ "$(git branch --show-current)" = "$branch" ] || fail "wrong work branch"
[ "$(git rev-parse --verify "$base^{commit}")" = "$base" ] || fail "invalid work base"
[ "$(git rev-parse HEAD)" = "$candidate" ] && [ "$base" != "$candidate" ] || fail "missing reviewed commit"
git merge-base --is-ancestor "$base" "$candidate" || fail "work base is not an ancestor"
status=$(git status --porcelain --untracked-files=all)
[ -z "$status" ] || fail "uncommitted or untracked changes"
[ "$(git rev-parse --abbrev-ref '@{upstream}')" = "origin/$branch" ] || fail "wrong upstream"
[ "$(git rev-parse '@{upstream}')" = "$candidate" ] || fail "upstream differs"
ref="refs/heads/$branch"
observed=$(git ls-remote --exit-code origin "$ref") || fail "remote ref unavailable"
[ "$observed" = "$(printf '%s	%s' "$candidate" "$ref")" ] || fail "live remote differs"
echo "Git refs match $candidate (ahead=0 behind=0). Publication verified."

[ -n "$resume_task" ] || exit 0
# 읽기 전용 복구에서는 게시된 단일 현재 행만 사용한다. 남은 예산은 새 승인으로 해석하지 않는다.
backlog=$(git show "$candidate:docs/development-backlog.md") || fail "published backlog unavailable"
active=0
if [ -e .media_server.test/official-active.json ] || [ -L .media_server.test/official-active.json ]; then
    active=1
fi
printf '%s\n' "$backlog" | awk -F '[|]' -v task="$resume_task" -v branch="$branch" -v base="$base" -v active="$active" '
    $0 == "| 작업 ID | 브랜치 | 기준 SHA | 상태 | 통합 잔여 | 집중 잔여 | 실기 잔여 | 실행 소유권 |" {
        headers++; inside=1; next
    }
    inside && /^\| --- / { next }
    inside && !/^\|/ { inside=0; next }
    inside {
        rows++
        for (i=2; i<NF; i++) { gsub(/^ +| +$/, "", $i) }
        if (NF!=10 || $2!=task || $3!=branch || $4!=base || $5 !~ /^(active|stopped|closed)$/ ||
            $6 !~ /^[0-9]+$/ || $7 !~ /^([0-9]+|plan)$/ || $8 !~ /^[0-9]+$/ || $9 !~ /^[A-Za-z0-9_.-]+$/) next
        valid++; state=$5; bundle=$6; focused=$7; runtime=$8; owner=$9
    }
    END {
        if (headers!=1 || rows!=1 || valid!=1) { print "current work ID or recovery record differs" > "/dev/stderr"; exit 1 }
        if (owner!="none" || active) action="observe-owner"
        else if (state=="closed" || state=="stopped") action="hold"
        else if (focused!="plan" && bundle+0==0 && focused+0==0 && runtime+0==0) action="budget-exhausted"
        else action="consult-approved-scope"
        print "task=" task " state=" state " bundle=" bundle " focused=" focused " runtime=" runtime " owner=" owner " action=" action
    }
'
# CI가 지정된 경우에만 같은 후보의 실제 원격 run을 대조한다.
node "$(dirname "$0")/../../../../scripts/internal/ci_checkpoint_policy.mjs" "$resume_task" "$branch" "$candidate"
