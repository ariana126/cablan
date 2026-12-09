# Scoped acceptance CI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dispatchable CI run that runs nine gates in full and the acceptance suite over only the
areas a change affects, selected by a committed path→area map that the agent may widen but never
narrow, and a definition of done that accepts it.

**Architecture:** A dependency-free Node script at the root reads a list of changed files on stdin,
applies `scripts/acceptance-scope/areas.json` (first matching rule wins) and prints the floor.
Root Make targets feed it `git diff` output and run its tests. `ci.yml` becomes callable with
acceptance inputs; a new dispatch-only `ci-scoped.yml` checks the selection against the floor and
calls it. `push`/`pull_request` CI is untouched, so the staging promotion stays full.

**Tech Stack:** Node 24 (`node:24-bookworm-slim`, the image the projects already use), `node:test`,
GNU Make, GitHub Actions (`workflow_call`), Cucumber `-p selected`.

**Spec:** `docs/superpowers/specs/2026-12-09-scoped-acceptance-ci-design.md`

## Global Constraints

- Ownership: root files (`Makefile`, `scripts/`, `.github/`, root `CLAUDE.md`, `.claude/`,
  `CLAUDE.local.md`) are the orchestrator's; `acceptance-tests/**` goes to `qa-engineer`. No task
  edits `backend/` or `frontend/`.
- The Makefile is the single source of truth: workflows call root targets, never inline logic.
- `acceptance-tests/`, `backend/`, `frontend/` never name each other; only root files may.
- The script needs no project's `node_modules`: Node built-ins only.
- Unmatched changed file → `all`. Migration with no changed `backend/prisma/schema/*.prisma` → `all`.
- `ci.yml`'s `push` and `pull_request` runs must behave exactly as today: full suite, all ten jobs.
- No `ci-scoped.yml` run may gate a staging deploy or cancel a `ci.yml` run. Its `name:` must not be
  `CI` (`deploy-staging.yml` listens for `workflows: ['CI']`).
- Workflow inputs never reach a `run:` line through `${{ }}`; pass them as `env:`.
- On this machine `CABLAN_HEAVY_CHECKS_IN_CI` is set: heavy checks run only in CI.
- All task commits go on `wip/scoped-ci` (branched from an up-to-date `main`); Task 6 squashes the
  verified tree onto `main` per `CLAUDE.local.md`, with the real commit messages confirmed first.

## Review Focus

1. **A renamed or deleted file** must count under both its old and new path (`git diff --no-renames`),
   or moving a file out of a shared folder would shrink the floor. → Task 2 test.
2. **Untracked new files** (not yet `git add`ed) must count, or a new feature folder is invisible
   before the wip commit. → Task 2 test.
3. **An empty `areas` input** must not silently become a full run *or* a run that counts when the
   floor isn't empty. → Task 4 floor-check case.
4. **A selection naming an unknown area** (typo `fiance`) must fail, not run zero scenarios and pass.
   → Task 1 test.
5. **A scoped and a full dispatch on the same wip branch** must both finish. → Task 5 live check.

---

### Task 1: The selector and the area map

**Files:**
- Create: `scripts/acceptance-scope/select.mjs` (pure logic)
- Create: `scripts/acceptance-scope/areas.json` (the map)
- Create: `scripts/acceptance-scope/select.test.mjs`

**Interfaces:**
- Produces:
  - `loadMap(path: string): AreaMap` where `AreaMap = { areas: string[], rules: { paths: string[], areas: 'all' | string[] }[] }`.
  - `selectFloor(files: string[], map: AreaMap): { floor: 'all' | string[], reasons: Record<string, string[]> }` — `floor` sorted; `reasons` maps each area (or `'all'`) to the files that put it there.
  - `checkSelection(floor: 'all' | string[], selected: 'all' | string[], map: AreaMap): { ok: boolean, missing: string[], unknown: string[] }`.

Map rules, in order (first match wins per file; spec §1 is the source):
1. `[]` (no areas): `**/*.md`, `docs/**`, `.claude/**`, `**/*.spec.ts`, `backend/prisma/migrations/**`, `backend/docs/openapi.*`, `frontend/api/openapi.json`.
2. `frontend/src/app/app.routes.ts` → `["authentication", "home"]`.
3. `backend/prisma/schema/<module>.prisma` → that module's areas (row 6 below), `_config.prisma` → `all`.
4. Shared → `all`: every path the spec's "Shared code" bullet lists.
5. Acceptance areas: `acceptance-tests/{specs,screenplay,step-definitions}/<area>/**` → `<area>` plus the areas that import it; `acceptance-tests/screenplay/ui/<page>.ts` → its importers' areas, generic pages → `all`. **Derive importers with** `grep -rl "screenplay/<area>\|ui/<page>" acceptance-tests/screenplay acceptance-tests/step-definitions` and record each row.
6. Backend modules: the spec's table. Frontend features: one row per `frontend/src/app/features/<feature>/**`, areas taken from which step definitions drive that page (grep the page object names).

