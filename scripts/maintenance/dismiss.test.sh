#!/usr/bin/env bash
# Tests `make maintenance-dismiss` and `make maintenance-findings` as Cablan Director calls them. Each case gets a
# temporary repository with this Makefile and these scripts, and a bare one beside it as its origin, so nothing here
# can reach the real one.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd) || exit 1

# A caller's variables would lead git or make elsewhere: this runs from make, and maybe from a git hook.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars) MAKEFLAGS MFLAGS MAKEOVERRIDES MAKELEVEL ID
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_NAME=Test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=Test GIT_COMMITTER_EMAIL=test@example.com

FINDINGS=docs/maintenance/findings.md
root=$(mktemp -d) || exit 1
# If a temporary repository isn't there, git must not take the one around it.
export GIT_CEILING_DIRECTORIES=$root
trap 'rm -rf "$root"' EXIT
trap 'exit 130' INT TERM
failures=0

# --- The repository that every case starts from: two commits, HEAD detached at the newest ---

template=$root/template
mkdir -p "$template/work/docs/maintenance/"{facts,reports}
cp "$here/Makefile" "$template/work/"
# All of them, as those of the maintenance import some of the others.
cp -r "$here/scripts" "$template/work/"
cat >"$template/work/$FINDINGS" <<'END'
# Maintenance findings

To dismiss a finding, set its status to `dismissed`. Keep every line in the table; write `\|` for a bar.

| ID | Check | Title | Place | First report | Status |
| --- | --- | --- | --- | --- | --- |
| docs-a | docs | A \| title | a.md | 2027-01-02 | open |
| docs-a-b | docs | Another | b.md | 2027-01-02 | open |
| docs-done | docs | Done | c.md | 2027-01-02 | dismissed |
END
cat >"$template/work/docs/maintenance/facts/2027-01-02.json" <<'END'
{ "schema": 1, "round": "2027-01-02", "date": "2027-01-02", "checks": { "disk": { "status": "ok", "figures": {},
  "items": [{ "id": "disk-x-1", "check": "disk", "title": "X | y", "place": "x" }] } } }
END
printf '# Report\n\n## Needs you\n\n1. **Disk** (`disk-x-1`). Full.\n\n## Details\n' \
  >"$template/work/docs/maintenance/reports/2027-01-02.md"
git init -q --bare -b main "$template/origin.git" || exit 1
git init -q -b main "$template/work" || exit 1
git -C "$template/work" remote add origin ../origin.git
echo one >"$template/work/other.txt"
git -C "$template/work" add -A
git -C "$template/work" commit -qm first
echo two >"$template/work/other.txt"
git -C "$template/work" commit -qam second
git -C "$template/work" push -q origin main
git -C "$template/work" checkout -q --detach

# --- Helpers ---

problem() {
  # The end of a long output has the reason.
  tail -n 4 <<<"$*" | sed 's/^/    /'
  bad=1
}
in_work() { git -C "$case/work" "$@"; }
main_now() { git -C "$case/origin.git" rev-parse main; }
main_file() { git -C "$case/origin.git" show "main:$FINDINGS"; }
commits_of_main() { git -C "$case/origin.git" rev-list --count main; }

# dismiss <id> [make argument…]: runs the real target, and leaves its exit code in $code and what it said in $said.
dismiss() {
  local url
  url=$(in_work remote get-url --push --all origin)
  if [[ $url != ../origin.git || ! -d $case/origin.git ]]; then
    echo "the origin of $case/work is $url, not the local one" >&2
    exit 1
  fi
  said=$(make -C "$case/work" --silent --no-print-directory maintenance-dismiss "ID=$1" 2>&1)
  code=$?
}
# hook <name> <where: work or origin.git>: installs standard input as a git hook.
hook() {
  local folder=$case/$2
  [[ $2 = work ]] && folder+=/.git
  { echo '#!/usr/bin/env bash'; cat; } >"$folder/hooks/$1"
  chmod +x "$folder/hooks/$1"
}
succeeds() { ((code == 0)) || problem "exit $code: $said"; }
# fails <pattern>: it failed for that reason, and neither main nor the worktree changed.
fails() {
  ((code != 0)) || problem 'exit 0'
  [[ $said =~ $1 ]] || problem "it didn't say $1: $said"
  [[ $(main_now) = "$main" ]] || problem 'main changed'
  [[ $(in_work rev-parse HEAD) = "$head" ]] || problem 'HEAD moved'
  [[ $(in_work status --porcelain) = "$status" ]] || problem "the worktree changed: $(in_work status --porcelain)"
}
# one_commit <id>: main got one commit, which changes one line of findings.md, and the worktree is clean at it.
one_commit() {
  [[ $(main_now) = "$(in_work rev-parse HEAD)" ]] || problem "HEAD isn't at main"
  [[ -z $(in_work status --porcelain) ]] || problem 'the worktree is not clean'
  [[ $(in_work log -1 --format=%B) = "docs(maintenance): dismiss $1" ]] || problem 'another message'
  [[ $(in_work diff --name-only HEAD~) = "$FINDINGS" ]] || problem 'another file changed'
  [[ $(in_work diff HEAD~ | grep -c '^+|') = 1 ]] || problem 'not one row changed'
}

