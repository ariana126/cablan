#!/usr/bin/env bash
# Tests check-claude-md-size.sh against a throwaway repository.
# Run: bash .claude/hooks/check-claude-md-size.test.sh
set -euo pipefail

hook="$(cd "$(dirname "$0")" && pwd)/check-claude-md-size.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
repo="$tmp/repo"
module=backend/src/modules/boms
git init -q "$repo"
git -C "$repo" commit -q --allow-empty -m init
git -C "$repo" worktree add -q "$tmp/linked" -b linked
mkdir -p "$repo/$module"

failed=0
report() { if [ "$1" = 0 ]; then echo "ok   $2"; else echo "FAIL $2"; failed=1; fi; }
run() { status=0; out=$(printf '%s' "$1" | bash "$hook" 2>&1) || status=$?; }
edit() { run "$(jq -nc --arg p "$1" '{tool_input: {file_path: $p}}')"; }
sized() { head -c "$2" /dev/zero | tr '\0' x > "$1"; }

silent() { # name
  local r=0; [ "$status" = 0 ] && [ -z "$out" ] || r=1; report "$r" "$1"
}
warns() { # name subject size limit
  local r=0 text
  text=$(jq -r '.hookSpecificOutput.additionalContext' <<<"$out" 2>/dev/null) || r=1
  [ "$status" = 0 ] || r=1
  [[ "${text:-}" == "$2"* ]] || r=1 # opens the message: the text also mentions the root file
  for part in "$3" "$4"; do [[ "${text:-}" == *"$part"* ]] || r=1; done
  report "$r" "$1"
}

at_limit() { sized "$1" "$2"; edit "$1"; }

at_limit "$repo/CLAUDE.md" 20480; silent "root at its limit"
at_limit "$repo/CLAUDE.md" 20481; warns "root over its limit" "CLAUDE.md is" 20481 20480
at_limit "$repo/backend/CLAUDE.md" 25600; silent "project at its limit"
at_limit "$repo/backend/CLAUDE.md" 25601; warns "project over its limit" backend/CLAUDE.md 25601 25600
at_limit "$repo/$module/CLAUDE.md" 15360; silent "nested at its limit"
at_limit "$repo/$module/CLAUDE.md" 15361; warns "nested over its limit" "$module/CLAUDE.md" 15361 15360
at_limit "$repo/README.md" 30000; silent "another file"
edit "$repo/nowhere/CLAUDE.md"; silent "a missing file"
run '{}'; silent "no file_path"

export CLAUDE_PROJECT_DIR="$repo"
at_limit "$tmp/linked/CLAUDE.md" 20481; warns "root of a linked worktree" "CLAUDE.md is" 20481 20480

exit "$failed"
