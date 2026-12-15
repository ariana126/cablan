#!/usr/bin/env bash
# The only thing the staging SSH key can run. deploy-staging.yml connects as cablan-deploy with a
# commit SHA as the command and the registry password on stdin; sshd's forced command runs this
# instead, whatever was asked for.
#
# Installed by hand, owned by root, so that a commit can't loosen its own check:
#   sudo install -m 755 -o root -g root deploy/staging/remote-deploy.sh /usr/local/bin/cablan-staging-deploy
# See the root CLAUDE.md, "Branches and environments".
set -euo pipefail
export LC_ALL=C

refuse() {
  echo "refused: $1" >&2
  exit 1
}

sha=${SSH_ORIGINAL_COMMAND:-}
[[ $sha =~ ^[0-9a-f]{40}$ ]] || refuse "expected exactly one full commit SHA"

IFS= read -r -t 30 password || refuse "expected the registry password on stdin"

env_file="$HOME/cablan-staging.env"
setting() { sed -n "s/^$1=//p" "$env_file"; }

# One deploy at a time. The workflow's own concurrency group already serialises them; this covers a
# deploy whose SSH connection dropped and is still running.
exec 9> "$HOME/deploy.lock"
flock -w 600 9 || refuse "another deploy is still running"

cd "$HOME/cablan"
git fetch --quiet origin +refs/heads/staging:refs/remotes/origin/staging
git merge-base --is-ancestor "$sha" refs/remotes/origin/staging 2> /dev/null ||
  refuse "$sha is not on staging"
git checkout --quiet --force --detach "$sha"

# The registry login lives only as long as this deploy.
DOCKER_CONFIG=$(mktemp -d)
export DOCKER_CONFIG
trap 'rm -rf "$DOCKER_CONFIG"' EXIT
printf '%s' "$password" |
  docker login "$(setting REGISTRY)" -u "$(setting REGISTRY_USER)" --password-stdin
unset password

# The env file is passed explicitly: a commit's own Makefile may default to another path.
make staging/deploy IMAGE_TAG="${sha:0:7}" STAGING_ENV_FILE="$env_file" < /dev/null
