#!/usr/bin/env bash
# Dismisses a maintenance finding and pushes that to main (design:
# docs/superpowers/specs/2026-12-29-maintenance-findings-commands-design.md). Run by `make maintenance-dismiss`, with
# the finding's ID in the environment variable ID, in a clean worktree with a detached HEAD.
#
# Exit 0 means that the finding is dismissed on origin/main. On any failure the worktree is left clean, where it was.
set -uo pipefail

FINDINGS=docs/maintenance/findings.md
ATTEMPTS=5
# In seconds since the start. The caller stops this after 3 minutes, so it is over by 170: from WORK_ENDS on, a
# command gets one second and its grace, which leaves the rest to put the worktree back.
LAST_START=90
WORK_ENDS=125

fail() {
  echo "maintenance-dismiss: $*" >&2
  exit 1
}

# at_most <seconds>: that limit, or what is left of the time for work.
at_most() {
  local left=$((WORK_ENDS - SECONDS))
  ((left > 0)) || left=1
  echo $((left < $1 ? left : $1))
}

# What may take long runs in the background, because a signal waits for a command in the foreground. A checkout or a
# commit stays in the foreground: half of one would leave a worktree that is hard to put back.
fetch_main() {
  # FETCH_HEAD belongs to this worktree. origin/main belongs to all of them, and another session may move it.
  timeout -k 2 "$(at_most 25)" git fetch --quiet --no-tags origin refs/heads/main &
  wait $! || fail "couldn't fetch main from origin"
  fetched=$(git rev-parse --verify FETCH_HEAD) || fail "couldn't read what was fetched"
}

# in_node <script> [argument…]: like the Makefile's MAINTENANCE_NODE. The ID stays in the environment.
in_node() {
  container=cablan-maintenance-dismiss-$$
  timeout -k 2 "$(at_most 30)" docker run --rm --init --name "$container" --user "$(id -u):$(id -g)" -e ID \
    -v "$PWD":/repo -w /repo node:24-bookworm-slim node "$@" &
  wait $! || return
  container=
}

# Runs at every end after `start` is set. A second signal must not stop it.
finish() {
  local code=$?
  trap - EXIT
  trap '' HUP INT PIPE TERM
  # shellcheck disable=SC2046
  kill $(jobs -p) 2>/dev/null
  wait
  if ((code)); then
    # One that outlived its command could still write.
    [[ -z $container ]] || timeout -k 2 5 docker rm -f "$container" >/dev/null 2>&1
    [[ -z $editing ]] || timeout -k 2 10 git checkout --quiet HEAD -- "$FINDINGS"
    timeout -k 2 10 git checkout --quiet --detach "$start" ||
      echo "maintenance-dismiss: couldn't put the worktree back at $start" >&2
  fi
  rm -f "$push_log"
  exit "$code"
}

main() {
  local LC_ALL=C
  [[ ${ID-} =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] ||
    fail 'usage: make maintenance-dismiss ID=<id>, with only ASCII letters, digits, dots, _ and - in the ID'
  cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 1
  exec </dev/null
  export GIT_TERMINAL_PROMPT=0

  local changes
  changes=$(timeout -k 2 "$(at_most 10)" git status --porcelain --untracked-files=normal) ||
    fail "couldn't tell whether the worktree is clean"
  [[ -z $changes ]] || fail 'the worktree is not clean'
  git symbolic-ref --quiet HEAD >/dev/null
  case $? in
    0) fail 'a branch is checked out; check out origin/main with --detach' ;;
    1) ;;
    *) fail "couldn't read HEAD" ;;
  esac

  start=$(git rev-parse --verify HEAD) || fail "couldn't read HEAD"
  push_log=$(mktemp) || fail "couldn't make a temporary file"
  container='' editing=''
  trap finish EXIT
  trap 'exit 129' HUP
  trap 'exit 130' INT
  trap 'exit 141' PIPE
  trap 'exit 143' TERM

  fetch_main
  # The push would publish them.
  git merge-base --is-ancestor "$start" "$fetched" || fail "HEAD has commits that aren't on origin/main"

  local attempt base
  for ((attempt = 1; attempt <= ATTEMPTS && SECONDS <= LAST_START; attempt++)); do
    base=$fetched
    timeout -k 2 "$(at_most 20)" git checkout --quiet --detach "$base" || fail "couldn't check out origin/main"

    editing=yes
    in_node scripts/maintenance/run-findings.mjs --dismiss || fail "couldn't dismiss $ID"
    git diff --quiet -- "$FINDINGS"
    case $? in
      0)
        echo "maintenance-dismiss: $ID is dismissed on origin/main already"
        exit 0
        ;;
      1) ;;
      *) fail "couldn't tell whether $FINDINGS changed" ;;
    esac
    in_node scripts/maintenance/collect.mjs --start >/dev/null || fail "the next round couldn't read the result"
    timeout -k 2 "$(at_most 15)" git commit --quiet -m "docs(maintenance): dismiss $ID" -- "$FINDINGS" ||
      fail "couldn't commit"
    editing=

    # Without tags: the user's configuration may send local ones along.
    timeout -k 2 "$(at_most 30)" git push --quiet --no-follow-tags origin HEAD:refs/heads/main 2>"$push_log" &
    if wait $!; then
      echo "maintenance-dismiss: $ID is dismissed on origin/main"
      exit 0
    fi
    # Main may have moved, maybe even by this push, if it was cut off after it arrived. The next attempt sees that.
    fetch_main
    if [[ $fetched = "$base" ]]; then
      cat "$push_log" >&2
      fail "couldn't push to main"
    fi
  done
  fail 'main kept moving, or the time was up; try again'
}

# A checkout may replace this file while it runs, so bash has to have read all of it before.
main