- [ ] **Step 1: Write the failing tests** in `select.test.mjs` with `node:test`:
  - `finance only`: `selectFloor(['backend/src/modules/finance/domain/x.ts'])` → floor `['finance']`.
  - `shared wins`: adding `backend/src/framework/a.ts` → floor `'all'`.
  - `unmatched is all`: `['some/new/top-level.txt']` → `'all'`.
  - `docs only`: `['docs/a.md', '.claude/x.json']` → `[]`.
  - `migration with schema`: `['backend/prisma/migrations/2026/migration.sql', 'backend/prisma/schema/boms.prisma']` → floor equals the boms row's areas.
  - `migration alone`: `['backend/prisma/migrations/2026/migration.sql']` → `'all'`.
  - `routes`: `['frontend/src/app/app.routes.ts']` → `['authentication', 'home']`.
  - `reasons`: each floor area lists the file that caused it.
  - `check covers`: `checkSelection(['finance'], ['finance','home'])` → `ok: true`.
  - `check missing`: `checkSelection(['finance','home'], ['finance'])` → `ok: false, missing: ['home']`.
  - `check all`: floor `'all'`, selected `['finance']` → `ok: false`; selected `'all'` → `ok: true`.
  - `check unknown`: selected `['fiance']` → `ok: false, unknown: ['fiance']`.
  - `map areas exist`: every area in `areas.json` (`map.areas` and every rule) is a directory under `acceptance-tests/specs/`, and every directory there is in `map.areas`.
  - `every feature folder mapped`: each `frontend/src/app/features/*` and `backend/src/modules/*` directory matches some rule that is not the fall-through (keeps the map current; unmatched would only cost time, but this makes it visible).
- [ ] **Step 2: Run** `docker run --rm -v "$PWD":/repo -w /repo node:24-bookworm-slim node --test scripts/acceptance-scope/` — expected: FAIL (`select.mjs` missing).
- [ ] **Step 3: Implement** `select.mjs` (use `path.matchesGlob`; add `--no-warnings` to the command if Node marks it experimental) **and** write `areas.json` from the rules above.
- [ ] **Step 4: Run** the Step 2 command — expected: all PASS.
- [ ] **Step 5: Commit** `feat(ci): acceptance area map and floor selector`.

### Task 2: The CLI and the root Make targets

**Files:**
- Create: `scripts/acceptance-scope/acceptance-scope.mjs` (CLI)
- Modify: `scripts/acceptance-scope/select.test.mjs` (CLI tests)
- Modify: `Makefile` (two targets, `.PHONY`, `run-unit-tests`)

**Interfaces:**
- Consumes: Task 1's three functions.
- Produces:
  - CLI: reads newline-separated paths on stdin. No args → prints `floor: all` / `floor: finance home` / `floor: (none)`, then one line per area `  <area>: <file>, <file>`. `--check "<areas|all>"` → exit 0 if `checkSelection` is ok, else exit 1 and print `missing: …` / `unknown: …`. `--json` → `{"floor": …, "reasons": …}`.
  - `make acceptance-scope [BASE=origin/main] [CHECK="finance home"]`: lists changed files as
    `git diff --name-only --no-renames $$(git merge-base $(BASE) HEAD)` plus
    `git ls-files --others --exclude-standard`, pipes them (deduplicated) into the CLI running in
    `node:24-bookworm-slim` (`docker run --rm -i -v "$$PWD":/repo -w /repo`), passing `--check` when `CHECK` is set. Not heavy; no `REFUSE_HEAVY`.
  - `make test-acceptance-scope`: Task 1's test command. `run-unit-tests` calls it after the two projects, so CI's unit-test job and `run-guardrails` cover it with no new job.

- [ ] **Step 1: Write failing CLI tests** (spawn the CLI with `child_process.spawnSync`, input on stdin):
  - stdin `backend/src/modules/finance/a.ts\n` → stdout first line `floor: finance`, exit 0.
  - `--check finance` on a `finance`+`home` floor → exit 1, stdout contains `missing: home`.
  - `--check all` on any floor → exit 0.
  - empty stdin → `floor: (none)`.
  - `--json` → parses, `floor` is an array.
