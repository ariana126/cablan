# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A monorepo of independent projects, each with its own Makefile, Docker Compose stack, and CLAUDE.md:

- **`backend/`** — NestJS + Prisma + Postgres API (DDD + CQRS). Two Compose projects, both `app` + `db`:
  `cablan-backend` (development, ports 3000/5432) and `cablan-backend-test` (`NODE_ENV=test`, ports 3001/5433).
  `make up` starts both; the test stack is what the acceptance suite and the backend's integration
  suite drive.
- **`frontend/`** — Angular app (Vitest + jsdom, ESLint, Prettier). Two Compose projects, both a
  single `app` service: `cablan-frontend` (development, port 4200, proxying `/api` to the dev backend
  on 3000) and `cablan-frontend-test` (port 4201, proxying to the backend **test** stack on 3001).
  `make up` starts both. Its Vitest unit tests are wired into the root `run-unit-tests`.
- **`acceptance-tests/`** — black-box BDD suite (Cucumber + Serenity/JS) driving the backend over
  HTTP and the frontend through a browser. Compose project `cablan-acceptance-tests` (`app`).
  `make up` starts it too, but without `--wait` — unlike the other two, there is no server to
  become healthy.

**Read the subproject's own CLAUDE.md before working inside it.** This file covers only what is cross-cutting.
The backend also has per-module files under `backend/src/framework/` and `backend/src/modules/*/`.

Cross-cutting documents live in `docs/`: `adrs/` (architecture decisions — "ADR 0007" means
`docs/adrs/0007-*.md`), `superpowers/specs/` and `superpowers/plans/` (each feature's design and
plan), and `retros/` (how each feature's development run went). `/develop-feature`
(`.claude/commands/develop-feature.md`) is the outside-in feature workflow across the three agents.

## Orchestration and delegation

**The main session is an orchestrator, not an implementer.** For every task, it dispatches the
specialist sub-agent for each project it touches and does not edit that project's files itself:

- `backend/` → `backend-engineer`
- `frontend/` → `frontend-engineer`
- `acceptance-tests/` → `qa-engineer`

A task touching several projects goes to several agents; dispatch them in parallel when their work
is independent. A sub-agent's prompt states the task, the relevant context and the acceptance
criteria, and tells it to read its project's `CLAUDE.md` — never restate that file's instructions
in the prompt, so the two cannot drift apart. The orchestrator itself only touches cross-cutting
files at the repo root (this file, the root `Makefile`, `.github/`, `.claude/`).

### Definition of done

- **Run `make run-guardrails` locally before marking any task done.** It is the local mirror of
  CI's ten checks, so a green run is the evidence that CI will pass; a task is not done on the
  strength of a single project's tests alone. If a check fails, fix it (`make fix-violations`
  covers the automatable ones) and re-run — never report a task complete over a red guardrail, and
  if one genuinely cannot be run, say so rather than implying it passed. A sub-agent's "done" is
  not exempt: the orchestrator confirms the guardrails before accepting it.
- **Only the acceptance suite may run partially** (design
  `docs/superpowers/specs/2026-12-09-scoped-acceptance-ci-design.md`). A task is also done on a
  green **scoped CI run** (`ci-scoped.yml`) on its wip branch, when all of these hold:
  - the nine other gates ran in full: not `acceptance-only`, and no `paths`;
  - its `areas` cover the floor `make acceptance-scope` printed for that tree (the run checks this
    itself and fails otherwise). When the floor is empty and nothing was added, the skipped
    acceptance job counts: there is nothing for it to test;
  - the agent **added** any area it judges affected beyond the floor — indirect effects the map
    can't see, like a renamed product shown in BOM reports — with a one-line reason each, and
    **never removed** one;
  - the final report and the `feat` commit body list the floor, the added areas with their
    reasons, and the run's link.

  Choose the full run instead when the floor is `all`, when the change is broad, or when in doubt;
  a full run always counts. The scoped run is an option, not a requirement. The promotion to
  `staging` always runs the full suite, and is the backstop for an area a selection missed.
  `make acceptance-scope` reads the path→area map in `scripts/acceptance-scope/areas.json`: shared
  code, and any path the map doesn't know, mean the full suite.
- **Prefer stable, already-made packages over writing the code ourselves.** Before hand-rolling
  something a maintained library already solves (date handling, validation, auth, parsing, UI
  components, HTTP plumbing), reach for the established package — within a project that means the
  backend's npm dependencies, Angular Material and the like in the frontend. Write our own only when
  no well-maintained option fits, and say why. Check a candidate's maintenance and fit first, and
  add it through the project's own package manager so its lockfile stays authoritative.

## Records in use can't be edited or deleted

