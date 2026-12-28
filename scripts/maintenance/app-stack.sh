#!/usr/bin/env bash
# The app that a maintenance round explores: this worktree's dev stack under names and ports of its own, with
# in-memory sales data. The maintenance-report skill runs it.
#
#   app-stack.sh up      starts it, empty but for the default admin, and prints its addresses
#   app-stack.sh down    stops an `up` that still runs, and removes the app with its data and images; safe when there
#                        is none
#
# `up` stops by itself after 8 minutes and removes what it started, so that a caller with a limit of 10 never leaves
# one running. What a build adds to Docker's build cache stays: that is shared with every other build here, so it
# isn't pruned.
#
# Only this machine can reach it: it has the example passwords, which are public, and a development server.
#
# It never builds under the usual image names, which are shared with the stacks of features being built.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

BACKEND=cablan-backend-maintenance
FRONTEND=cablan-frontend-maintenance
API_PORT=3190
WEB_PORT=4290
OUT=.tmp/maintenance
UP_SECONDS=${APP_STACK_UP_SECONDS:-480}
CLEANUP_SECONDS=90
# The process group of the last `up`.
UP_GROUP=$OUT/app-stack.group
# What both images take when neither can be reused.
BUILD_NEEDS_GB=8

# Removes all there is of the stack. It tries every step, and fails when one did.
remove() {
  local project failed=0
  for project in "$FRONTEND" "$BACKEND"; do
    # Without a compose file Docker finds the project by its name, so this needs no .env.
    docker compose -p "$project" down -v --remove-orphans || failed=1
    if docker image inspect "$project" >/dev/null 2>&1; then docker image rm "$project" >/dev/null || failed=1; fi
  done
  # The containers write their build output here as root, and then the worktree couldn't be removed.
  docker run --rm -v "$PWD":/repo node:24-bookworm-slim \
    find /repo/backend /repo/frontend -user 0 -exec chown -h "$(id -u):$(id -g)" {} + || failed=1
  return $failed
}

# Stops an `up` that still runs, and waits until it has cleaned up. Its number may be another program's by now, so
# only a group that has this script in it counts.
stop_up() {
  local group second
  group=$(cat "$UP_GROUP" 2>/dev/null) || return 0
  if pgrep -g "$group" -f app-stack.sh >/dev/null; then
    kill -TERM -- "-$group" 2>/dev/null || true
    for ((second = 0; second < CLEANUP_SECONDS; second++)); do
      pgrep -g "$group" >/dev/null || break
      sleep 1
    done
    kill -KILL -- "-$group" 2>/dev/null || true
  fi
  rm -f "$UP_GROUP"
}

down() {
  stop_up
  remove
}

# Starts the stack in a process group of its own, which `timeout` makes and stops.
up() {
  mkdir -p "$OUT"
  stop_up
  echo $$ >"$UP_GROUP"
  exec timeout -k "$CLEANUP_SECONDS" "$UP_SECONDS" scripts/maintenance/app-stack.sh start
}

# Fails when there is too little space to build both images. Asked once: the first build takes some of it.
space_checked=
need_space() {
  local free
  [ -z "$space_checked" ] || return 0
  space_checked=yes
  free=$(($(df -Pk . | awk 'END { print $4 }') / 1000 / 1000))
  if ((free < BUILD_NEEDS_GB)); then
    echo "app-stack: not started, because an image has to be built and only $free GB is free" >&2
    return 1
  fi
}

# image <project> <name> <what npm ci depends on>: an image of the project with this name. The source code is mounted,
# so the usual one will do if it has the same dependencies. That saves gigabytes and up to ten minutes.
image() {
  local project=$1 name=$2
  shift 2
  local hash='find "$@" -type f | LC_ALL=C sort | xargs cat | sha256sum'
  if docker image inspect "cablan-$project-dev" >/dev/null 2>&1 &&
    [ "$(docker run --rm "cablan-$project-dev" sh -c "$hash" sh "$@")" = "$(cd "$project" &&
      sh -c "$hash" sh "$@")" ]; then
    docker tag "cablan-$project-dev" "$name"
    return
  fi
  need_space
  docker build -t "$name" "$project"
}

# What `up` runs under its time limit.
start() {
  make -s -C backend setup
  make -s -C frontend setup
  # The last of two lines would count, so exactly this one line may be there. It is never printed: the file has secrets.
  local source
  source=$(grep -E '^\s*(export\s+)?SALES_DATA_SOURCE\s*[=:]' backend/.env || true)
  if [ "$source" != 'SALES_DATA_SOURCE=in-memory' ]; then
    echo 'app-stack: not started, because the sales data source in backend/.env is not in-memory' >&2
    exit 3
  fi

  mkdir -p "$OUT"
  # `environment` wins over the .env. Without the proxy's target the app would use the owner's own backend. A port
  # published on 127.0.0.1 can't be reached from another container, so the frontend joins the backend's network.
  cat >"$OUT/app-stack-backend.yml" <<EOF
services:
  app:
    image: $BACKEND
    environment:
      SALES_DATA_SOURCE: in-memory
    ports: !override
      - "127.0.0.1:$API_PORT:$API_PORT"
    networks:
      default:
        aliases: [maintenance-api]
  db:
    ports: !reset []
EOF
  cat >"$OUT/app-stack-frontend.yml" <<EOF
services:
  app:
    image: $FRONTEND
    environment:
      API_PROXY_TARGET: http://maintenance-api:$API_PORT
    ports: !override
      - "127.0.0.1:$WEB_PORT:4200"
    healthcheck:
      # The first Angular build is slow while a round's agents work. The time limit of \`up\` still holds.
      start_period: 300s
networks:
  default:
    name: ${BACKEND}_default
    external: true
EOF
  # A second signal may not stop the removal.
  trap 'trap "" INT TERM; echo "app-stack: it did not start, so it is removed again" >&2; remove' EXIT
  trap 'exit 143' INT TERM
  remove
  image backend "$BACKEND" package-lock.json prisma/schema
  image frontend "$FRONTEND" package-lock.json
  local backend=(docker compose -p "$BACKEND" -f backend/docker-compose.yml -f "$OUT/app-stack-backend.yml")
  local frontend=(docker compose -p "$FRONTEND" -f frontend/docker-compose.yml -f "$OUT/app-stack-frontend.yml")
  # Migrated first, because the app creates the default admin only when it starts.
  APP_PORT=$API_PORT "${backend[@]}" run --rm app npm run db:migrate
  APP_PORT=$API_PORT "${backend[@]}" up --no-build -d --wait
  APP_PORT=$WEB_PORT "${frontend[@]}" up --no-build -d --wait
  trap - EXIT INT TERM
  echo "app-stack: app http://localhost:$WEB_PORT, API http://localhost:$API_PORT/api"
}

case ${1:-} in
  up) up ;;
  down) down ;;
  start) start ;;
  *)
    echo 'usage: app-stack.sh up|down' >&2
    exit 2
    ;;
esac