- [ ] **Step 2: Run** `make test-acceptance-scope` — expected: FAIL (target or CLI missing).
- [ ] **Step 3: Implement** the CLI and both targets.
- [ ] **Step 4: Verify**:
  - `make test-acceptance-scope` → PASS.
  - Rename test (Review Focus 1): in a scratch branch, `git mv` a file from `backend/src/framework/` to `backend/src/modules/finance/`, run `make acceptance-scope` → `floor: all`. Discard the branch.
  - Untracked test (Review Focus 2): create untracked `frontend/src/app/features/finance/tmp.ts`, run `make acceptance-scope` → floor contains `finance`. Delete it.
  - `make acceptance-scope CHECK=fiance` → exit non-zero, `unknown: fiance`.
  - `make help` lists both targets.
- [ ] **Step 5: Commit** `feat(ci): make acceptance-scope and its tests`.

### Task 3: Running a subset of the suite (qa-engineer + root)

**Files:**
- Modify (qa-engineer): `acceptance-tests/Makefile` (`run`), `acceptance-tests/CLAUDE.md` (Commands)
- Modify (orchestrator): `Makefile` (`run-acceptance-tests` forwards `ACCEPTANCE_PATHS`)

**Interfaces:**
- Produces: `make run-acceptance-tests ACCEPTANCE_PATHS="specs/finance specs/home/x.feature:12"`;
  `ACCEPTANCE_PATHS` may also come from the environment. Unset or empty → exactly today's
  `npm test`. Set → `npm test -- -p selected <paths>` (keeps `--tags 'not @wip'`).

- [ ] **Step 1: Dispatch `qa-engineer`**: "Read your CLAUDE.md. Make `make run` accept an optional
  `ACCEPTANCE_PATHS` (space-separated paths relative to `acceptance-tests/`: area folders, feature
  files, `file:line`). Empty → unchanged `npm test`. Set → `npm test -- -p selected $(ACCEPTANCE_PATHS)`.
  Keep the `CABLAN_HEAVY_CHECKS_IN_CI` refusal first. Document it under Commands. Verify with
  `npx cucumber-js -p selected --dry-run specs/finance --tags 'not @wip'` in the container that only
  finance scenarios resolve, and that `make -n run` and `make -n run ACCEPTANCE_PATHS=specs/finance`
  print the two expected commands. Run `make lint` and `make format` in acceptance-tests."
- [ ] **Step 2: Forward the variable** in the root `run-acceptance-tests`: `@$(MAKE) -C acceptance-tests run ACCEPTANCE_PATHS="$(ACCEPTANCE_PATHS)"`.
- [ ] **Step 3: Verify** `CABLAN_HEAVY_CHECKS_IN_CI= make -n run-acceptance-tests ACCEPTANCE_PATHS=specs/finance | tail -1` ends in `run ACCEPTANCE_PATHS="specs/finance"`, and without the variable ends in `run ACCEPTANCE_PATHS=""`.
- [ ] **Step 4: Commit** `feat(acceptance-tests): run a subset of the suite with ACCEPTANCE_PATHS`.

### Task 4: `ci.yml` callable, `ci-scoped.yml` dispatchable

**Files:**
- Modify: `.github/workflows/ci.yml`
- Create: `.github/workflows/ci-scoped.yml`

