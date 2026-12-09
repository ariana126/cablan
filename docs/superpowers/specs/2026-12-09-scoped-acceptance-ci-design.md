# Scoped acceptance runs in CI — design

Date: 2026-12-09. Status: proposed.

## Intent

The acceptance suite has grown past 1,100 scenarios and a full CI run now takes 40–60 minutes, most
of it the acceptance job. The system has also grown into areas that barely touch each other: a change
to the finance module cannot break quality control's scenarios. Running the whole suite for every
task spends most of that hour on areas the change could not affect.

This design does two things:

1. **A scoped CI run**: the same ten gates as `ci.yml`, with the acceptance job restricted to the
   areas a change can affect. It also serves as a quick "acceptance only" loop while fixing a
   failure.
2. **A new definition of done**: a task is done when **nine gates pass in full** and **the acceptance
   suite passes over the areas the change affects**. Only acceptance may run partially; every other
   gate always runs in full.

The scoped run is an option, not a requirement: a full wip-branch CI run still counts, and is still
the right call when the change is broad or the selection is in doubt.

## Goals

- A dispatchable CI run whose acceptance job runs only selected areas, files or scenarios, and whose
  other nine jobs run exactly as in `ci.yml`.
- Area selection that is **deterministic at its floor** and may be **widened by the agent's
  judgement**, never narrowed.
- The floor enforced inside CI: a scoped run whose selection does not cover the floor fails, so a
  wrong selection can't be counted as done by mistake.
- The promotion to `staging` always runs the **full** suite, and nothing in the scoped workflow can
  satisfy the staging deploy gate.

## Non-goals

- Coverage-based, per-scenario test impact analysis (recording which source files each scenario
  executes). Too large for today's size; revisit if area-level selection proves too coarse.
- Using a dependency graph (dependency-cruiser) to derive the floor. Start with a hand-kept map; move
  to a graph only if under-selection shows up in practice.
- Making the scoped run cheaper on the other nine jobs, or caching images. Separate work.
- Changing how pull requests are checked: `pull_request` CI stays full.

## Anti-goals

- **A scoped run must never gate a staging deploy, and never cancel a full run.**
- **A path the map doesn't know must never shrink the run.** Unmapped means full.
- The agent's judgement must never remove an area the map requires.

## Constraints

- The root `Makefile` is the single source of truth for what CI runs; a workflow calls root targets,
  never inline commands (root `CLAUDE.md`, Continuous integration).
- `acceptance-tests/`, `backend/` and `frontend/` must not name each other. The map names all three,
  so it and its script live at the root, owned by the orchestrator.
- `deploy-staging.yml`'s `ci-passed` gate accepts a successful `ci.yml` run on `staging` from a push
  **or a manual dispatch**. That is why the scoped run is a separate workflow (below): its runs are
  never `ci.yml` runs, so the gate cannot see them.
- On this machine `CABLAN_HEAVY_CHECKS_IN_CI` is set; selection runs locally, the scoped run runs in CI.
- Cucumber adds CLI paths to the `default` profile's `paths`; only `-p selected` runs exactly the
  paths given (`acceptance-tests/CLAUDE.md`, Commands).

## Approaches considered

**Where the scoped run lives**

- *A. Inputs on `ci.yml`'s `workflow_dispatch`.* One workflow, but a scoped dispatch on `staging`
  would pass the staging gate and share `ci.yml`'s concurrency group, cancelling a full run. It
  needs three separate guards, any of which a later edit could drop.
- *B. A separate workflow (chosen).* `ci.yml` keeps its triggers and runs full on every push and PR;
  the scoped workflow is dispatch-only. Its runs are recorded under its own name, so the staging gate
  structurally cannot accept one. The user picked B.

**How the areas are chosen**

- Code-based: a committed path→area map (chosen as the floor); a dependency graph over the map
  (deferred); per-scenario coverage (rejected for now).
- Model-based: the agent alone chooses (rejected: not reproducible, can under-select).
- *Hybrid (chosen):* the map sets the floor, the agent may add areas with a one-line reason each,
  and never remove any. The user picked the hybrid, and decided that **shared code always means the
  full suite**.

## Design

### 1. The area map