A product-wide rule (issue #94, design `docs/superpowers/specs/2026-11-02-dependency-based-edit-delete-policy-design.md`):
a record another record **directly references** can be neither edited (any change) nor deleted
while that reference exists. Deleting never cascades, and history is never
deleted to free a record. User accounts are outside the rule. **Every new feature must honour it.**

**System Admin exceptions** (issue #110, design
`docs/superpowers/specs/2026-11-04-system-admin-dependency-exceptions-design.md`) are the only ways
past it, and only the System Admin has them: correcting a name (and a material's code) of a record
in use, confirmed with `applyToRelatedRecords` and carried into every snapshot of it; deleting PM
executions, an inactive PM plan row with its executions, and retired equipment with everything
under it; reactivating retired equipment; and (issue #126, design
`docs/superpowers/specs/2026-11-19-system-admin-standard-bom-correction-design.md`) correcting a
standard BOM in use — its weights, description and active flag, never its MI or its set of
lines — saved without confirmation, its daily BOMs' review, weights and history staying; and (issue
#136, design `docs/superpowers/specs/2026-11-28-system-admin-product-composition-correction-design.md`)
adding components or materials to, or replacing one of, an **MI** (manufacturing information,
«روش تولید») in use, confirmed with `applyToRelatedRecords`, an added material
taking a standard weight per standard BOM of that MI and appearing unmeasured (weight `null`) in its
existing daily BOMs, replacements keeping every weight, review and history; reordering an MI's
components (issue #122), carried into its standard and daily BOMs; and correcting an MI's standard
length, carried into its daily BOMs; and (issue #147, design
`docs/superpowers/specs/2026-12-08-system-admin-full-mi-correction-design.md`) changing an MI's code
or product, carried into its daily BOMs and order lines, and removing a component or material,
removed from its standard BOMs while existing daily BOMs keep the line and its measured weight — every
one confirmed with `applyToRelatedRecords` after the confirmation names the affected records
(`GET /manufacturing-instructions/:id/dependents`). Since the MI design
(`docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`, ADR 0011) the recipe
lives on the MI, not the product: products have no composition, a standard BOM belongs to an MI,
orders list MIs, and a daily BOM is pinned to the standard BOM that was current when it was
registered (or late-pinned to the next one) — a standard BOM is in use only once a daily BOM is
pinned to it. (A standard BOM has no brand since issue #142: the brand is part of the product's
name, design `docs/superpowers/specs/2026-11-29-brand-in-product-name-design.md`.) And (product
classification, issue #149, design
`docs/superpowers/specs/2026-12-15-product-classification-design.md`) changing the classification of
products in use — renaming a family or a value, what shows in names and in which order, the order of
attributes in the tree, adding an attribute — which the Factory Manager may do only while no product
it alters has an MI; every such change lists the products it alters and is applied once `confirmed`,
carried into every snapshot. And, confirmed with `applyToRelatedRecords`, correcting the code of a
folder or product in use, and a product's naming between automatic (its family's name and the values
shown) and manual (typed whole). **Nobody** — the System Admin included — makes, renames, moves or
deletes a folder (folders follow from the products), changes a registered product's family or values
(it is deleted and registered again), removes a value a product uses, or an attribute from a family
with products. Every tree code is the system's, the smallest free `01`–`99` under its parent (issue
#148), and an edit may only set another free one. Anything else — Technical Manager included — still
gets the 409. **A new feature gets no exception by default**: ask the product owner which System
Admin exceptions, if any, apply, and until one is approved the System Admin follows the rule too.
A new feature holding a snapshot of a correctable record (a name or code copied at write time)
registers a `CorrectionPropagator` for it, beside its `DependentsProbe`.

**Temporary products** (issue #152, design
`docs/superpowers/specs/2026-12-16-temporary-product-registration-design.md`) follow the rule like any
product, with no exception of their own. While the System Admin has the switch on, product writers may
register one by its full name alone: no family, marked ` *`, coded `TMP-<n>` (the one code outside
`01`–`99`, never given twice).

When a record references another, that feature does three things:

- **backend:** register a `DependentsProbe` for the referenced type in the referencing module.
  Each edit/delete handler of a protected type calls `RecordDependencies.assertNoDependents()`,
  which refuses with 409 `record-has-dependents` (`recordType`, `dependents: [{ kind, count, names }]`).
  See `backend/src/framework/CLAUDE.md`.
- **frontend:** show that refusal through `recordHasDependentsMessage()` inside the open dialog.
  See `frontend/CLAUDE.md`.
- **Gherkin:** add a "can't edit or delete while used" rule to the referenced record's feature.

## Language and direction

**Cablan is a Persian-language product, right-to-left.** User-facing text — Gherkin (already
`# language: fa`), frontend UI copy, error messages a visitor reads — is Persian, and the frontend's
design is RTL: `dir="rtl"`/`lang="fa"` on the document, layouts and icons mirrored, not just text
flipped. `acceptance-tests/CLAUDE.md`'s living-documentation branding (Vazirmatn font, `rtlcss`,
`lang="fa" dir="rtl"`) was the first worked example of this; the app now matches it —
`frontend/src/index.html` carries `lang="fa" dir="rtl"`, and its Material theme sets Vazirmatn as
the type family, so the two describe one product. Angular Material mirrors every component off that
one `dir` attribute, and `make lint-styles` bans the physical CSS properties (`margin-left`,
`text-align`, …) that would break the mirroring. See `frontend/CLAUDE.md` and the
`cablan-design-system` skill for what this means for the app's own markup and design work.

## Commands

The root Makefile orchestrates the subprojects by delegating to their Makefiles. It holds no logic of its own — behaviour lives in each subproject — except the two promotion targets (see [Branches and environments](#branches-and-environments)) and the up-front refusal of its composite heavy targets under the heavy-checks guard (see [Heavy checks off a machine](#heavy-checks-off-a-machine)).

```bash
make setup                  # create every project's .env files from their .example counterparts
make up                     # cold start every project (backend first, waits until healthy)
make build                  # rebuild every image
make restart                # down, then up
make migrate                # apply Prisma migrations to the dev stack (manual step, not part of `make up`)
make run-unit-tests         # backend Jest + frontend Vitest unit tests, plus the acceptance-scope selector's and board-advance's (no running stack needed)
make run-integration-tests  # backend Jest integration tests against the backend test stack's Postgres
make run-acceptance-tests   # start the test environment, then run the acceptance suite
                            #   ACCEPTANCE_PATHS="specs/finance specs/x.feature:12" runs only those
                            #   ACCEPTANCE_SHARD=2/6 runs only that shard of them (CI runs 6)
make acceptance-scope       # print the acceptance areas the current changes must run (BASE=origin/main)
                            #   CHECK="finance home" exits non-zero unless the selection covers them
make render-living-documentation  # render the living documentation from the last acceptance run
make open-living-documentation    # render it and open it in the browser
make run-guardrails         # run every check CI enforces, cheapest first
make fix-violations         # apply every fix those checks would demand
make ps                     # container status across all projects, in one table
make down                   # stop everything
make reset                  # stop everything and wipe the dev database volume (the test database is in memory)
make help                   # list all targets
make promote-staging        # fast-forward staging to main → CI → staging deploy
make promote-production     # fast-forward production to staging → Hamravesh deploy
make board-advance SHA=<sha> FROM="Staging Freeze" TO=Staging   # what the deploys run: move a deploy's cards (DRY_RUN=1 previews)
```

Two things about `make help`: it is the default goal, so a bare `make` prints it; and it is a
`grep` for targets carrying a `## ` comment, so **a target without one is invisible** and the
`<project>/<target>` passthroughs never appear.

`make ps` is the one target that does not delegate — it is a single
`docker ps --filter name=cablan-`. A new Compose project whose `name:` is not prefixed `cablan-`
silently vanishes from it. The staging stack on the team server (`cablan-staging`) shows up there
too.

Code-quality checks, fanned out over every project. The bare targets are read-only; the `fix-` ones write:

```bash
make lint                # ESLint check across every project (read-only, no changes)
make fix-lint            # ESLint + auto-fix across every project
make lint-styles         # check the frontend uses only design-system tokens, never literal values
make fix-lint-styles     # stylelint + auto-fix across the frontend
make format              # Prettier check across every project (read-only, no changes)
make fix-format          # Prettier auto-format across every project
make lint-architecture   # check the backend's DDD + CQRS layer boundaries
make lint-swagger        # check the backend's committed OpenAPI spec matches the code
make generate-swagger    # regenerate the backend's OpenAPI spec
make lint-api-contract   # check the frontend's copy of that spec matches the backend's
make sync-api-contract   # copy the backend's OpenAPI spec into the frontend
make lint-accessibility  # check the frontend passes axe's WCAG A/AA rules on every route, light and dark
make fix-violations      # all five writing targets, in one go
```

`make fix-violations` runs `fix-lint`, then `fix-lint-styles`, then `fix-format`, then
`generate-swagger`, then `sync-api-contract`. Order matters:
in the backend and acceptance-tests ESLint runs Prettier as a rule and covers a superset of its
files, so `fix-lint` converges on its own there and `fix-format` is a cheap re-check. The frontend
is the exception — its ESLint config has no Prettier integration, and `ng lint` only sees
`src/**/*.ts` and `src/**/*.html` (`angular.json`'s `lintFilePatterns`), so `fix-format` is what
actually formats it. `fix-lint-styles` sits before it for the same reason — stylelint rewrites
declarations and Prettier must be the last thing to touch a stylesheet — though it fixes far less
than the other two, since the token rules are deliberately not auto-fixable. The spec is regenerated
last, from already-fixed source.

Every one of these runs in a throwaway container and needs nothing up, not even the database — the swagger pair boots the app but never queries it. They stop at the first project that fails. `lint-architecture` and `lint-swagger` are backend-only — no other project has layer boundaries to enforce or an OpenAPI spec to keep in sync. `lint-styles` is frontend-only for the same kind of reason: no other project has a stylesheet.

`lint-accessibility` is the exception on both counts: frontend-only, since no other project renders a
page, and the one code-quality check that needs its subject **running**. It starts the frontend itself and drives
a headless Chromium at it, because axe grades rendered output — in jsdom, colour contrast is not
merely unchecked but uncheckable. It visits every route **twice, once per colour scheme**: the
Material theme emits every colour as a CSS `light-dark()` pair, so a colour that passes in light can
fail in dark, and only a real browser told which scheme to prefer can tell. It leaves the dev server
up. See `frontend/CLAUDE.md`.

**UI work in `frontend/` must follow `cablan-design-system`** — the skill at
`frontend/.claude/skills/cablan-design-system/SKILL.md` — for token names and component rules. The
frontend is Angular Material 21 (Material Design 3): colour, typography, shape and elevation come
from `--mat-sys-*` tokens, spacing from `--cablan-space-*`, and standard UI patterns from `mat-*`
components rather than hand-built ones. `make lint-styles` is what makes that enforceable rather
than advisory — it fails on any hand-authored colour, spacing, radius or type value.

### Heavy checks off a machine

A machine whose disk can't carry the test stacks and the browser images sets
**`CABLAN_HEAVY_CHECKS_IN_CI`** to a non-empty value (design:
`docs/superpowers/specs/2026-11-26-light-local-checks-design.md`). Unset, which is how CI and any
other machine run, nothing changes.

When it is set:
- **The heavy targets refuse** (the recipe exits 1, so make exits 2) and say to dispatch CI instead. They are
  `run-guardrails`, `run-integration-tests`, `lint-accessibility`, `run-acceptance-tests`, every
  `test-build`/`test-up`, and acceptance-tests `run` and the living-documentation targets.
- **`up` starts the dev stacks only.** acceptance-tests `up` skips its container with a notice, so
  the root `make up` still succeeds, and its `build` builds only the light `check` image.
- **The light checks run as usual:** `lint`, `format`, `lint-styles`, `lint-architecture`,
  `lint-swagger`, the unit tests, acceptance-tests `typecheck`, and `fix-violations`.

Each subproject refuses its own targets, so a direct `make -C <project>` call is caught too. The root
refuses its composite targets up front as well (`run-guardrails`, `run-integration-tests`,
`run-acceptance-tests`), so the refusal names a target that exists at the root and nothing starts
before it. To
override deliberately, run `CABLAN_HEAVY_CHECKS_IN_CI= make <target>`.

**Images are named per project, not per Compose project:** `cablan-backend-dev`,
`cablan-frontend-dev`, `cablan-acceptance-tests-deps` and `cablan-acceptance-tests-suite`. The dev
and test stacks, and any worktree stack, all reuse one image. One consequence: a worktree that
changes dependencies rebuilds the shared tag, and the next build from `main` restores it. Backend
and frontend `up` pass `--renew-anon-volumes`, so `node_modules` always comes from the current image,
not from a volume left over from before a dependency change.

**Worktree stacks.** A worktree that needs a stack of its own names it `<default name>-i<issue>`, for
example `COMPOSE_PROJECT_NAME=cablan-backend-i132` with its own ports. It tears the stack down with
`docker compose -p <name> down -v` once it is finished, because nothing else removes a named
volume. The board automation's worktree teardown looks for the same names.

### Env files

There are **five** example files, not one per project: `backend/.env.example` and
`.env.test.example`, `frontend/.env.example` and `.env.test.example`, and
`acceptance-tests/.env.example`. Each project's `setup` creates all of its own, because the root
only ever calls `<project>/setup` and must not need to know a second stack exists.

You rarely run `setup` yourself: it is a **prerequisite** of `up`, `lint`, `format`,
`run-unit-tests`, `lint-swagger` and the rest. That is the whole reason CI needs no setup action
and no secrets — the target creates its own `.env` before it runs.

The gotcha: every setup recipe is `[ -f .env ] || cp .env.example .env`, a **no-op once `.env`
exists**. Adding a key to an example file therefore never reaches a developer's live `.env`.
`.claude/hooks/sync-env-examples.sh` exists for exactly this — it runs after a Write or Edit,
re-runs `setup`, and warns about keys present in an example but missing from the live file.

`PLAYWRIGHT_DOWNLOAD_HOST` (in `frontend/.env.example` and `acceptance-tests/.env.example`) is a
build-time mirror for Playwright's browser download. It is the most likely first-run failure where
that CDN is geo-blocked, and the two Chromium-carrying images are the ones that need it.

### Generated files are guarded

`.claude/hooks/guard-generated-files.sh` **denies** Write and Edit on generated paths and names the
command that regenerates them: `backend/docs/openapi.{json,yaml}`, `frontend/api/openapi.json`,
`frontend/src/app/api/*`, `backend/prisma/migrations/**`, `frontend/a11y/report`,
`frontend/a11y/.output`, `acceptance-tests/target/*`, every `node_modules/` and every
`package-lock.json`. Reach for the generating target instead — `make generate-swagger`,
`make sync-api-contract`, `make migrate`. It covers Write and Edit only, deliberately: a Bash
regex would block the sanctioned path, since `make generate-swagger` legitimately rewrites
`docs/openapi.*` through a bind mount.

Reach a single project's Makefile with `<project>/<target>`: `make backend/sh`, `make backend/logs`, `make acceptance-tests/run`.

Use the slash form, not `make backend up` — Make would read `up` as a second root goal and start every stack a second time. For the same reason, targets taking an argument (`make npm <script>`) have no passthrough; run them from the subproject, or use the dedicated root target where one exists (`make migrate`).

One trap in that passthrough: each subproject's Makefile ends in a `%:` / `@:` catch-all, which is
what makes `make npm <script>` work — but it also means **a typo'd target inside a subproject
succeeds silently**. `make backend/lnt` exits 0 and does nothing. Root-level typos error normally.

`make run-acceptance-tests` brings up the backend test stack, then the **frontend test stack**
(`frontend test-up`, not `up`), then the suite — the same order as `PROJECTS`. All three steps are
load-bearing: the suite drives a real browser at the frontend on **4201**, so dropping the middle
step now fails the run rather than merely covering less. `test-up` rather than `up` is what points
that browser at the same backend the suite truncates between scenarios, instead of at the
developer's dev stack. Before any of that it builds the three images **in parallel**
(`make -j3 --output-sync=target backend/test-build frontend/test-build acceptance-tests/build`,
each build's log printed as one block when it finishes), so the ordered start-ups find them built.
Still no layer cache: CI's images build from scratch every run.

The suite is **blended**: the browser where the browser is the point, HTTP everywhere else, chosen
by each step's grammatical voice rather than by `@ui`/`@api` tags. Every Cablan feature file
(audit-logging, authentication, bom-analyzing, bom-registration, bom-reporting, finance, home, maintenance-management, planning, quality-control) is automated.
Gherkin written ahead of automation *runs* as Pending (`strict: false` in `cucumber.cjs`) — that,
not `@wip`, is how this repo writes specification ahead of implementation; `@wip` means the business
hasn't settled the scenario and excludes it. `acceptance-tests/CLAUDE.md` owns the door split per
feature, the pending mechanism and the Lean Page Object guidance.

**The markup contract.** The suite locates elements by role and accessible name, which is why the
frontend carries no `data-test` attributes: a `<label for>` on every input, a real
`<button type="submit">`, no `div` click targets. `make lint-accessibility` enforces the accessible
names, so for those locators the a11y gate doubles as the locator contract. It does **not** cover
the structural selectors the page objects fall back on where no accessible name exists — e.g. the
dashboard's `.analysis__*` classes and Material's `td.mat-column-*` (flagged as such in
`acceptance-tests/screenplay/ui/`). Nor does it grade error states: the audit visits each route in
its initial state only (`frontend/a11y/accessibility.spec.ts`). A class rename or an error-state
markup change can therefore break the acceptance suite with no other check failing first.

`make up` does **not** migrate. The acceptance suite applies migrations itself (`POST /api/testing/migrations` in its `BeforeAll` hook), so `make run-acceptance-tests` is unaffected; run `make migrate` when driving the app by hand.

`make migrate` reaches the dev stack only — it is `docker compose exec` against `cablan-backend`. The test
stack never needs it, because the suite migrates it through that endpoint. And that endpoint exists
only there: `TestingModule` mounts at `NODE_ENV === 'test'`, which is exactly why the second stack
exists rather than the suite reusing the dev one. See `backend/CLAUDE.md`.

## Continuous integration

`.github/workflows/ci.yml` runs on pull requests, on pushes to **`staging`** (a promotion — see
[Branches and environments](#branches-and-environments)), and on `workflow_dispatch`. **Nothing runs
on a push to `main`.**
Ten checks run in parallel, each a job of its own except the acceptance suite, which runs as four
shards (below):
`make format`, `make lint`, `make lint-styles`, `make lint-architecture`, `make lint-swagger`,
`make lint-api-contract`, `make lint-accessibility`, `make run-unit-tests`,
`make run-integration-tests`, `make run-acceptance-tests`. Each job is a checkout plus a single root target
— no npm, no Node setup, no secrets, because every target already builds its own container and
creates its `.env` from the committed `.env.example` (see [Env files](#env-files)).
`lint-api-contract` is the one exception that needs no container at all: it is a `cmp` between two
files in the checkout. The artifact-uploading jobs (accessibility and the acceptance
shards) are the only ones with extra steps.

**The accessibility job is temporarily disabled** (since 2026-12-22, `if: false` in `ci.yml`): CI skips
it, so a green run currently proves the other nine checks and says nothing about accessibility.
`make lint-accessibility` still works and is still part of `make run-guardrails`.
To bring it back:
1. In `ci.yml`, set the `accessibility` job's condition back to `if: ${{ !inputs.acceptance-only }}` and
   delete the "Temporarily disabled" comment above it.
2. Check that every route added while it was off is registered in `frontend/a11y/accessibility.spec.ts`.
3. Dispatch `ci.yml` on a branch with that change, and fix the violations that built up meanwhile (the
   `accessibility-report` artifact shows each one).
4. Delete this note, and land it all on `main` once that run is green.

**The acceptance check is sharded** (design `docs/superpowers/specs/2026-12-21-sharded-acceptance-ci-design.md`):
it runs as six parallel matrix jobs, **Run acceptance tests (shard n/6)**, each on its own runner and
stacks with `ACCEPTANCE_SHARD=n/6` — Cucumber's `--shard`, which deals the selected scenarios out
round-robin, so the shards balance themselves and a scoped run's `ACCEPTANCE_PATHS` is split the same
way. They can't share a stack, because the suite truncates the database between scenarios.
`fail-fast` is off, so one failing shard never hides another's failures. One job follows every shard,
pass or fail: **Run acceptance tests** is the verdict, green only when every shard succeeded (a
cancelled or skipped shard fails it). Each shard uploads its raw results (`acceptance-results-<n>`, kept
7 days); CI never renders them. Before sharding, the suite ran one scenario after another for ~69 of a 48–75 min run; with six shards, a full run
takes ~16 min while accessibility is off; that job alone takes 24–27 min, so it sets the run's length again once it is back.

**CI does not run on every change.** Both the `pull_request` and `push` triggers carry the same
`paths-ignore`:

```yaml
paths-ignore:
  - '**/*.md'
  - '.claude/**'
  - '**/.claude/**'
```

That is a wider net than "docs": it covers every `CLAUDE.md` and both READMEs, but also
`.claude/settings.json`, the two **executable hooks** in `.claude/hooks/`, and
`frontend/.claude/skills/**`. Change a hook script and nothing verifies it. `workflow_dispatch`
carries no filter and is the escape hatch.

Worth knowing if branch protection is ever configured: with `pull_request` + `paths-ignore`, GitHub
reports the skipped jobs as *not run* rather than as skipped-successes, so a docs-only PR would sit
unmergeable behind any of the ten marked as required.

A `concurrency` group of `ci-${{ github.workflow }}-${{ github.ref }}` with `cancel-in-progress`
means a new push to a PR — or a new promotion to `staging` — cancels the run it supersedes. A green
CI run on `staging` is what triggers the staging deploy.

**Scoped runs.** `ci.yml` is also callable (`workflow_call`) with three inputs —
`acceptance-paths`, `skip-acceptance`, `acceptance-only` — and `.github/workflows/ci-scoped.yml`
(name **CI (scoped)**, dispatch only) is its one caller. `ci-scoped.yml` takes `areas`, `paths`,
`acceptance-only` and `reasons`; its `scope` job refuses `staging` and `production`, runs
`make acceptance-scope CHECK=<areas>` against `origin/main` and fails when the selection doesn't
cover the floor, then calls `ci.yml` with `ACCEPTANCE_PATHS` set to `specs/<area>` per area. Every
other trigger passes no inputs, so push, pull_request and a plain dispatch always run everything.
Three things keep a scoped run from ever counting as a full one:
- **It can't gate a staging deploy.** `deploy-staging.yml` listens for the workflow named `CI` and
  looks up `ci.yml`'s own runs; a scoped run is recorded under `CI (scoped)` even though it calls
  `ci.yml`'s jobs.
- **It can't cancel a full run, or be cancelled by one.** Under `workflow_call`,
  `github.workflow` is the caller's name, so the called jobs group as `ci-CI (scoped)-<ref>` while a
  full run groups as `ci-CI-<ref>`. The caller's own group is the literal `ci-scoped-<ref>`; it must
  never use `github.workflow`, or the call would share it and cancel its caller.
- **Its summary says whether it counts as done**: a run with `paths` or `acceptance-only` is a fix
  loop and never does.

**A new gate means a new root target, a job that calls it, and a line in `run-guardrails`.**
Never inline a command into the workflow: the Makefile stays the single source of truth, so what
CI enforces is exactly what runs locally. Each job cold-builds its image, since a fresh runner
has no Docker layer cache.

`make run-guardrails` is the local mirror of these ten checks — the one command that answers "will
CI pass?". It runs them sequentially rather than in parallel, cheapest first, so it stops at the
first failure. That order is **not** the order they are listed in above, which is CI's; it is:

```
lint-api-contract → format → lint-styles → lint → lint-architecture → lint-swagger
                  → run-unit-tests → run-integration-tests → lint-accessibility
                  → run-acceptance-tests
```

`lint-api-contract` goes first because it is a bare `cmp` with no container, and the three that
need something running go last. It is a convenience, not a gate: CI keeps its ten parallel jobs, which
finish sooner and name the broken check without reading a log. Because it ends in
`run-acceptance-tests`, it leaves the backend test stack, the frontend and the acceptance-tests
container running.

`run-integration-tests` is the second check that needs the backend **test** stack running, after
`run-acceptance-tests`, and the cheapest of the three that need anything running. It brings that
stack up (`test-up`), applies its migrations with `prisma migrate deploy`, and runs the backend's
Jest integration suite inside the stack's app container, against its Postgres. That suite is
the auditability fitness function: it proves an aggregate's change and its audit entry commit or
roll back together (ADR 0007). Each case cleans up its own rows, and nothing truncates, so it can
run before the acceptance suite against the same database.

`make fix-violations` is its writing counterpart — one command that applies every automated fix
the checks would otherwise demand, so nothing avoidable reaches CI. No job calls it and none
should: CI only ever runs the read-only checks.

The accessibility job uploads `frontend/a11y/report` as the `accessibility-report` artifact, pass or
fail: axe's own report shows the offending element, where the job log only names it.

**The living documentation has its own workflow**, `living-documentation.yml` (design
`docs/superpowers/specs/2026-12-23-living-documentation-workflow-design.md`), so neither CI nor a deploy
waits for it or fails because of it. It is dispatch-only, renders the shards' raw results without running
the suite, and takes exactly one input:

```bash
gh workflow run living-documentation.yml -f run-id=<run-id>  # render any CI or CI (scoped) run, passed or failed
gh workflow run living-documentation.yml -f sha=<full sha>   # render and publish a commit deployed to staging
```

`deploy-staging.yml` dispatches the second after every deploy. Both upload the site as the
`living-documentation` artifact of **the rendering run**, not of the CI run. Past 7 days the raw results
are gone, and only a new CI run can bring them back.

**To diagnose a failed run, read the raw results**: `gh run download <run-id> -p 'acceptance-results-*'`.
They hold one JSON file per scenario, with its steps and HTTP exchanges, and a screenshot of each failing
UI step: the job log can name the element, only the picture shows the page.

The shards' image carries Chromium, so it is the slowest to cold-build after the accessibility one.
Nothing else about the workflow changed when the suite started driving the UI — `run-acceptance-tests`
already brought the frontend test stack up, which is exactly what that step was reserved for.

The documentation of the commit on staging is published, behind the login, at `https://<server>:18090`
(see [Staging](#staging-deploy-stagingyml-and-the-staging-stack)).

## Branches and environments

The repo follows a GitLab-Flow-style environment-branch model (ADR 0010, design
`docs/superpowers/specs/2026-11-07-gitlab-flow-staging-design.md`):

```
feature/wip ──PR/merge──▶ main ──ff──▶ staging ──────────────────▶ production
                          (nothing)    CI → build images → staging   gate → Hamravesh
                                       stack + living documentation   (same images)
```

- **`main`** is where feature work lands. **No workflow runs on a push to `main`** — landing there
  ships nothing. Work is checked before it lands by PR CI or a `wip/*` dispatch (`CLAUDE.local.md`).
- **`staging`** is `main` promoted: `make promote-staging`. CI's ten checks run there; when they
  pass, `deploy-staging.yml` builds the production images, pushes them, and runs them on the team
  server.
- **`production`** is `staging` promoted: `make promote-production`. `deploy.yml` ships the images
  staging already ran to Hamravesh — it never builds.

**Promotion is always a fast-forward.** `promote-staging` is `git fetch origin` then
`git push origin origin/main:refs/heads/staging`; `promote-production` the same from `origin/staging`
to `production`. They push the *remote* tips, so a stale local branch can't be promoted, and a
plain (non-force) push refuses anything that isn't a fast-forward — every commit on `production` is
one `staging` had, every commit on `staging` one `main` had. They are the only root targets with
logic of their own rather than a delegation. Never force-push either branch.

Two consequences worth knowing:

- **A docs-only promotion deploys nothing.** CI's `paths-ignore` applies on `staging` too, so a
  promotion whose net diff is only `*.md`/`.claude/**` triggers no CI, hence no staging deploy, hence
  no `deploy/staging` status — and the production gate refuses that commit. Shipping it to
  production would change nothing anyway; if it's ever needed, dispatch CI on `staging`
  (`gh workflow run ci.yml --ref staging`) to produce the run the chain needs.
- **Re-creating `staging` (or `production`) triggers nothing.** A push that creates a branch at
  the same commit as `main` has no changed files for `paths-ignore` to test, so CI doesn't
  run — seen on the first `make promote-staging`. Dispatch it on `staging`
  (`gh workflow run ci.yml --ref staging`); a green
  dispatched CI run stages the commit like a pushed one. Later promotions, being real diffs, run
  on their own.
- **`deploy-staging.yml` is read from `main`**, and so is the `living-documentation.yml` it dispatches. A `workflow_run` trigger always uses the workflow
  file on the default branch, so a change to it takes effect once it is on `main`, not when it
  reaches `staging`.

### Staging: `deploy-staging.yml` and the staging stack

`deploy-staging.yml` triggers on `workflow_run` of CI completing on `staging`, plus
`workflow_dispatch` on `staging` as the manual re-run. One rule governs both, in its first job,
**`ci-passed`**: a commit reaches staging only with a successful CI run on `staging`. A
CI-triggered run must have **succeeded** and come from a **push** or a **manual dispatch** — never
a pull request (the branch filter alone would also match a PR whose head branch is named
`staging`). A hand-dispatched run is refused unless CI already passed for the branch tip
(`gh api …/ci.yml/runs?head_sha=…&branch=staging&status=success`); a dispatch on any other ref does
nothing. Its concurrency group `deploy-staging` does not cancel-in-progress, and the deploy job has
`timeout-minutes: 20` so a stuck deploy can't hold the group for hours. Then:

- `build-backend` / `build-frontend` (GitHub-hosted) build the production images via the **same
  Make targets a developer runs locally** (`make backend/build-prod` / `make frontend/build-prod` —
  the workflow never re-implements the build), then `docker push` them to **Hamravesh's own
  container registry** as `<HAMRAVESH_REGISTRY>/<DARKUBE_*_APP_NAME>:<short-sha>`. This has to be
  Hamravesh's registry, not GHCR or any other external one — Darkube resolves an app's deployed
  image by tag from the registry that app was created against. **This is the only place images
  are built**: production later ships these exact tags.
- Each build job has **`timeout-minutes: 15`** — GitHub-hosted pushes to Hamravesh's registry have
  hung for 20+ minutes (2026-12-07, 2026-12-09). There is no fallback: when a build job fails or
  times out, `deploy` is skipped and nothing is staged; re-run it (`gh run rerun <run-id> --failed`).
- `deploy` (GitHub-hosted too) connects to the team server over SSH as `cablan-deploy`, sending the
  full commit SHA as the command and the registry password on stdin, then sets a
  **`deploy/staging` success commit status** on the deployed SHA — the record the production gate
  reads. It never posts that status unless the stack came up healthy.
- `update-board` then moves the deploy's cards on the
  [Cablan Tasks board](https://github.com/users/ariana126/projects/7) from **Staging Freeze** to
  **Staging** (`make board-advance`, design
  `docs/superpowers/specs/2026-12-19-deploys-update-board-design.md`): every card in Staging Freeze
  whose issue a commit in the deployed SHA's history names (`#n`), unless a commit on `main` that the
  deploy lacks names it too (newer work on the issue, a later phase say, isn't live yet). A card in
  Staging Freeze that stays says why, as a warning; a card in any other column is never touched. The cablan-director
  moves cards *into* the Freeze columns when it promotes; the deploys move them out once they are
  live. The job is `continue-on-error`, so a board failure (an expired `PROJECT_BOARD_TOKEN`, say)
  never fails a deploy, and with no token it only warns. A failed deploy leaves its cards in Staging
  Freeze; a re-run that succeeds moves them.

- `request-living-documentation` then dispatches `living-documentation.yml` with the deployed SHA. That
  separate run renders the commit's CI results and sends the site to the team server with `rsync`, some
  minutes after the deploy. A failure there is that run's own: the deploy stays green and the previous
  documentation stays up; dispatch it again with the same `sha`. Its SSH user, `cablan-docs`, isn't in the
  `docker` group, and its key is forced to `rrsync -wo` into `/var/www/cablan-living-documentation`, so
  it can write there and do nothing else (design
  `docs/superpowers/specs/2026-12-22-living-documentation-after-staging-deploy-design.md`).

**No workflow uses a self-hosted runner**, and none should: the repo's workflows must not be able to
run arbitrary code on the team server. The SSH key is `restrict`ed and forced to run
`/usr/local/bin/cablan-staging-deploy`, whose source is `deploy/staging/remote-deploy.sh`. It accepts
one full SHA, refuses a commit that isn't on `origin/staging`, checks it out in its own clone
(`/home/cablan-deploy/cablan`), logs in to the registry for that deploy only, and runs
`make staging/deploy IMAGE_TAG=<short-sha>`. The installed copy is owned by root, so **editing the
script in the repo changes nothing until it is installed by hand**:

```bash
bash deploy/staging/remote-deploy.test.sh
sudo install -m 755 -o root -g root deploy/staging/remote-deploy.sh /usr/local/bin/cablan-staging-deploy
```

The job needs four repository-level values: `STAGING_SSH_KEY` (Secret), `STAGING_HOST`,
`STAGING_USER` and `STAGING_KNOWN_HOSTS` (Variables; the last is the server's pinned SSH host key).
`living-documentation.yml` shares the host and its key, and has a Secret of its own,
`STAGING_DOCS_SSH_KEY`.
Design: `docs/superpowers/specs/2026-12-15-staging-over-ssh-design.md`.

The images are environment-agnostic (the backend reads its database and secrets at runtime, the
frontend's nginx reads `API_PROXY_TARGET` at start), which is what lets one tag serve both
environments.

**The stack** lives in `deploy/staging/` (root-level, cross-cutting, owned by the orchestrator):
`compose.yml` is Compose project **`cablan-staging`** — `db` (`postgres:17.9-alpine`, named volume
**`cablan-staging-db`, persistent across deploys** like production's database), `backend` and
`frontend` from the registry tags, all `restart: unless-stopped` and all with their `json-file` logs
capped at 3 × 10 MB, because Docker otherwise keeps a container's log forever. Only the frontend is published,
on **`127.0.0.1:18092`**; nginx on the host is the only way in. Each deploy's new backend image
migrates the persistent database on boot, so a migration that would break production breaks
staging first — and there is no automated reset; fix forward.

Its Makefile, reached as `make staging/<target>` (a passthrough beside `backend/%` etc.; staging
is **not** in `PROJECTS`, so `make up`/`run-guardrails` never touch it):

```bash
make staging/deploy IMAGE_TAG=<sha7>   # pull, up -d --wait, then remove this stack's other tags + prune
make staging/ps                        # container status
make staging/logs                      # tail logs
make staging/down                      # stop — never -v: the volume is staging's data
```

`deploy` pulls only `backend` and `frontend`, deliberately: Docker Hub has answered the team server
with 403 before (first seen 2026-11-19), so a deploy must not depend on it. `db` runs on the
`postgres:17.9-alpine` copy pulled onto the server by hand, which `up` uses without asking a
registry. **Never prune that image** (`docker system prune -a`, say) — with it gone, staging can't
start until it is restored (`docker pull` while Docker Hub answers, or `docker load`). Every stack —
dev, test, CI and staging — pins **production's Postgres version** (Hamravesh's managed 17.9, design
`docs/superpowers/specs/2026-12-07-postgres-17-design.md`): bumping production means bumping
`backend/docker-compose.yml` and `deploy/staging/compose.yml` together, pulling the new tag onto the
server by hand, and moving staging's data across with a dump and restore, since a new major version
won't open the old one's data directory.
`deploy` runs `up --wait --wait-timeout 300` before any cleanup, so a stack that doesn't become
healthy within five minutes (a backend crash-looping on a failed migration, say) fails the job with
the old images still on disk. The cleanup takes the image names from `compose config --images`; it
never sources the env file as shell, so a secret is never executed. It has no `%:` catch-all, unlike the subproject Makefiles, so a
typo'd target fails instead of silently succeeding.

The stack's configuration is read from **`/home/cablan-deploy/cablan-staging.env`** on the server
(mode 600, owner `cablan-deploy`; override with `STAGING_ENV_FILE=`) — never committed.
`deploy/staging/.env.example` lists its keys: `REGISTRY`, `REGISTRY_USER`, `BACKEND_APP_NAME`, `FRONTEND_APP_NAME`
(the same values as the repo variables), `STAGING_PORT`, `POSTGRES_PASSWORD`, `JWT_SECRET`,
`DEFAULT_ADMIN_USERNAME`, `DEFAULT_ADMIN_PASSWORD`, and finance's `FINANCE_ENABLED`, `FINANCE_START_DATE`,
`SALES_DATA_SOURCE`, `NOSA_*` (see [Finance and Nosa](#finance-and-nosa)) — those default to off, so an env
file without them still deploys. Being 600, a person on the server runs the
`staging/*` targets with `sudo -u cablan-deploy` (or passes a readable `STAGING_ENV_FILE`).

**Server side, provisioned by hand, not by this repo.** Since 2026-12-15 the team server is
`cablan-europe`, the machine that also carries the dev stack:

- the `cablan-deploy` user, in the `docker` group (so root-equivalent) and with no password, its
  clone, its `authorized_keys`, and the installed deploy script;
- the env file above;
- the `cablan-docs` user, its write-only key and its directory (steps in
  `~/server-setup/auth-gateway/README.txt`);
- the login gateway (nginx + Authelia, `~/server-setup/auth-gateway/setup.sh`), whose `SERVICES` has
  `cablan-staging:18092:18091`: it serves 18091 over TLS behind the Authelia login, proxies to
  `127.0.0.1:18092`, and opens 18091 in ufw. Its `cablan-docs` entry serves the living documentation's
  directory on 18090 the same way, straight from nginx.

Staging is therefore at `https://<server>:18091`: Authelia first (password + TOTP), then the app's
own login.

### Production: `deploy.yml`

`deploy.yml` ships to Hamravesh's Darkube PaaS on a push to **`production`**, plus
`workflow_dispatch` on `production` as the manual re-run (a Hamravesh-side hiccup, say). Its
concurrency group `deploy-production` does **not** cancel-in-progress — a deploy that's underway
finishes rather than being cut off by the next promotion. It never builds. Its jobs:

- **`verify-staging`** — the gate. It fails unless the ref is `production` and the commit carries
  a **`deploy/staging` success status** — set by `deploy-staging.yml` only after CI passed on
  staging, both images were pushed with this SHA's tag, and the stack came up healthy. It checks a
  commit status rather than "a successful deploy-staging run for this SHA" because a
  `workflow_run`-triggered run is recorded against the default branch, so its own `head_sha` need
  not be the staged commit. A red `verify-staging` with "was never deployed to staging" means:
  promote it through staging first.
- `deploy-backend` / `deploy-frontend` run inside `hamravesh.hamdocker.ir/public/darkube-cli`
  (pinned by digest, `# v1.1` alongside as the readable version — see
  [Hamravesh's GitHub Actions doc](https://docs.hamravesh.com/darkube/ci-cd/github-actions/) if that
  tag ever needs bumping, and re-resolve the digest rather than trusting the tag to still point at
  what it did here) and call `darkube deploy --ref production --app-id … --image-tag <short-sha>`,
  which updates one already-existing app's image — it does not create the app.
  `docker-entrypoint.prod.sh` running `prisma migrate deploy` on every backend boot (see
  `backend/CLAUDE.md`) is what makes the rollout self-migrating; the workflow has no separate
  migration step.

Production has **no self-hosted fallback**: both rollouts run only on GitHub's hosted runners.
Hamravesh's API has dropped TLS handshakes from those before (`SSLEOFError …
api.console.hamravesh.ir`, ~10 min of CLI retries); when that fails a rollout, re-run the failed job
(`gh run rerun <run-id> --failed`) or dispatch `deploy.yml` on `production`.

Once both rollouts succeed, `deploy.yml`'s own `update-board` job moves the deploy's cards from
**Production Freeze** to **Production**, by the same rule as staging's and just as unable to fail the
deploy.

This needs ten repository-level configuration values that live outside this repo and are **not**
committed anywhere — GitHub Settings → Secrets and variables → Actions. The registry three are used
by `deploy-staging.yml` (push, and the staging pull), the Darkube ones by `deploy.yml`, the board
token by both:

| Name | Kind | Value |
|---|---|---|
| `HAMRAVESH_REGISTRY` | Variable | Hamravesh's registry address, from the container registry section of the console |
| `HAMRAVESH_REGISTRY_USER` | Variable | Registry username, same place |
| `HAMRAVESH_REGISTRY_PASSWORD` | Secret | Registry password, same place |
| `DARKUBE_BACKEND_APP_NAME` / `DARKUBE_BACKEND_APP_ID` | Variables | The backend's existing Darkube app name and ID |
| `DARKUBE_BACKEND_DEPLOY_TOKEN` | Secret | That app's deploy token, from its profile page in the console |
| `DARKUBE_FRONTEND_APP_NAME` / `DARKUBE_FRONTEND_APP_ID` / `DARKUBE_FRONTEND_DEPLOY_TOKEN` | Variables / Variable / Secret | The same three, for the frontend app |
| `PROJECT_BOARD_TOKEN` | Secret | A personal access token of `ariana126` that may read and write project 7 (classic `project` scope, or fine-grained Projects read & write) — GitHub's workflow token can't write to a project owned by a user account |

(Hamravesh's own sample workflows put the deploy token in a repo Variable rather than a Secret;
this repo doesn't follow that, since it's a bare credential.)

Both apps, and their `DATABASE_URL`/`JWT_SECRET`/`DEFAULT_ADMIN_USERNAME`/`DEFAULT_ADMIN_PASSWORD`
(backend) and `API_PROXY_TARGET` (frontend, pointed at the backend app's address) environment
values, are created and configured once in the Hamravesh panel — this workflow only ever updates an
existing app's image, the same way `darkube deploy` only ever updates one. Nothing here provisions
Hamravesh infrastructure; that stays a manual, one-time step outside the repo, same as the team
server's side of staging.

**Rolling production back** has no dedicated mechanism, and a dispatch always deploys the branch
tip, so roll forward: revert on `main` and promote the revert through staging.

## Finance and Nosa

The «مالی» area (ADR 0012, design `docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md`)
is the `finance` backend module and the frontend's `features/finance`, isolated from the QC and
maintenance side both ways (dependency-cruiser). Phase 1 is built one area at a time; the design's §6
lists them, each with its own Gherkin as its PRD.

- **Toggle.** `FINANCE_ENABLED` on the backend, read at startup (default off). Off: `FinanceModule`
  is not loaded, every `/api/finance/*` answers 404, the menu and routes are hidden (the frontend
  asks `GET /api/features`), and nothing connects to Nosa. Dev, test and staging run it on;
  **production stays off until the business publishes it** — then it is one value in the Hamravesh
  panel plus a restart. Images are environment-agnostic, so it can never be a build-time flag.
- **Nosa** (the office accounting app, SQL Server 2017, database `_AccXP_14055`, read-only login) is
  read **live**; nothing from it is stored in Postgres. Only `finance/infrastructure/nosa/` knows it;
  the domain sees the `SalesDocuments` port. `SALES_DATA_SOURCE=nosa` needs `NOSA_HOST`/`PORT`/
  `USER`/`PASSWORD`/`DATABASE` and either `NOSA_TLS_CA` (its pinned certificate) or an explicit
  `NOSA_TLS_INSECURE=true`. The team server and the production IP are whitelisted on the office
  router; GitHub runners are not.
- **No test connects to Nosa** — not unit, integration, acceptance, nor a Nosa-shaped container. The
  test stack binds an in-memory source the suite seeds through `testing/finance/*`; the Nosa adapter
  is checked **by hand on staging** after every change to it.
- **A dev stack may read the real Nosa** (`SALES_DATA_SOURCE=nosa` in `backend/.env`, only on a
  whitelisted machine such as the team server), which is how an agent checks finance against actual
  data. `backend/.env.example` stays `in-memory`, so a fresh setup never reaches Nosa. Nosa's
  certificate is self-signed `CN=WMSvc-SERVER` (valid to 2029-03-03), pinned with
  `NOSA_TLS_SERVER_NAME=WMSvc-SERVER` since `NOSA_HOST` is an IP; details in
  `backend/src/modules/finance/CLAUDE.md`. There a 503 `sales-data-unavailable` means Nosa is
  unreachable, not a bug, and every call reads the live accounting database — keep them light.
- **`FINANCE_START_DATE`** bounds every read: nothing in Nosa dated before it exists for finance.
- **What finance stores is its own.** Since area 2 (issue #172) a pro-forma's record holds its status,
  settlement terms, delivery schedule and **obligations** (firm / forecast), one aggregate so a status
  move and its obligations commit together. Obligations are never deleted, only taken out of the totals
  with the reason; amounts are resolved against Nosa's final amount *now*, and a mismatch is a read-time
  flag. Terms and delivery saves carry the record's `version` (409 `proforma-changed`); moves keep
  `expectedStatus`. Since area 4 (issue #175) each customer also has an **account** record, keyed by its
  detail code: allocations of Nosa receipts (referenced, never copied) to firm obligations, moves to
  and spends of its credit, set-asides and the opening credit, each undone with a reason, never deleted;
  writes carry the account's `version` (409 `customer-account-changed`) and take a per-customer advisory
  lock, which area 1–3 writes that take obligations out take too (an obligation with an active
  settlement never goes out, 409 `obligation-settled`). Since area 5 (issue #183) a cheque is a receipt
  only in the voucher where it entered the hand, its state is read from its moves in Nosa every time, and a
  bounced one that paid something stays settled and flagged until a person returns it to unpaid or marks
  it awaiting collection (or it is cashed); only that decision is stored. The sales cash plan
  («تراز فروش», issue #184) stores nothing: one query reads each source once and a pure function puts every
  amount in one place, a dated column or the list needing a decision. Since area 3b (issue #185) an invoice
  with no pro-forma has its own **agreement** record, keyed by its reference: terms that must add up exactly to
  its unlinked part and become firm obligations at once, paid on the customer's account like a pro-forma's
  (a settlement names its obligation's document). The same sale is never owed twice: terms and conversions of
  one invoice refuse each other (409 `invoice-has-own-terms`, `invoice-still-converted`), and terms saves,
  conversions and payments of it take a per-invoice lock. Since area 7 (issue #186) a sales return is never a
  receipt: each part of one (one invoice, for one pro-forma or for none) is decided whole on the customer's
  account, settling that invoice's unpaid obligations first and giving the rest as credit; on an approved
  pro-forma the user may also put the goods back into forecast, written to both records in one transaction.
  Undecided and mismatched returns are flagged and hold their invoice's unpaid amount out of the تراز; a decided
  one blocks that part's conversion undo or terms change (409 `invoice-return-decided`). Since area 7b (issue
  #187) a paid pro-forma can be voided: what paid it becomes the customer's credit. Closing one releases the prepayment
  no invoice used: unpaid parts are no longer owed and the paid part becomes credit; reopening undoes the releases and
  leaves the credit. The user confirms both amounts (409 `proforma-ending-changed` when they moved), and an unconverted
  invoice blocks either. A replacement or add-on link lives on the new pro-forma's record, since Nosa's own link field
  is always empty; a replacement also ends the old pro-forma, in one transaction. Area 8 (issue #188) is read-only and
  stores nothing: the follow-ups page («پیگیری‌ها») takes the تراز's decisions as they are, from the same reading, and adds
  the kinds the تراز doesn't need, so the two can't disagree; the account's statement («صورت‌حساب تعهدات») is for the team,
  never for the customer; the cheque list («چک‌های دریافتی») reads receipts only. An item leaves the follow-ups only when
  its cause is gone, so **a new finance flag that needs a person needs a follow-up kind too**. Details in
  `backend/src/modules/finance/CLAUDE.md`.
- Roles: the CEO is the System Admin; `sales_accountant` and `sales_manager` reach finance only, and
  no other role reaches finance.

## The dependency runs one way

`acceptance-tests` drives `backend` over HTTP and `frontend` through a browser, and knows nothing
else about either — no importing code from them, no direct database access, no reading a frontend
source file to learn a selector. Two doors, both of them public: the API a client would call, and
the page a person would look at. A precondition that can't be set up through one of those two
doesn't get set up.

**Backend and frontend code and docs must never reference the acceptance-tests project.** The root
is the only place they are named together. When adding a project to the root Makefile's `PROJECTS`,
keep start-up order: anything that talks to another project comes after it.

The one place the suite leans on a frontend detail is its **locators**, and it prefers the
accessible name over the implementation — a field found by its visible `<label>`, a value by
whatever text names it. `make lint-accessibility` enforces that much, which is why the frontend
carries no `data-test` attributes and needs none. Where the suite has no accessible name to reach
for it falls back to a structural selector, and those are ungated; see the markup contract under
[Commands](#commands).

`frontend` depends on the backend's *contract*, not on the backend project. It generates its HTTP
client with orval from **its own copy** of the spec, `frontend/api/openapi.json`, so nothing under
`frontend/` ever resolves a path into `backend/` and the project still builds if you copy it
elsewhere. At runtime the same holds: the generated client emits relative routes, and
`frontend/proxy.conf.mjs` forwards `/api` to whatever `API_PROXY_TARGET` names — a URL, not a path,
and the only place in that project the backend's address appears. It is `host.docker.internal`
because the two projects share no Docker network; the backend is reachable only through the ports
it publishes on the host. The copy is maintained here and only here — `make sync-api-contract` writes it,
`make lint-api-contract` fails when it drifts. The generated client itself is gitignored and rebuilt
by npm `pre*` hooks on every start, build, test and lint; see `frontend/CLAUDE.md`.

**The backend currently knows nothing about the frontend.** It used to, via `APP_BASE_URL` — the
origin it built a password-reset link against — but that config and the self-service auth flow it
served were deleted along with the rest of the old NMK-era identity module. If a future Cablan
feature needs the backend to address the frontend again (an email containing a link, say), follow
the same rule this used to: a URL in the env files, not a path, so no file under `backend/` ever
resolves into `frontend/` and neither project stops building without the other, and keep its value
paired per-stack (dev backend ↔ `4200`, test backend ↔ `4201`) in `.env.example` and
`.env.test.example`, since nothing checks that pairing automatically.

The two spec checks compose: `lint-swagger` proves `backend/docs/openapi.json` matches the backend
code, so `lint-api-contract` only has to prove the frontend's copy matches that file. Together they
guarantee the generated client matches the running API. That is also why `fix-violations` runs
`sync-api-contract` last — the copy is taken from an already-regenerated spec.