# case_of <name> <function>: runs the function on a fresh copy.
case_of() {
  local started=$SECONDS
  case=$root/case bad=
  rm -rf "$case"
  cp -a "$template" "$case"
  main=$(main_now) head=$(in_work rev-parse HEAD) status=
  "$2"
  if [[ $bad ]]; then
    failures=$((failures + 1))
    echo "not ok - $1"
  else echo "ok - $1 ($((SECONDS - started))s)"; fi
}

# --- Cases ---

lists() {
  local json
  json=$(make -C "$case/work" --silent --no-print-directory maintenance-findings 2>/dev/null) || problem 'it failed'
  [[ $json = '{'* && $json = *'}' ]] || problem "more than JSON: $json"
  [[ $json = *'"id": "docs-a"'* && $json = *'"id": "disk-x-1"'* && $json != *docs-done* ]] || problem "$json"
  [[ -z $(in_work status --porcelain) ]] || problem 'it changed a file'
  rm "$case/work/$FINDINGS"
  json=$(make -C "$case/work" --silent --no-print-directory maintenance-findings 2>/dev/null) && problem 'exit 0 without findings.md'
  [[ -z $json ]] || problem "output without findings.md: $json"
}

dismisses_row() {
  # A tag of the caller's own, which this setting would push along.
  in_work config push.followTags true
  in_work tag -a -m mine private
  dismiss docs-a
  succeeds
  [[ -z $(git -C "$case/origin.git" tag) ]] || problem 'a local tag was published'
  one_commit docs-a
  main_file | grep -qxF '| docs-a | docs | A \| title | a.md | 2027-01-02 | dismissed |' || problem 'the row is wrong'
  main_file | grep -q '^| docs-a-b .* open |$' || problem 'the longer ID changed too'
}

dismisses_item() {
  # From an older commit of main.
  in_work checkout -q --detach HEAD~
  dismiss disk-x-1
  succeeds
  one_commit disk-x-1
  [[ $(main_file | tail -1) = '| disk-x-1 | disk | X \| y | x | 2027-01-02 | dismissed |' ]] || problem 'the row is wrong'
}

dismissed_already() {
  dismiss docs-done
  succeeds
  [[ $(main_now) = "$main" ]] || problem 'main changed'
  [[ -z $(in_work status --porcelain) ]] || problem 'the worktree is not clean'
}

bad_ids() {
  local id
  # shellcheck disable=SC2016
  for id in '$(shell touch x)' '$(touch x)' '`touch x`' 'docs-a;touch x' "docs-a'" 'docs-a"' $'docs-a\ntouch x' $'docs-a\n' \
    '$(error x)' 'docs-a b' '../docs-a' '-docs-a' 'docs-é' '$$ID' ''; do
    dismiss "$id"
    fails 'ID=<id>'
  done
  # The same from the environment, which make doesn't touch.
  # shellcheck disable=SC2016
  said=$(ID='$(shell touch x)' make -C "$case/work" --silent maintenance-dismiss 2>&1)
  code=$?
  fails 'ID=<id>'
  [[ ! -e $case/work/x ]] || problem 'something ran'
}

unknown_id() {
  in_work checkout -q --detach HEAD~
  head=$(in_work rev-parse HEAD)
  dismiss docs
  fails 'no finding has the ID docs'
}

not_clean() {
  echo mine >"$case/work/new.txt"
  status='?? new.txt'
  dismiss docs-a
  fails 'not clean'
  rm "$case/work/new.txt"
  echo mine >>"$case/work/$FINDINGS"
  status=" M $FINDINGS"
  dismiss docs-a
  fails 'not clean'
  [[ $(tail -1 "$case/work/$FINDINGS") = mine ]] || problem 'the change is lost'
}

