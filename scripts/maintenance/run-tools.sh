#!/usr/bin/env bash
# Runs the maintenance report's tools and leaves what each found in .tmp/maintenance/: <tool>.json, or
# <tool>.error with one line saying why not, and always <tool>.log. The script itself fails only when it
# can't write there. tools.mjs reads the files. Design:
# docs/superpowers/specs/2026-12-28-maintenance-report-design.md
#
# The tools read the committed files (HEAD), sent to each container as an archive. Nothing of the
# worktree is mounted but Knip's settings, so no .env is read and no container can write here.
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.." || exit 1

NODE_IMAGE=node:24-bookworm-slim
# 1.190.0. The rules come from Semgrep's registry at each run, so those aren't pinned.
SEMGREP_IMAGE=semgrep/semgrep:1.190.0-nonroot@sha256:450e7629f8bf35e13a25f1a0824c8cfebdebd08e7325823d8ac2cc8be189de45
KNIP=knip@6.59.0
JSCPD=jscpd@5.5.0

AT_ONCE=2
# Seconds for all the tools together, so that one that hangs can't use up the 10 minutes of the caller. SECONDS
# counts from the script's start.
DEADLINE=${MAINTENANCE_TOOLS_DEADLINE:-480}

# Exit codes of the scripts below, for what goes wrong before a tool runs.
OLD_IMAGE=90
NOT_INSTALLED=91
NOT_GENERATED=92
NO_SOURCES=93

# The smallest copied block that counts.
COPY_LINES=10
COPY_TOKENS=75

OUT=.tmp/maintenance
mkdir -p "$OUT" || exit 1
rm -f "$OUT"/{audit,knip}-{backend,frontend,acceptance-tests}.{json,error,log,part} \
  "$OUT"/{semgrep,jscpd}.{json,error,log,part}

# check <name> <paths to archive> <docker run arguments, from the image on>
# The container gets the archive on stdin and prints its JSON on stdout.
check() {
  local name=$1 paths=$2 container="cablan-maintenance-$1-$$" code left=$((DEADLINE - SECONDS))
  shift 2
  if ((left <= 0)); then
    echo "not started: the tools' $DEADLINE seconds were over" >"$OUT/$name.error"
    return
  fi
  # shellcheck disable=SC2086 # $paths is a list
  git archive HEAD -- $paths 2>>"$OUT/$name.log" |
    timeout -k 10 "$left" docker run --rm -i --init --name "$container" --cpus 2 --memory 3g \
      -e OLD_IMAGE=$OLD_IMAGE -e NOT_INSTALLED=$NOT_INSTALLED -e NOT_GENERATED=$NOT_GENERATED -e NO_SOURCES=$NO_SOURCES \
      -v "$PWD/scripts/maintenance:/settings:ro" "$@" >"$OUT/$name.part" 2>>"$OUT/$name.log"
  code=$?
  # Ending the client doesn't always end the container.
  timeout -k 5 20 docker rm -f "$container" >/dev/null 2>&1
  if ((code == 0)); then
    mv "$OUT/$name.part" "$OUT/$name.json"
    return
  fi
  rm -f "$OUT/$name.part"
  case $code in
    124 | 137)
      if ((SECONDS >= DEADLINE)); then
        echo "stopped when the tools' $DEADLINE seconds were over"
      else
        echo "stopped for want of memory"
      fi
      ;;
    "$OLD_IMAGE") echo "the project's development image doesn't match its package-lock.json; rebuild it" ;;
    "$NOT_INSTALLED") echo "the tool couldn't be installed from npm" ;;
    "$NOT_GENERATED") echo "generating the code that the sources import failed" ;;
    "$NO_SOURCES") echo "a source folder in the tool's settings has no files, or the settings can't be read" ;;
    125) echo "Docker couldn't start the tool's container" ;;
    *) echo "the tool stopped with exit code $code" ;;
  esac >"$OUT/$name.error"
}

# Both halves in one file, so that neither is ever read without the other. npm exits with 1 when it finds
# something and when it fails; its JSON says which.
audit() {
  check "audit-$1" "$1/package.json $1/package-lock.json" "$NODE_IMAGE" sh -ec '
    tar x -C /tmp && cd "/tmp/$1"
    printf "{\"all\":"
    npm audit --json --package-lock-only || [ $? = 1 ]
    printf ",\"production\":"
    npm audit --json --package-lock-only --omit=dev || [ $? = 1 ]
    printf "}"
  ' audit "$1"
}