A committed file at the root, `scripts/acceptance-areas.json` (exact format: builder's call). It
lists rules of the form *path glob → areas*, where an area is a folder under
`acceptance-tests/specs/`, or the special value **`all`**.

Rules:

- **Shared code → `all`.** At least: `backend/src/framework/**`, `backend/src/*.ts` (app module,
  bootstrap, swagger), `backend/prisma/schema/_config.prisma`, `frontend/src/app/core/**`,
  `frontend/src/app/ui/**`, `frontend/src/app/*` except `app.routes.ts` (shell, config),
  `frontend/src/styles*`/theme files,
  `acceptance-tests/support/**`, `acceptance-tests/screenplay/common/**`,
  `acceptance-tests/step-definitions/common.steps.ts`, every project's `package.json`/lockfile,
  Dockerfiles, Compose files, Makefiles, `cucumber.cjs`, `.env*.example`, the map and script
  themselves, and `.github/**`.
- **A changed file no rule matches → `all`.**
- **Database, routes and generated contract files follow the change around them** (the user chose
  this over sending them all to `all`, so that feature work can run scoped):
  - `backend/prisma/schema/<module>.prisma` → that module's areas (the backend table below).
  - `backend/prisma/migrations/**`, `backend/docs/openapi.*` and `frontend/api/openapi.json` → no
    areas of their own; they are derived from schema or code changes that the map already covers.
    **Exception:** a diff with a migration but no changed `schema/*.prisma` file → `all`.
  - `frontend/src/app/app.routes.ts` → authentication and home (navigation and access). A new page's
    own area comes from its feature folder. Accepted risk: a route edit that breaks another area's
    page is caught only by the full run at the staging promotion.
- **Files that cannot affect behaviour → no area**: `**/*.md`, `docs/**`, `.claude/**`, and unit-test
  specs (`*.spec.ts`) — unit tests have their own gate. (Builder: confirm nothing else belongs here.)
- **Acceptance-test areas map to themselves and to the areas that import them**:
  `acceptance-tests/{specs,screenplay,step-definitions}/<area>/**` → `<area>`, plus every area whose
  screenplay or step definitions import from it. Areas reuse each other's code: for example,
  `screenplay/maintenance-management` is imported by quality-control, authentication, audit-logging
  and bom-registration, and `screenplay/bom-registration` by planning, bom-analyzing, bom-reporting
  and audit-logging. The builder derives these rows by grepping importers, the same way as for the
  page objects.
- **Page objects** in `acceptance-tests/screenplay/ui/` are shared between areas. Each page-object
  file maps to the areas whose screenplay or step definitions import it (the builder derives this
  once by grepping importers). Generic ones (`app-shell`, `dialog-alert`, `form-field`,
  `jalali-datetime-field`, `correction-confirmation-dialog`, and any other imported by most areas)
  → `all`.
- **Backend modules** — proposed starting map (the builder checks each against the code):

  | Path | Areas |
  |---|---|
  | `backend/src/modules/finance/**` | finance |
  | `backend/src/modules/identity/**` | authentication, home, audit-logging |
  | `backend/src/modules/audit-logging/**` | audit-logging |
  | `backend/src/modules/maintenance/**` | maintenance-management, quality-control, home, audit-logging |
  | `backend/src/modules/products/**` | bom-registration, bom-reporting, bom-analyzing, planning, audit-logging |
  | `backend/src/modules/manufacturing-instructions/**` | bom-registration, bom-reporting, bom-analyzing, planning, audit-logging |
  | `backend/src/modules/boms/**` (holds orders too) | bom-registration, bom-reporting, bom-analyzing, planning, audit-logging |

  Every backend module adds `audit-logging`, because the audit log records every module's events and
  that area is small.

- **Frontend features**: each `frontend/src/app/features/<feature>/**` maps to the areas whose
  scenarios use that page (e.g. `finance` → finance; `qc-*` → quality-control; `pm-*`, `equipment`,
  `maintenance-activities` → maintenance-management; `orders` → planning; `audit-log` →
  audit-logging; `login` → authentication; `users` → authentication; `home` → home). The builder
  completes the table from the step definitions.

The map is deliberately coarse and errs towards more areas. It needs no completeness check to be
safe: a folder nobody mapped falls under "unmatched → `all`", which costs time, not correctness.

### 2. The selection script and its target

A root script (language and location are the builder's call; it must run in a container or on a
stock GitHub runner, with no project's `node_modules`) and a root target:

```
make acceptance-scope [BASE=origin/main]
```

It diffs `$(git merge-base BASE HEAD)` against the working tree (committed **and** uncommitted
changes, so it works before the wip commit) and prints:

- the **floor**: `all`, or a sorted list of areas (possibly empty);
- for each area, the changed files that put it there — the audit trail.

It also has a check mode used by CI (below): given a selection, it exits non-zero when the selection
does not cover the floor.

### 3. Running a subset through Make

`make run-acceptance-tests` gains one optional variable, **`ACCEPTANCE_PATHS`**: a space-separated
list of paths under `acceptance-tests/`, each an area folder (`specs/finance`), a feature file, or a
`file:line`. When set, the suite runs `cucumber-js -p selected <paths>` with the usual
`--tags 'not @wip'`; when unset, it runs exactly as today. The variable passes through the root target
to `acceptance-tests`' `run`. (How the acceptance-tests project receives it — a variable on `run`, an
npm script — is for `qa-engineer`; the root only forwards it.)

### 4. The scoped workflow

A new dispatch-only workflow, `.github/workflows/ci-scoped.yml`, with these inputs:

| Input | Meaning |
|---|---|
| `areas` | space-separated area names, or empty |
| `paths` | space-separated `specs/…` files or `file:line`s, for a fix loop; optional |
| `acceptance-only` | boolean, default false: skip the other nine jobs |
| `reasons` | free text: the agent's reason for each area it added beyond the floor; shown in the run summary |

Behaviour:

- **Refuses on `staging` and `production`** (first job fails). Belt and braces: its runs can't gate
  a deploy anyway, but a scoped run on those branches is always a mistake.
- **The other nine jobs run exactly as in `ci.yml`**, unless `acceptance-only` is set. To avoid
  duplicating them, `ci.yml` gains a `workflow_call` trigger with an `acceptance-paths` input
  (default empty = full) and `ci-scoped.yml` calls it. `ci.yml`'s `push` and `pull_request` triggers
  are unchanged, so they pass no input and always run full. (If `workflow_call` turns out to
  interfere with the staging gate's filter on `ci.yml` runs, or with concurrency, the builder may
  instead duplicate the jobs in `ci-scoped.yml`; the guarantees above decide, not the mechanism.)
- **Concurrency**: its own group (e.g. `ci-scoped-<ref>`), cancel-in-progress. It must never share
  `ci.yml`'s `ci-<ref>` group. A called workflow evaluates `github.*` in the caller's context, so
  if `ci.yml` is reused through `workflow_call`, its top-level group `ci-${{ github.ref }}` would
  resolve to the same value as a full dispatch on that branch and a scoped run would cancel a full
  one. `ci.yml`'s group must therefore change to tell the two apart (for instance by
  `github.workflow`, which is the caller's name under `workflow_call`), and the plan must verify it.
- **Floor check**: a first step runs `make acceptance-scope` in check mode against `origin/main` with
  the given `areas`. Floor `all` and `areas` not `all` → fail. Floor not covered → fail, naming the
  missing areas. `paths` given (a fix loop) skips the check, and such a run never counts as done.
- **Run name and summary** state the scope plainly, e.g. *"Scoped CI — areas: finance, home"* or
  *"Scoped CI — acceptance only — paths: specs/finance/…:42"*, and the summary lists the floor, the
  added areas and their reasons.
- **Empty selection**: if the floor is empty and the agent adds nothing (a change touching only
  non-behavioural files), the acceptance job is skipped and the summary says so. *(Orchestrator's
  call.)*
- The acceptance job still renders and uploads the `living-documentation` artifact.

### 5. The definition of done

Root `CLAUDE.md` ("Definition of done"), `CLAUDE.local.md` ("Guardrails run on GitHub") and
`.claude/commands/develop-feature.md` (step 6) change to say:

A task is done when **either**

- a full `make run-guardrails`, or a full `ci.yml` run on the wip branch, is green; **or**
- a `ci-scoped.yml` run on the wip branch is green **with the nine other jobs run in full** (not
  `acceptance-only`, no `paths`), its `areas` covering the floor `make acceptance-scope` printed for
  that tree. When the floor is empty and the agent added nothing, the skipped acceptance job still
  counts: there is nothing for it to test. *(Orchestrator's call.)*

Plus, for a scoped run:

- The agent runs `make acceptance-scope`, reads the floor, and **adds** any area it judges affected
  (indirect effects the map can't see: a renamed product shown in BOM reports, a changed audit
  label), each with a one-line reason. It never removes one.
- The final report and the `feat` commit body list the floor, the added areas with reasons, and the
  run's link.
- **Choose the full run instead** when the floor is `all`, when the agent is unsure, or when the
  change is broad. The full run is always acceptable.
- The promotion to `staging` runs the full suite regardless; that is the backstop for a missed area.

## What is left to the builder

- The map's file format, and completing the frontend and page-object rows from the code.
- The script's language and location, as long as it runs without a project's `node_modules`.
- Whether `ci-scoped.yml` calls `ci.yml` via `workflow_call` or duplicates its jobs (see §4).
- How `acceptance-tests` receives `ACCEPTANCE_PATHS` (owned by `qa-engineer`).
- Exact wording of the doc changes.
