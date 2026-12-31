# CLAUDE.md

## What this is

A monorepo of independent projects, each with its own Makefile, Docker Compose stacks and `CLAUDE.md`:

| Project | What | Dev stack | Test stack |
| --- | --- | --- | --- |
| `backend/` | NestJS + Prisma + Postgres API (DDD + CQRS) | 3000, database 5432 | 3001, database 5433 |
| `frontend/` | Angular app | 4200, proxying `/api` to 3000 | 4201, proxying to 3001 |
| `acceptance-tests/` | black-box BDD suite (Cucumber + Serenity/JS) | — | drives 3001 and 4201 |

The acceptance and integration suites run only against the test stacks, never a developer's data.

**Read the subproject's own CLAUDE.md before working inside it.** This file covers only what is cross-cutting.
Nested files cover one module, feature or area each ([where](#keeping-these-files-small)): read those of what
you touch too.

Cross-cutting documents live in `docs/`: `adrs/` (architecture decisions — "ADR 0007" means
`docs/adrs/0007-*.md`), `superpowers/specs/` and `superpowers/plans/` (each feature's design and
plan), `superpowers/runs/` (how each feature's build went; its README compares them), `retros/` (the
same for earlier features; no longer written) and `maintenance/` (weekly reports on the whole project). **To
run a maintenance report or dismiss one of its findings, use the `maintenance-report` skill.**

## Orchestration and delegation

**The main session is an orchestrator, not an implementer.** For every task, it dispatches the
specialist sub-agent for each project it touches and does not edit that project's files itself:

- `backend/` → `backend-engineer`
- `frontend/` → `frontend-engineer`
- `acceptance-tests/` → `qa-engineer`

A sub-agent's prompt says to read its project's `CLAUDE.md` files and never restates them, so the two
cannot drift apart. The main session edits only cross-cutting files: this one, the root `Makefile`,
`.github/`, `.claude/`, `deploy/`, `docs/`. While designing a feature it also writes the `@planned` scenarios
and their pending steps (the design checklist below).

### How work is done

**Superpowers runs the process**: `brainstorming` → `writing-plans` → `subagent-driven-development`
→ `finishing-a-development-branch`, with `test-driven-development`, `systematic-debugging` and
`verification-before-completion` along the way. This section holds only what those skills can't know.

- **Execution is always subagent-driven**; don't offer the native method. The implementer of a task is
  a fresh agent of the project it touches (`backend-engineer`, `frontend-engineer`, `qa-engineer`),
  given the skill's implementer prompt.
- **A plan task belongs to one project.** Order them so that each has what it needs: normally QA's
  automation (red), backend, `make sync-api-contract` (the main session runs it), frontend.
- **A plan pins the contract**: the exact name and nullability of every new request and response
  field, and every problem type. Agents can't see each other's work, so a task that departs from it says
  so in its report, and the main session puts those exact words, not a summary, in the later briefs.
- **Work happens in a worktree** under `.claude/worktrees/`; no need to ask.
- **"The full test suite" means the Definition of done below.** Run it after the whole-branch review,
  never before: a review after a green run costs a second run. A single plan task ends on its own
  project's light checks.
- **A reviewer's prompt also says to read the `CLAUDE.md` files of the project under review**; they hold
  its review rules.
- **The text of a `.feature` file is agreed.** No agent changes it. Making agreed scenarios live is
  part of `qa-engineer`'s task: remove `@planned` and `@task-<slug>`, merge a `.planned.feature` file
  into its original, replace the pending steps (`<feature>.planned.steps.ts`) with real ones, and remove
  what the spec's "Scenarios" table lists as replaced or removed. If an approved text must change, say so
  in the final report and the commit body.
- **Every feature built from a plan leaves a run record**, `docs/superpowers/runs/<plan name>.md`
  (design: `docs/superpowers/specs/2026-12-27-run-records-design.md`):
  1. When the final review is clean, **before the skill deletes the plan's workspace**, run
     `make run-record PLAN=<plan file> BRANCH="<branch> …"`. Fill in "Notes from the tasks", replace any
     secret or Nosa data in the file with `[removed]`, and commit it on the work branch.
  2. After the green run, run it again with the same branches, write the lessons (20 lines at most),
     `issues`, `outcome` and `fix_rounds`, run `make run-index`, and **commit both before landing**.

  `BRANCH` names every branch the feature was built on, or the figures come out far too low: each `wip/…`
  one, and the session's first branch if tasks ran there and it built only this feature. The command warns
  about other branches in the same sessions: add this feature's, never another feature's. An abandoned
  feature gets both steps when you give up, and only its record and index land. If
  `runs/README.md` conflicts, run `make run-index` again.
- **Landing.** Task commits stay on the work branch. On `main` the work is squashed into
  `docs(<feature>): design and plan` (unless already there), `feat(…)` or its like, and
  `docs(<feature>): …` for the run record, its index and any changed `CLAUDE.md` files. In the finishing
  skill's menu, "merge" means this. The tree that lands is the one the green run checked, so it isn't tested
  again, nor for the record and index finished after it; if `main` moved, rebase and re-run first. A move
  of `main` only in `docs/maintenance/` needs a rebase, not a re-run. With a person present, show the messages
  before committing.
- **When nobody is watching** (Cablan Director's build sessions, say) and the spec and plan are agreed,
  don't stop for approval, the finishing menu or the commit messages: decide, note it in the report,
  and land on `main` as the session's own instructions say.
- **Agents get lost.** Keep each implementer's ID, since the fix loop resumes it. One killed by a usage
  limit is replaced by a fresh one, told what is already on disk. One that says it is waiting, with no
  output for ten minutes, may be hung: check `ps -eo etime,args` and `docker ps`. A subagent is never
  woken by its own background job, so it runs its checks in the foreground.
- **In a worktree, run each `git` command on its own**: the isolation guard may refuse a line that mixes
  `git` with `cd`, pipes or heredocs.

**Design checklist.** Each of these once cost a CI round or a rework. Answer those that apply in the design:

- after writing any Gherkin, run `make acceptance-tests/check-steps` before anyone approves it: one
  `parse error` stops every scenario, and an undefined step fails the suite, `@planned` or not. Give each new
  sentence a step definition that returns `'pending'`, in `<feature>.planned.steps.ts`;
- when no scenario is about a screen, ask whether the feature needs one: a missing frontend is more often an
  oversight than an intent;
- check each new example against the feature's other rules; where two agreed rules conflict, keep the older
  one's actor or constraint and say so;
- grep `acceptance-tests/specs/` for a table that pins a screen or export before adding to it;
- where each refusal shows: under which field, or in the dialog's `role="alert"` banner;
- which records a precondition creates implicitly, before pinning a count;
- read the existing response DTOs, and mark every field that is **new**;
- "as X already does" names the file and symbol, or says the mechanism is new;
- for every field or endpoint removed, the acceptance preconditions that used it, and what replaces them;
- whether it makes an architecturally significant decision (ADR 0001 has the test) or reverses one. If so,
  write the ADR with the design, using `ariana-skills:architecture-decision-record-skill`;
- a new audit record type or action needs its label in the frontend, even when the feature has no page;
- for backend work, the checklist in `backend/CLAUDE.md` too.

### Definition of done

- **Run `make run-guardrails` before calling a piece of work done.** It mirrors CI's ten checks; one
  project's tests alone are not enough. If a check fails, fix it and re-run. Never report work complete over
  a red guardrail, and if one can't be run, say so. A sub-agent's "done" is not exempt: confirm it.
- **Only the acceptance suite may run partially.** Work is also done on a green **scoped CI run**
  (`ci-scoped.yml`) on its wip branch, when all of these hold:
  - the other gates ran in full: not `acceptance-only`, and no `paths`;
  - its `areas` cover the floor `make acceptance-scope` prints for that tree (an empty floor with nothing
    added counts: there is nothing to test);
  - you **added** any area affected beyond the floor, such as a renamed product shown in BOM reports, with
    a one-line reason each, and **never removed** one;
  - the final report and the `feat` commit body list the floor, the added areas with reasons, and the
    run's link.

  Use the full run when the floor is `all`, the change is broad, or you're in doubt.
- **Prefer a maintained package over writing it ourselves** (dates, validation, auth, parsing, UI
  components, HTTP). Write our own only when none fits, and say why. Add it through the project's own
  package manager.

## Keeping these files small

**Put a fact in the narrowest `CLAUDE.md` that covers it**, so it loads only for work there:

| The fact is about | It goes in |
| --- | --- |
| every project, or how they fit together | this file |
| a whole project | `<project>/CLAUDE.md` |
| a project's shared code | the file in its folder: `backend/src/framework/`, `frontend/src/app/core/` or `frontend/src/app/ui/` |
| one backend module | `backend/src/modules/<module>/CLAUDE.md`, or a folder inside it |
| one frontend feature | `frontend/src/app/features/<feature>/CLAUDE.md` |
| one acceptance-test area | `acceptance-tests/screenplay/<area>/CLAUDE.md` |
| deploys, CI internals, or another subject few sessions need | `docs/<subject>.md`, with a one-line link from here |

A rule shared by several folders lives once, in the one named by their project's `CLAUDE.md`; the
others link to it.

**Write only what a session can't learn elsewhere**: a trap, a reason, a rule that crosses features.
Not what the code, the Gherkin or a design doc already says, not a feature's history, and not a list
of its screens, fields or endpoints.

**Replace, don't append.** A change that makes a line untrue rewrites or deletes it. Never key text by
issue number or add "as issue N left it".

**Limits:** this file 20 KB, a project's file 25 KB, any other `CLAUDE.md` 15 KB. A hook warns when an
edit leaves a file over. Then prune it or split it by folder; never raise the limit without asking the
owner.

Finishing a feature includes this: check the files of what it touched, and prefer no change to a
needless one. Each project agent does it in its own task, and its reviewer checks it. The main session does
it for this file and `docs/`. The run record's notes name the files changed, or say "none needed".

## Records in use can't be edited or deleted

A product-wide rule (design `docs/superpowers/specs/2026-11-02-dependency-based-edit-delete-policy-design.md`):
a record another record **directly references** can be neither edited (any change) nor deleted while that
reference exists. Deleting never cascades, and history is never deleted to free a record. User accounts
are outside the rule. **Every new feature must honour it.**

The System Admin has a few approved exceptions, listed in
[docs/record-dependency-exceptions.md](docs/record-dependency-exceptions.md). Read it before touching an
edit or delete of a protected record. **A new feature gets no exception by default**: ask the product
owner which apply, and until one is approved the System Admin follows the rule too.

When a record references another, that feature does three things:

- **backend:** register a `DependentsProbe` for the referenced type in the referencing module. Each
  edit/delete handler of a protected type calls `RecordDependencies.assertNoDependents()`, which refuses
  with 409 `record-has-dependents`. If it holds a snapshot of a correctable record (a name or code copied
  at write time), register a `CorrectionPropagator` too.
- **frontend:** show that refusal through `recordHasDependentsMessage()` inside the open dialog.
- **Gherkin:** add a "can't edit or delete while used" rule to the referenced record's feature.

## Language and direction

**Cablan is a Persian-language product, right-to-left.** User-facing text (Gherkin, UI copy, error messages
a visitor reads) is Persian, and the design is RTL: layouts and icons mirrored, not just text flipped.
Everything mirrors off the one `dir="rtl"` on the document, so physical CSS properties (`margin-left`,
`text-align: left`) are banned by `make lint-styles`. UI work follows the `cablan-design-system` skill.

## Commands

`make help` lists the root targets; each delegates to the projects' Makefiles. What it doesn't say:

- **Reach one project's target with a slash**: `make backend/sh`, not `make backend up`, which Make reads as
  two root goals. A target with an argument (`make npm <script>`) runs from the project's folder.
- **A typo'd target inside a project succeeds silently**, because each project's Makefile ends in a
  catch-all. Root typos fail normally.
- **A target without a `## ` comment is invisible** to `make help`.
- **`make up` doesn't migrate.** Run `make migrate` when driving the dev app by hand. The test stack is
  migrated by the suites themselves.
- **`make ps` shows only containers named `cablan-…`**, so name a new Compose project that way.
- `make fix-violations` applies every automatic fix. Its order matters: Prettier runs after ESLint and
  stylelint, and the API contract is copied last, from a regenerated spec. After a change to the Prisma
  schema or the backend's dependencies, run `make backend/build` first: a stale image fails it.
- The code-quality checks run in throwaway containers and need nothing up, except `lint-accessibility`,
  which starts the frontend and drives a browser.
- `make run-acceptance-tests` takes `ACCEPTANCE_PATHS="specs/finance specs/x.feature:12"` to run a part.

**A machine whose disk can't carry the test stacks** sets `CABLAN_HEAVY_CHECKS_IN_CI`. The heavy targets
(`run-guardrails`, `run-integration-tests`, `run-acceptance-tests`, `lint-accessibility`, `test-up`,
`test-build`) then refuse and say to dispatch CI, and `up` starts the dev stacks only. A refusal is not a
failure to fix. To override it on purpose: `CABLAN_HEAVY_CHECKS_IN_CI= make <target>`.

**Worktree stacks.** A worktree that needs its own stack names it `<default name>-i<issue>`, for example
`COMPOSE_PROJECT_NAME=cablan-backend-i132`, with its own ports, and removes it with
`docker compose -p <name> down -v` when finished: nothing else removes its volume. Images are shared by
every stack of a project, so a worktree that changes dependencies rebuilds the shared tag, and the next
build from `main` restores it.

### Env files

Every target creates the `.env` files it needs from the committed examples, so CI needs no setup and no
secrets. But the copy happens only when `.env` doesn't exist: **a key added to an example never reaches a
live `.env`**. A hook warns about it. `PLAYWRIGHT_DOWNLOAD_HOST` is a mirror for the browser download, for a
first build where that CDN is blocked.

### Generated files are guarded

A hook refuses Write and Edit on generated paths and names the target that regenerates them: the OpenAPI
spec (`make generate-swagger`), the frontend's copy of it (`make sync-api-contract`), the generated API
client, Prisma migrations, reports, `node_modules/` and `package-lock.json`. Never work around it, with one
exception: a migration draft may be amended before it is applied anywhere (`backend/CLAUDE.md`, "Prisma").

## Continuous integration

`ci.yml` runs ten checks on pull requests, pushes to `staging` and manual dispatch, each one a root `make`
target. `make run-guardrails` is their local mirror. Details, scoped runs, artifacts and how to diagnose a
failed run: [docs/ci.md](docs/ci.md).

- **Nothing runs on a push to `main`**, nor for a change of only `*.md`, `.claude/**` or `docs/maintenance/**`.
- **The accessibility job is off for now**, so a green CI run says nothing about accessibility.
  `make lint-accessibility` still works. docs/ci.md says how to bring the job back.
- **A new gate** means a root target, a job that calls it, and a line in `run-guardrails`. Never inline a
  command into the workflow.

## Branches and environments

`main` (work lands, nothing ships) → `make promote-staging` → `staging` (full CI, images built, staging
deploy) → `make promote-production` → `production` (the same images). Read
[docs/deployment.md](docs/deployment.md) before touching a deploy, a promotion or either server.

- **Promotion is always a fast-forward. Never force-push `staging` or `production`.** Roll back by
  reverting on `main` and promoting the revert.
- **No workflow uses a self-hosted runner**, and none should: a workflow must not be able to run code on the
  team server.
- **Never prune the `postgres` image on the team server** (`docker system prune -a`): staging can't start
  without it, and Docker Hub has refused that server before.
- **Never `down -v` the staging stack**: its volume is staging's data, and there is no reset.
- Every stack pins production's Postgres version. A bump changes them all together.

## Finance and Nosa

The finance area (ADR 0012; «فروش», «خزانه» and «مالی» in the menu) reads **Nosa**, the office's live
accounting database, read-only. Its rules are in `backend/src/modules/finance/CLAUDE.md`. What every session must know:

- **`FINANCE_ENABLED` turns the whole area on, at startup.** Dev, test and staging run it on; **production
  stays off until the business publishes it.** Images fit any environment, so it is never a build flag.
- **No test connects to Nosa**, of any kind. The Nosa adapter is checked by hand on staging after every
  change to it.
- A dev stack may read the real Nosa from a whitelisted machine. Every call then hits the live accounting
  database, so keep them light. A 503 `sales-data-unavailable` there means Nosa is unreachable, not a bug.
- Finance is isolated from the QC and maintenance side, both ways. Only the System Admin, `sales_accountant`,
  `sales_manager` and `treasurer` reach it, and those three roles reach nothing else but reading the shift
  calendar, which is every role's. The treasurer gets only
  «دریافت پرداخت», where receipts are allocated to sales; the two sales roles get all of finance but that page.

## The dependency runs one way

`acceptance-tests` drives `backend` over HTTP and `frontend` through a browser, and knows nothing else
about either: no imported code, no direct database access. A precondition that can't be set up through one
of those two doors doesn't get set up. **Backend and frontend code and docs never reference the
acceptance-tests project.** The root is the only place they are named together.

- **The markup contract.** The suite finds elements by role and accessible name, so the frontend carries no
  `data-test` attributes: a `<label for>` on every input, a real `<button type="submit">`, no clickable
  `div`. Where there is no accessible name it falls back to a structural selector, so **a class rename or a
  change to an error state can break the suite with no other check failing first**.
- **`frontend` depends on the backend's contract, not on the backend.** It generates its client from its
  own copy of the spec, and reaches the API at the URL `API_PROXY_TARGET` names. No file under one project
  resolves a path into the other.
- **If the backend ever needs the frontend's address** (a link in an email, say), it is a URL in the env
  files, paired per stack: dev with 4200, test with 4201.
- When adding a project to the root Makefile's `PROJECTS`, keep start-up order: what talks to another
  project comes after it.