on_a_branch() {
  in_work checkout -q main
  dismiss docs-a
  fails 'branch'
  [[ $(in_work symbolic-ref --short HEAD) = main ]] || problem 'the branch is not checked out any more'
}

unpublished_commit() {
  in_work commit -q --allow-empty -m mine
  head=$(in_work rev-parse HEAD)
  dismiss docs-a
  fails "aren't on origin/main"
}

# Moves main as someone else would, with the commands on standard input, in a clone of its own.
move_main() {
  hook pre-push work <<END
unset \$(git rev-parse --local-env-vars)
$1
git clone -q "$case/origin.git" "$case/other-\$\$" && cd "$case/other-\$\$" || exit 1
$(cat)
git commit -qam theirs && git push -q origin main
END
}

main_moves() {
  move_main "[[ ! -e $case/moved ]] || exit 0; touch $case/moved" <<<"sed -i '/^| docs-a-b /s/open/dismissed/' $FINDINGS"
  dismiss docs-a
  succeeds
  one_commit docs-a
  [[ $(commits_of_main) = 4 ]] || problem "$(commits_of_main) commits, not 4"
  [[ $(main_file | grep -c 'dismissed |$') = 3 ]] || problem 'a dismissal is lost'
}

same_dismissal_wins() {
  move_main '' <<<"sed -i '/^| docs-a /s/open/dismissed/' $FINDINGS"
  dismiss docs-a
  succeeds
  [[ $(git -C "$case/origin.git" log -1 --format=%s main) = theirs ]] || problem 'it committed again'
  [[ -z $(in_work status --porcelain) ]] || problem 'the worktree is not clean'
}

main_never_rests() {
  move_main "echo >>$case/pushes" <<<'date +%N >>other.txt'
  dismiss docs-a
  main=$(main_now)
  fails 'kept moving'
  [[ $(wc -l <"$case/pushes") = 5 ]] || problem "$(wc -l <"$case/pushes") attempts, not 5"
}

push_refused() {
  hook pre-receive origin.git <<<"echo >>$case/pushes; echo 'main is protected'; exit 1"
  dismiss docs-a
  fails 'main is protected'
  [[ $(wc -l <"$case/pushes") = 1 ]] || problem 'it tried again'
}

commit_refused() {
  hook pre-commit work <<<'exit 1'
  dismiss docs-a
  fails "couldn't commit"
}

next_round_fails() {
  # Newer than the newest report, so only the next round reads it.
  echo '{' >"$case/work/docs/maintenance/facts/2027-01-09.json"
  in_work add -A
  in_work commit -qm broken
  in_work push -q origin HEAD:main
  main=$(main_now) head=$main
  dismiss docs-a
  fails '2027-01-09.json'
}

stopped() {
  hook pre-push work <<<"touch $case/pushing; exec sleep 60"
  make -C "$case/work" --silent maintenance-dismiss ID=docs-a >"$case/said" 2>&1 &
  local pid=$! started=$SECONDS
  until [[ -e $case/pushing ]] || ((SECONDS - started > 20)); do sleep 0.1; done
  [[ -e $case/pushing ]] || problem "it never pushed: $(<"$case/said")"
  kill -TERM "$pid"
  wait "$pid"
  code=$? said=$(<"$case/said")
  # Make may end before the script does.
  until [[ $(in_work rev-parse HEAD) = "$head" ]] || ((SECONDS - started > 20)); do sleep 0.1; done
  fails ''
}

case_of 'the findings are printed as JSON, and nothing without findings.md' lists
case_of 'a row is dismissed with one commit' dismisses_row
case_of "a script's item gets a row, from an older commit" dismisses_item
case_of 'a dismissed finding needs no commit' dismissed_already
case_of 'an ID never runs as code' bad_ids
case_of 'the start of an ID is unknown' unknown_id
case_of "a worktree that isn't clean is refused and left alone" not_clean
case_of 'a checked out branch is refused' on_a_branch
case_of 'an unpublished commit is refused' unpublished_commit
case_of 'main moves before the push' main_moves
case_of 'main moves by the same dismissal' same_dismissal_wins
case_of 'main moves every time' main_never_rests
case_of 'a push that is refused leaves the worktree as it was' push_refused
case_of 'so does a commit that fails' commit_refused
case_of "so does a file that the next round couldn't read" next_round_fails
case_of 'so does a signal' stopped

((failures == 0)) || { echo "dismiss.test.sh: $failures failed" >&2; exit 1; }