# knip <project> <image> <command that writes the generated code its sources import>
# The image is there for its node_modules; the sources in it are as old as the image. Knip calls a pattern
# that matches no file a clean result, so each one is tried first.
knip() {
  if ! timeout -k 5 20 docker image inspect "$2" >/dev/null 2>"$OUT/knip-$1.log"; then
    echo "the image $2 isn't on this machine, or Docker didn't answer" >"$OUT/knip-$1.error"
    return
  fi
  check "knip-$1" "$1" "$2" sh -ec '
    mkdir /new /knip && tar x -C /new --strip-components=1
    cmp -s /app/package-lock.json /new/package-lock.json || exit "$OLD_IMAGE"
    find /app -mindepth 1 -maxdepth 1 ! -name node_modules -exec rm -rf {} +
    cp -a /new/. /app
    cd /app
    node -e "
      const { globSync, readFileSync } = require(\"node:fs\");
      const text = readFileSync(process.argv[1], \"utf8\").replace(/^\s*\/\/.*/gm, \"\");
      const empty = JSON.parse(text).project.filter((pattern) => !globSync(pattern).length);
      if (empty.length) throw new Error(\"no files: \" + empty.join(\", \"));
    " "/settings/knip-$1.jsonc" >&2 || exit "$NO_SOURCES"
    npm install --prefix /knip --silent --no-audit --no-fund "$3" >&2 || exit "$NOT_INSTALLED"
    sh -ec "$2" >&2 || exit "$NOT_GENERATED"
    /knip/node_modules/.bin/knip --config "/settings/knip-$1.jsonc" --reporter json --no-progress || [ $? = 1 ]
  ' knip "$1" "$3" "$KNIP"
}

# The rule packs are those that cover TypeScript, Node and SQL; there is none for Angular, and NestJS has
# an empty one. Specs are left out: all four findings of the first run were about text the specs
# themselves make up.
# Each result keeps a hash of the lines it matched instead of the values, which may hold a secret.
semgrep() {
  # shellcheck disable=SC2016
  check semgrep "backend/src frontend/src" "$SEMGREP_IMAGE" sh -ec '
    mkdir /tmp/repo && tar x -C /tmp/repo && cd /tmp/repo
    set --
    for pack in default owasp-top-ten r2c-security-audit typescript nodejs secrets sql-injection \
      command-injection xss jwt insecure-transport; do
      set -- "$@" --config "p/$pack"
    done
    semgrep scan --metrics=off --disable-version-check --exclude "*.spec.ts" --json \
      --output /tmp/found.json "$@" . >&2
    python3 -c "
import hashlib, json
found = json.load(open(\"/tmp/found.json\"))
for result in found[\"results\"]:
    lines = open(result[\"path\"], encoding=\"utf-8\").read().split(\"\\n\")
    code = \"\".join(\"\".join(lines[result[\"start\"][\"line\"] - 1 : result[\"end\"][\"line\"]]).split())
    result[\"codeHash\"] = hashlib.sha256(code.encode()).hexdigest()[:16]
    kept = (\"severity\", \"metadata\")
    result[\"extra\"] = {key: result[\"extra\"][key] for key in kept}
print(json.dumps(found))
"
  '
}

# Specs, test fixtures, import statements and the imports of Angular components and NestJS modules are left out.
# In the rest, jscpd's own thresholds of 5 lines and 50 tokens gave 617 blocks in December 2026, and these give
# 167. Of the 450 dropped, about 260 are shorter than 10 lines and 190 have fewer than 75 tokens. Some of those
# are real copies too, only small ones.
jscpd() {
  check jscpd "backend/src frontend/src acceptance-tests/screenplay acceptance-tests/step-definitions acceptance-tests/support scripts" \
    "$NODE_IMAGE" sh -ec '
    mkdir /repo /jscpd && tar x -C /repo
    npm install --prefix /jscpd --silent --no-audit --no-fund "$1" >&2 || exit "$NOT_INSTALLED"
    cd /repo
    /jscpd/node_modules/.bin/jscpd . --reporters json --output /tmp/found \
      --format typescript,javascript,scss,markup --min-lines "$2" --min-tokens "$3" \
      --ignore "**/*.spec.ts,**/*.test.mjs,**/testing/**" \
      --ignore-pattern "import\s[^;]*?from\s+['\''\"][^'\''\"]+['\''\"];,imports:\s*\[[^\]]*\]" >&2
    printf "{\"thresholds\":{\"lines\":%d,\"tokens\":%d},\"report\":" "$2" "$3"
    cat /tmp/found/jscpd-report.json
    printf "}"
  ' jscpd "$JSCPD" "$COPY_LINES" "$COPY_TOKENS"
}

remove_containers() {
  timeout -k 5 20 docker ps -aq --filter "name=^cablan-maintenance-.*-$$\$" |
    xargs -r timeout -k 5 20 docker rm -f >/dev/null 2>&1
}

stop() {
  trap - INT TERM
  # shellcheck disable=SC2046 # a list of process IDs
  kill $(jobs -p) 2>/dev/null
  remove_containers
  exit 130
}
trap stop INT TERM

# Waits for a free place, then starts "$@".
start() {
  while (($(jobs -rp | wc -l) >= AT_ONCE)); do wait -n; done
  "$@" &
}

start semgrep
for project in backend frontend acceptance-tests; do start audit "$project"; done
start knip backend cablan-backend-dev 'npx prisma generate'
start knip frontend cablan-frontend-dev 'npm run generate:api'
start knip acceptance-tests cablan-acceptance-tests-deps true
start jscpd
wait
# A container that was still being created when its tool was stopped.
remove_containers

for file in "$OUT"/*.error; do
  [ -e "$file" ] && echo "not checked: $(basename "$file" .error): $(cat "$file")"
done
exit 0