**Interfaces:**
- Consumes: `make acceptance-scope CHECK=…` (Task 2), `ACCEPTANCE_PATHS` (Task 3).
- Produces:
  - `ci.yml` gains `on.workflow_call.inputs`: `acceptance-paths` (string, default `''`),
    `skip-acceptance` (boolean, default `false`), `acceptance-only` (boolean, default `false`).
    The nine non-acceptance jobs get `if: ${{ !inputs.acceptance-only }}`; the acceptance job gets
    `if: ${{ !inputs.skip-acceptance }}` and `env: ACCEPTANCE_PATHS: ${{ inputs.acceptance-paths }}`.
    Top-level concurrency becomes `group: ci-${{ github.workflow }}-${{ github.ref }}` (under a call,
    `github.workflow` is the caller's name, so a called run groups apart from a full one).
  - `ci-scoped.yml`: `name: CI (scoped)`; `on: workflow_dispatch` with inputs `areas`, `paths`,
    `acceptance-only` (boolean), `reasons`; `run-name` stating scope, e.g.
    `CI (scoped) — areas: ${{ inputs.areas || '(none)' }}${{ inputs.paths && format(' — paths: {0}', inputs.paths) || '' }}${{ inputs.acceptance-only && ' — acceptance only' || '' }}`;
    `concurrency: { group: ci-scoped-${{ github.ref }}, cancel-in-progress: true }` (a literal
    prefix, never `github.workflow`, so it can't collide with the called group).
    Job `scope` (checkout `fetch-depth: 0`, `git fetch origin main`):
    1. fail on `refs/heads/staging` and `refs/heads/production`;
    2. validate `paths` tokens against `^specs/[A-Za-z0-9_./:-]+$`;
    3. unless `paths` is set: `make acceptance-scope CHECK="$AREAS"` (empty `AREAS` is checked as an
       empty selection, so a non-empty floor fails it);
    4. output `acceptance-paths` (`''` for `all`, else `specs/<area>` per area plus `paths`) and
       `skip-acceptance` (true when both are empty and the check passed);
    5. write the floor, the added areas and `reasons` to `$GITHUB_STEP_SUMMARY`, and state whether
       the run **counts as done** (no `paths`, not `acceptance-only`).
    Job `ci`: `needs: scope`, `uses: ./.github/workflows/ci.yml`, `with:` the three inputs from
    `scope`'s outputs and `acceptance-only`.

- [ ] **Step 1: Edit `ci.yml`** as above; keep its `push`/`pull_request`/`workflow_dispatch` triggers and `paths-ignore` byte-for-byte.
- [ ] **Step 2: Write `ci-scoped.yml`** as above; every input reaches shell through `env:`.
- [ ] **Step 3: Verify** `docker run --rm -v "$PWD":/repo -w /repo rhysd/actionlint:latest` → no findings (the repo's `.github/actionlint.yaml` declares the runner labels).
- [ ] **Step 4: Verify locally that empty `AREAS` with a non-empty floor fails** (Review Focus 3): on a branch touching `backend/src/modules/finance/`, `make acceptance-scope CHECK=""` → non-zero, `missing: finance`.
- [ ] **Step 5: Commit** `ci: scoped CI run over selected acceptance areas`.

### Task 5: Prove it on GitHub

No files. Run from a `wip/scoped-ci` branch holding Tasks 1–4 plus a throwaway one-line change
under `backend/src/modules/finance/` (comment only).

- [ ] **Step 1: Push** the branch; dispatch `gh workflow run ci-scoped.yml --ref wip/scoped-ci -f areas=finance -f reasons="verification"`.
- [ ] **Step 2: Verify the run**: ten jobs ran; the acceptance job's log shows only finance scenarios (scenario count well under the full ~1,100); the summary says it counts as done; the living-documentation artifact uploaded.
- [ ] **Step 3: Verify the floor check**: dispatch with `-f areas=` (empty) → the `scope` job fails with `missing: finance`, the `ci` job does not run.
- [ ] **Step 4: Verify no cancellation** (Review Focus 5): dispatch `gh workflow run ci.yml --ref wip/scoped-ci`, then immediately a scoped run; neither is cancelled (`gh run list --branch wip/scoped-ci --json name,conclusion`).
- [ ] **Step 5: Verify the staging gate can't see scoped runs**: `gh api "repos/{owner}/{repo}/actions/workflows/ci.yml/runs?branch=wip/scoped-ci" --jq '[.workflow_runs[].id]'` lists only the plain `ci.yml` dispatch, not the scoped runs; and `gh workflow run ci-scoped.yml --ref staging -f areas=finance` fails in `scope` (refused). Do **not** cancel or touch any real staging run.
- [ ] **Step 6: Verify the full path is unchanged**: the plain `ci.yml` dispatch from Step 4 ran all ten jobs with the full suite.
- [ ] **Step 7:** drop the throwaway finance change (`git revert` or reset on the wip branch); keep the branch for Task 6's CI run.

### Task 6: Definition of done and docs

**Files:**
- Modify: `CLAUDE.md` (Definition of done; Commands: the two new targets and `ACCEPTANCE_PATHS`; Continuous integration: `ci-scoped.yml`, the new concurrency group `ci-${{ github.workflow }}-${{ github.ref }}`, why scoped runs can't gate staging)
- Modify: `CLAUDE.local.md` (Guardrails run on GitHub: a scoped dispatch as an alternative to the full one, with the `make acceptance-scope` → dispatch commands)
- Modify: `.claude/commands/develop-feature.md` (step 6: run `make acceptance-scope`, add areas with reasons, never remove; choose full when the floor is `all` or in doubt; report floor/additions/run link in the final report and the `feat` commit body)

- [ ] **Step 1: Write** the three edits with the spec §5 wording: done = full run green, **or** scoped run green with the nine other jobs in full, no `paths`, not `acceptance-only`, `areas` ⊇ floor; an empty floor with nothing added counts with acceptance skipped; staging promotion stays full.
- [ ] **Step 2: Verify** `grep -n "ci-scoped\|acceptance-scope" CLAUDE.md CLAUDE.local.md .claude/commands/develop-feature.md` hits each file; the old `ci-${{ github.ref }}` concurrency text no longer appears in `CLAUDE.md`.
- [ ] **Step 3: Final check**: on `wip/scoped-ci`, dispatch the full `ci.yml` run (the guardrails for this change, since it touches `ci.yml` and the root `Makefile`) → ten green. Then squash onto `main` per `CLAUDE.local.md`.
- [ ] **Step 4: Commit** `docs: scoped acceptance runs in the definition of done`, and delete the wip branch.
