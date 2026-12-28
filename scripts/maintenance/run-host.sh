#!/usr/bin/env bash
# Collects what the maintenance report needs from this machine and GitHub: git, gh, docker, df and du, which
# the Node image doesn't have. Like run-tools.sh, it leaves each output in .tmp/maintenance/ as <name>.json or
# <name>.txt, or <name>.error with one line saying why not. repo.mjs, ci.mjs and disk.mjs read the files.
#
#   run-host.sh <start of the period, as YYYY-MM-DD>
#
# It only reads: it fetches nothing, and deletes nothing but its own old output. So the branches of origin are
# as old as the last fetch.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 1

since=${1:-}
if [[ ! $since =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || ! date -d "$since" >/dev/null 2>&1; then
  echo 'usage: run-host.sh <start of the period, as YYYY-MM-DD>' >&2
  exit 2
fi

# Flaky jobs are looked for over 30 days, also when the period is shorter; parseCi counts the period's own runs.
ci_since=$(date -u -d '30 days ago' +%F)
[[ $since < $ci_since ]] && ci_since=$since

QUICK=30
SLOW=60
# Docker measures every volume, beside tools that take 4 minutes anyway.
VOLUMES=180
GITHUB_AT_ONCE=6

OUT=.tmp/maintenance
mkdir -p "$OUT" || exit 1
rm -f "$OUT"/{git-{files,changed,branches,worktrees},ci,disk-{free,folders},docker-{images,containers,build-cache,volumes,volume-sizes}}.{json,txt,error,log,part}

# collect <file> <seconds> <command>: the command's output becomes the file, if it ends well and in time.
collect() {
  local file=$1 name=${1%.*} limit=$2 code
  shift 2
  timeout -k 5 "$limit" "$@" >"$OUT/$name.part" 2>"$OUT/$name.log"
  code=$?
  if ((code == 0)); then
    mv "$OUT/$name.part" "$OUT/$file"
    return
  fi
  rm -f "$OUT/$name.part"
  case $code in
    124 | 137) echo "stopped after its $limit seconds" ;;
    127) echo "a command it needs isn't on this machine" ;;
    *) echo "the command stopped with exit code $code" ;;
  esac >"$OUT/$name.error"
}

# docker_api <path> <jq filter>: Docker's own API, because `docker system df` measures the volumes too,
# which takes over a minute, and then says nothing about the rest. The filter leaves out labels and commands,
# which may hold anything.
docker_api() {
  # shellcheck disable=SC2016
  bash -c 'set -o pipefail; curl -sSf --unix-socket /var/run/docker.sock "http://localhost$1" | jq -ec "$2"' docker "$@"
}
export -f docker_api

# The runs of both workflows, without those of a fork, whose names anybody can choose, and the jobs of every attempt that parseCi needs: of the failed runs, the repeated
# ones, and the others on a failed run's commit. Jobs that can't be read are null.
ci_runs() {
  set -o pipefail
  local runs
  runs=$(for workflow in ci.yml ci-scoped.yml; do
    gh api --paginate "repos/{owner}/{repo}/actions/workflows/$workflow/runs?per_page=100&created=%3E%3D$1" --jq '
      .workflow_runs[] | select(.head_repository.id == .repository.id) | {databaseId: .id, workflowName: .name, displayTitle: .display_title, headSha: .head_sha,
        attempt: .run_attempt, status, conclusion, createdAt: .created_at}' || exit 1
  done | jq -sc .) || return 1
  jq -r '
    def failed: .conclusion | IN("failure", "timed_out", "startup_failure");
    ([.[] | select(failed or .attempt > 1) | .headSha] | unique) as $commits
    | .[] | select(.headSha | IN($commits[])) | .databaseId as $id | range(1; .attempt + 1) | "\($id) \(.)"
  ' <<<"$runs" | xargs -r -P "$2" -L 1 bash -c '
    gh run view "$0" --attempt "$1" --json jobs --jq "{run: $0, attempt: $1, jobs: [.jobs[] | {name, conclusion}]}" ||
      echo "{\"run\":$0,\"attempt\":$1,\"jobs\":null}"
  ' | jq -sc --argjson runs "$runs" '{runs: $runs, jobs: .}'
}
export -f ci_runs

