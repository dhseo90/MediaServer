#!/bin/sh
# 파일 용도: 검토한 작업 커밋의 로컬·upstream·실제 원격 결속을 읽기 전용으로 확인한다.
set -eu
fail() { echo "$1" >&2; exit 1; }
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
echo "Git refs match $candidate (ahead=0 behind=0). Check push CI for this SHA."
