#!/usr/bin/env bash
# Tests remote-deploy.sh against a throwaway origin, with `docker` and `make` stubbed.
# Run: bash deploy/staging/remote-deploy.test.sh
set -euo pipefail

script="$(cd "$(dirname "$0")" && pwd)/remote-deploy.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" TMPDIR="$tmp/tmp" CALLS="$tmp/calls" MAKE_EXIT=0
mkdir -p "$HOME" "$TMPDIR" "$tmp/bin"
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t

git init -q -b staging "$tmp/origin"
git -C "$tmp/origin" commit -q --allow-empty -m staged
staged=$(git -C "$tmp/origin" rev-parse HEAD)
git clone -q "$tmp/origin" "$HOME/cablan"
git -C "$tmp/origin" switch -q -c other
git -C "$tmp/origin" commit -q --allow-empty -m other
other=$(git -C "$tmp/origin" rev-parse HEAD)
git -C "$HOME/cablan" fetch -q origin other # present in the clone, yet not on staging
printf 'REGISTRY=registry.test/team\nREGISTRY_USER=robot\n' > "$HOME/cablan-staging.env"

cat > "$tmp/bin/docker" <<'S'
#!/bin/sh
echo "docker $* password=$(cat)" >> "$CALLS"
touch "$DOCKER_CONFIG/config.json"
S
cat > "$tmp/bin/make" <<'S'
#!/bin/sh
echo "make $* head=$(git rev-parse HEAD)" >> "$CALLS"
exit "$MAKE_EXIT"
S
chmod +x "$tmp/bin/"*
export PATH="$tmp/bin:$PATH"

failed=0
check() { if eval "$2"; then echo "ok   $1"; else echo "FAIL $1"; failed=1; fi; }
deploy() { : > "$CALLS"; status=0; printf 'pw\n' | SSH_ORIGINAL_COMMAND="$1" bash "$script" >"$tmp/out" 2>&1 || status=$?; }
refused() { [ "$status" = 1 ] && [ ! -s "$CALLS" ]; }

deploy "";                 check "refuses an empty command" refused
deploy "id";               check "refuses another command" refused
deploy "$staged; id";      check "refuses a SHA followed by a command" refused
deploy "$staged"$'\n'"id"; check "refuses a second line" refused
deploy "${staged:0:7}";    check "refuses a short SHA" refused
deploy "$other";           check "refuses a commit not on staging" refused
deploy "$(printf '0%.0s' {1..40})"; check "refuses an unknown commit" refused

deploy "$staged"
check "deploys a commit on staging" '[ "$status" = 0 ]'
check "logs in with the password on stdin" 'grep -qx "docker login registry.test/team -u robot --password-stdin password=pw" "$CALLS"'
check "passes the tag and the env file" 'grep -qx "make staging/deploy IMAGE_TAG=${staged:0:7} STAGING_ENV_FILE=$HOME/cablan-staging.env head=$staged" "$CALLS"'
check "deletes the registry login" '[ -z "$(ls -A "$TMPDIR")" ]'

MAKE_EXIT=2; deploy "$staged"
check "fails when the deploy fails" '[ "$status" != 0 ]'
check "deletes the registry login after a failure" '[ -z "$(ls -A "$TMPDIR")" ]'

exit "$failed"