# folder_size <folder>: one line, "<kilobytes><tab><folder>". A folder in the repository is "repo:<path from its
# root>"; elsewhere ~ stands for the home folder. disk.mjs decides which of them may be named. du also fails over
# a single folder it may not read, and its total is then still right but for that.
folder_size() {
  local kilobytes name=${1/#"$HOME"/\~}
  [[ $1 == "$ROOT"/* ]] && name=repo:${1#"$ROOT"/}
  kilobytes=$(timeout -k 5 "$SLOW" du -sk "$1" 2>/dev/null | cut -f1)
  printf '%s\t%s\n' "${kilobytes:-unmeasured}" "$name"
}
export -f folder_size
export SLOW

# The caches, the transcripts, and the folders that hold worktrees.
folder_sizes() {
  set -o pipefail
  local worktrees
  worktrees=$(git worktree list --porcelain | sed -n 's/^worktree //p') || return 1
  # The first one is the main checkout.
  export ROOT=${worktrees%%$'\n'*}
  {
    printf '%s\n' "$HOME/.npm" "$HOME/.cache" "$HOME/.claude/projects"
    tail -n +2 <<<"$worktrees" | xargs -r -d '\n' dirname | sort -u
  } | while IFS= read -r folder; do if [ -d "$folder" ]; then printf '%s\n' "$folder"; fi; done |
    xargs -r -d '\n' -P 4 -I{} bash -c 'folder_size "$1"' folder {} | sort -t $'\t' -k 2
}
export -f folder_sizes

# Each `timeout` leads a process group of its own, so killing the jobs alone would leave their commands running.
kill_tree() {
  local child
  for child in $(pgrep -P "$1"); do kill_tree "$child"; done
  kill "$1" 2>/dev/null
}
stop() {
  trap - INT TERM
  for job in $(jobs -p); do kill_tree "$job"; done
  exit 130
}
trap stop INT TERM

collect git-files.txt $QUICK git ls-files &
collect git-changed.txt $QUICK git log --since="${since}T00:00:00Z" --numstat --no-renames --format= HEAD &
collect git-branches.txt $QUICK git for-each-ref --format='%(committerdate:short)%09%(refname)' refs/heads refs/remotes &
collect git-worktrees.txt $QUICK git worktree list --porcelain &
collect ci.json 120 bash -c 'ci_runs "$@"' ci "$ci_since" $GITHUB_AT_ONCE &
collect disk-free.txt $QUICK df -Pk . &
collect disk-folders.txt $((2 * SLOW + 10)) bash -c folder_sizes &
collect docker-images.json $QUICK bash -c 'docker_api "$@"' api '/system/df?type=image' \
  '[.Images[] | {size: .Size, shared: .SharedSize, containers: .Containers}]' &
collect docker-containers.json $QUICK bash -c 'docker_api "$@"' api '/containers/json?all=true' \
  '[.[] | {state: .State, volumes: [.Mounts[] | select(.Type == "volume") | .Name]}]' &
collect docker-build-cache.json $QUICK bash -c 'docker_api "$@"' api '/system/df?type=build-cache' \
  'if has("BuildCache") then [(.BuildCache // [])[] | {size: .Size, shared: .Shared}] else error("no BuildCache") end' &
collect docker-volumes.txt $QUICK docker volume ls --quiet &
collect docker-volume-sizes.json $VOLUMES bash -c 'docker_api "$@"' api '/system/df?type=volume' \
  'if has("Volumes") then [(.Volumes // [])[] | {key: .Name, value: .UsageData.Size}] | from_entries else error("no Volumes") end' &
wait

for file in "$OUT"/{git-*,ci,disk-*,docker-*}.error; do
  [ -e "$file" ] && echo "not checked: $(basename "$file" .error): $(cat "$file")"
done
exit 0
