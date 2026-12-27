# CLAUDE.md restructure and the move to superpowers — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Superpowers runs the process instead of `/develop-feature`, and every `CLAUDE.md` is small, holds
only what a session can't learn elsewhere, and stays that way.

**Architecture:** A warning hook and a temporary checker come first, so every later task can measure
itself. Then the root file, agents and `docs/`, then each project's files, pruned by the agent that owns
them. No product behaviour changes.

**Tech Stack:** Markdown, Bash + `jq` (hook), Python 3 standard library (temporary checker).

**Spec:** [the design](../specs/2026-12-27-claude-md-restructure-design.md). It is the authority on what
goes where and holds the exact text of the two new root sections.

**Who builds what:** Tasks 1–3 and 10 the main session (root, `docs/`, `.claude/`), Tasks 4–5
`backend-engineer`, 6–7 `frontend-engineer`, 8–9 `qa-engineer`. Every task gets a task review.

## Global Constraints

- Limits, in bytes: root `CLAUDE.md` 20480; `<project>/CLAUDE.md` 25600; any other `CLAUDE.md` 15360.
- **Prune before moving.** Keep a trap, a reason, or a rule that crosses features. Delete what the code,
  the Gherkin or a design doc says, a feature's history, and lists of screens, fields or endpoints.
- No text keyed by issue number, and no "as issue N left it". A link to a design doc is fine.
- **Every trap or rule deleted is listed in the task report** with where else it is said (file, scenario
  or design doc, opened and checked). Said nowhere else: keep or move it. In doubt: keep it.
- Still over the limit after pruning: split by folder where a part stands alone. Still over after that:
  report it, don't force the cut.
- A rule shared by several folders lives once; the others link to it.
- `backend/` and `frontend/` files never name the acceptance-tests project.
- **A comment that cites a `CLAUDE.md` must still find its subject there.** Where the text moved, fix the
  comment; where it was deleted, drop the citation. Comments are the only change allowed in code files.
- Don't touch `docs/superpowers/`, `docs/retros/` or `docs/adrs/`.
- `python3 scripts/claude-md-check.py <path>…` (Task 1) checks the files under the given paths.

## Review Focus

- **A safety rule is lost in the cut.** Task 3 greps for each one the design lists.
- **A comment points at text that is gone.** Tasks 4–9 each go through the comments that cite their files.
- **An edit in a worktree** must be measured against that worktree, not the main checkout. Task 1 tests it.
- **A deleted trap that lived nowhere else.** The report's list, checked by each task's reviewer.
- **`main` gains a `CLAUDE.md` change meanwhile.** Task 10 looks for it and re-applies it by hand.

---

### Task 1: The size hook and a temporary checker

**Files:**
- Create: `.claude/hooks/check-claude-md-size.sh` (executable), `.claude/hooks/check-claude-md-size.test.sh`
- Modify: `.claude/settings.json` (a second command in the `PostToolUse` `Write|Edit` entry, `timeout` 10)
- Create: `scripts/claude-md-check.py` (removed in Task 10)

**Interfaces:**
- Produces: `python3 scripts/claude-md-check.py [path…]`. For each tracked or new `CLAUDE.md` under the
  paths (default: all) it prints size and limit, backticked file paths that don't exist, and `make`
  targets no Makefile defines. Exits 1 on any finding, 0 otherwise.

- [ ] **Step 1: Write the hook's failing test**, in the style of `deploy/staging/remote-deploy.test.sh`: a
  throwaway git repo in `mktemp -d`, the hook fed `{"tool_input":{"file_path":"…"}}` on stdin. Cases:
  - root file of 20480 bytes: exit 0, no output; of 20481: exit 0, and the JSON's
    `hookSpecificOutput.additionalContext` names `CLAUDE.md`, `20481` and `20480`
  - `backend/CLAUDE.md` of 25600: silent; 25601: warns with `25600`
  - `backend/src/modules/boms/CLAUDE.md` of 15361: warns with `15360`
  - `README.md` of 30000 bytes, a missing file, and input with no `file_path`: exit 0, no output
  - `CLAUDE_PROJECT_DIR` set to another directory while the file is in this repo's linked worktree: the
    worktree's root file still gets the root limit
- [ ] **Step 2: Run it.** `bash .claude/hooks/check-claude-md-size.test.sh`. Expected: FAIL, no such script.
- [ ] **Step 3: Write the hook**, modelled on `sync-env-examples.sh` (same header style, `jq` output with
  `systemMessage` and `additionalContext`). The repo root comes from
  `git -C "$(dirname "$path")" rev-parse --show-toplevel`, never from `CLAUDE_PROJECT_DIR`. The limit
  follows from the path relative to it: no slash 20480, one slash 25600, otherwise 15360. The context
  text says: prune it or split it by folder, see root `CLAUDE.md`, "Keeping these files small", and don't
  raise the limit without asking the owner.
- [ ] **Step 4: Run the test.** Expected: every line `ok`.
- [ ] **Step 5: Register it in `.claude/settings.json`** and check with `jq . .claude/settings.json`.
- [ ] **Step 6: Write the checker.** A path resolves if it exists from the repo root, from the file's
  folder, or from its project or that project's `src/`, or if a tracked file ends with it. Ignore names
  that are examples (`foo.ts`, `.spec.ts`) through a short list in the script. Run it with no arguments.
  Expected: exit 1, naming 11 files over their limit (all but `identity`) and the two dead `.ts` files in
  `acceptance-tests/CLAUDE.md`.
- [ ] **Step 7: Commit.** `chore(ai-agent): warn when a CLAUDE.md outgrows its limit`

### Task 2: Superpowers replaces the command

**Files:**
- Delete: `.claude/commands/develop-feature.md`
- Modify: `CLAUDE.md` ("What this is", "Orchestration and delegation"), `.claude/agents/*.md`
- Modify, untracked, in the main checkout: `CLAUDE.local.md`

- [ ] **Step 1: Root `CLAUDE.md`.** Add the design's section 1 to "Orchestration and delegation", with its
  design checklist, and section 2 as "## Keeping these files small", word for word. Remove the
  `/develop-feature` sentence. Add, in at most three lines: keep each agent's ID for the fix loop; an
  agent killed by a usage limit is replaced by a fresh one told what is on disk; one that says it is
  waiting with no output for ten minutes is checked with `ps` and `docker ps`.
- [ ] **Step 2: The three agents**, by the design's section 5. In "What one dispatch covers", one dispatch
  is one plan task; the plan-only bullet goes and the layer order stays. "First, every task" names the
  nested files: `frontend/src/app/features/<feature>/CLAUDE.md` (and `core/`, `ui/`) for the frontend,
  `acceptance-tests/screenplay/<area>/CLAUDE.md` for QA, opened with the Read tool. All three invoke
  `superpowers:test-driven-development`, may commit on the work branch, and may edit their project's
  `CLAUDE.md` files under the split rule. `qa-engineer`'s first boundary allows the edits that make
  agreed scenarios live and forbids any change to a scenario's text.
- [ ] **Step 3: Delete the command.**
- [ ] **Step 4: `CLAUDE.local.md`.** Replace "for `develop-feature` step 6" with a reference to root's "How
  work is done". Add the tips from the command's step 6: take a run's ID from `gh run list`, confirm a
  watch that ended early with `gh run view "$RUN" --json status,conclusion`, and use `wip/<slug>-2` rather
  than a force-push. Drop a tip the file already has.
- [ ] **Step 5: Check.** `git grep -n develop-feature -- ':!docs'` and
  `grep -n develop-feature CLAUDE.local.md`. Expected: no output from either.
- [ ] **Step 6: Commit** the tracked files. `chore(ai-agent): superpowers runs the workflow, not /develop-feature`

### Task 3: Slim the root file

**Files:**
- Modify: `CLAUDE.md`
- Create: `docs/deployment.md`, `docs/ci.md`, `docs/record-dependency-exceptions.md`
- Modify where they cite a moved section: `README.md`, `Makefile`, `.github/workflows/{ci,deploy,deploy-staging}.yml`,
  `deploy/staging/{compose.yml,remote-deploy.sh}` (comments only)

- [ ] **Step 1: Move**, pruned: "Branches and environments" with both deploys to `docs/deployment.md`;
  "Continuous integration" to `docs/ci.md`, with the steps that bring the accessibility job back; the
  System Admin and temporary-product exceptions to `docs/record-dependency-exceptions.md`. Root keeps a
  few lines and a link for each. These `docs/` files have no size limit, but the pruning rule holds.
- [ ] **Step 2: Cut in place:** "Finance and Nosa" to the toggle, the Nosa safety rules, the roles and a
  link to the finance module's file; "Commands" to what `make help` doesn't say. A finance fact found only
  in root goes on a list for Task 5, in the task report.
- [ ] **Step 3: Fix "four shards"** (six) wherever that sentence ends up.
- [ ] **Step 4: Check each rule in the design's "These stay in root" list.** Open the new file and quote the
  line that holds it in the report. All eight bullets have one.
- [ ] **Step 5: Run** `python3 scripts/claude-md-check.py CLAUDE.md`. Expected: exit 0.
- [ ] **Step 6: Follow every citation:** `git grep -n 'CLAUDE.md' -- README.md Makefile .github deploy`. Each
  names a section that exists, or the new `docs/` file. `bash deploy/staging/remote-deploy.test.sh` passes.
- [ ] **Step 7: Commit.** `docs: slim the root CLAUDE.md, with deploys and CI in docs/`

  `remote-deploy.sh` changes by a comment only, so the copy installed on the server needs no update. Say
  so in the final report.

### Task 4: Backend — project and framework files

**Files:** `backend/CLAUDE.md` (57 KB), `backend/src/framework/CLAUDE.md` (47 KB), and nested files under
`backend/src/framework/` where a part stands alone, starting with `application/dependents/CLAUDE.md`

- [ ] **Step 1: Prune and split.** The largest parts are "Testing" (18 KB) and `RecordDependencies` (17 KB).
- [ ] **Step 2: Add a "Design checklist"** to `backend/CLAUDE.md`, one line each: dependency direction of a
  check before the write; locks, their order and deferred constraints for bulk writes; a repeated
  idempotency key with different content; precision of times and rounded numbers at both ends; how a
  filter selects a row with no value; whether a read's cost grows with all history; a value tests change
  at runtime is a port.
- [ ] **Step 3: Follow the citations:** `git grep -n 'CLAUDE.md' -- backend ':!*CLAUDE.md'`, those naming these
  two files, `.dependency-cruiser.cjs` and `docker-entrypoint.prod.sh` among them.
- [ ] **Step 4: Run** `python3 scripts/claude-md-check.py backend/CLAUDE.md backend/src/framework`, then
  `make lint` and `make format` in `backend/`. Expected: all green.
- [ ] **Step 5: Commit.** `docs(backend): prune the project and framework CLAUDE.md files`

### Task 5: Backend — module files

**Files:** `backend/src/modules/{boms,finance,maintenance,manufacturing-instructions,products,audit-logging}/CLAUDE.md`
(66, 64, 69, 26, 33 and 34 KB), with nested files where a part stands alone. `finance/infrastructure/nosa/CLAUDE.md`
is one. `identity` is within its limit and stays as it is.

**Interfaces:**
- Consumes: Task 3's list of finance facts found only in root.
- Produces: the Nosa notes in `backend/src/modules/finance/infrastructure/nosa/CLAUDE.md`, which the
  `finance-proforma-items` plan writes to.

- [ ] **Step 1: Prune each file, one commit per module.** Endpoint tables go: the OpenAPI spec has them.
- [ ] **Step 2: Follow the citations.** About 50 comments cite these files, most of them `boms`:
  `git grep -n 'CLAUDE.md' -- backend/src backend/prisma ':!*CLAUDE.md'`.
- [ ] **Step 3: Run** `python3 scripts/claude-md-check.py backend`, then `make lint`, `make format`,
  `make lint-architecture` and `make lint-swagger` in `backend/`. Expected: all green, and
  `backend/docs/openapi.json` unchanged.
- [ ] **Step 4: Commit** each as `docs(<module>): prune CLAUDE.md`

### Task 6: Frontend — finance, maintenance and Production QC

**Files:** `frontend/CLAUDE.md` (these three sections leave it) and, under `frontend/src/app/features/`, a
`CLAUDE.md` in `finance/`, `pm-plans/` and `qc-executions/`. `pm-plans/` holds the shared maintenance rules
and `qc-executions/` the shared QC rules. Create one in `equipment/`, `maintenance-activities/`,
`pm-schedule/`, `pm-dashboard/`, `qc-activities/`, `qc-equipment/` or `qc-inspection/` only if something
stays that is that folder's own; its first line links to the shared file.

- [ ] **Step 1: Prune and move the three sections** (27, 40 and 15 KB). Leave one line in
  `frontend/CLAUDE.md` naming the two shared files.
- [ ] **Step 2: Run** `python3 scripts/claude-md-check.py frontend/src/app/features` and
  `make format` in `frontend/`. Expected: green.
- [ ] **Step 3: Commit.** `docs(frontend): finance, maintenance and QC notes beside their features`

### Task 7: Frontend — the other features and the project file

**Files:** `frontend/CLAUDE.md`; `CLAUDE.md` in `features/manufacturing-instructions/`, `products/` (the tree
and the pages), `product-classification/`, `orders/`, `boms/` (form, unmeasured lines, edit details) and
`bom-dashboard/` (approval); `frontend/src/app/core/CLAUDE.md` and `frontend/src/app/ui/CLAUDE.md` for what
doesn't fit the project file

- [ ] **Step 1: Prune and move the feature sections.**
- [ ] **Step 2: Prune the rest of the project file.** "Directory layout" (18 KB) keeps the rule for where a
  file goes, not the list of files. Design-system facts that the `cablan-design-system` skill has are
  deleted. "Phones", "Production image" and "Accessibility" keep those headings, as the skill, both
  Dockerfiles, the Makefile and the a11y spec cite them.
- [ ] **Step 3: Follow the citations:** `git grep -n 'CLAUDE.md' -- frontend ':!*CLAUDE.md' ':!frontend/.claude/skills/angular*'`.
- [ ] **Step 4: Run** `python3 scripts/claude-md-check.py frontend`, `git grep -n acceptance-tests -- 'frontend/*CLAUDE.md'`
  (no output), then `make lint`, `make lint-styles` and `make format` in `frontend/`. Expected: green.
- [ ] **Step 5: Commit.** `docs(frontend): split CLAUDE.md by feature`

### Task 8: Acceptance tests — finance, maintenance and quality control

**Files:** `acceptance-tests/CLAUDE.md` (these rows leave it); `CLAUDE.md` in
`acceptance-tests/screenplay/{finance,maintenance-management,quality-control}/`

- [ ] **Step 1: Prune and move the door table's rows** for these areas, including the rows keyed by issue
  whose feature files live there (108, 114, 119, 157, 158, 160, 161). Each area keeps one line in the main
  table: its usual door and the exceptions in a phrase.
- [ ] **Step 2: Follow the citations** in these areas' `screenplay/` and `step-definitions/` folders.
- [ ] **Step 3: Run** `python3 scripts/claude-md-check.py acceptance-tests/screenplay`, then `make lint` and
  `make format` in `acceptance-tests/`. Expected: green.
- [ ] **Step 4: Commit.** `docs(acceptance-tests): finance, maintenance and QC notes beside their code`

### Task 9: Acceptance tests — the other areas and the project file

**Files:** `acceptance-tests/CLAUDE.md`; `CLAUDE.md` in
`acceptance-tests/screenplay/{bom-registration,bom-analyzing,bom-reporting,planning,home,audit-logging,authentication}/`,
only where something is left to say

- [ ] **Step 1: Prune and move the remaining rows.** A rule that several areas need, such as "a daily BOM can
  only be registered for a defined order", stays in the main file as a rule, not a row. The two rows that
  cite `product-order-audit.ts` and `product-composition-correction.ts` lose what the MI change replaced,
  with the "until the frontend lands" notes. Replace "Keep this table current as scenarios are added"
  with: one line per area, details in the area's file.
- [ ] **Step 2: Prune the rest of the project file**, and correct the shard count in Commands (CI runs 6).
- [ ] **Step 3: Add the command's lessons**, if not there yet: a `When` that sends a request asserts its
  answer; a removed request field is grepped to zero hits; a locator written before its page exists is
  marked `ASSUMPTION`; a failure is diagnosed from the raw results, quoting the scenario's title and
  outline row, never the log's line number alone.
- [ ] **Step 4: Follow the citations:** `git grep -n 'CLAUDE.md' -- acceptance-tests ':!*CLAUDE.md'`. "Waiting, and
  where it belongs", "Time" and "Gotchas" keep their headings.
- [ ] **Step 5: Run** `python3 scripts/claude-md-check.py acceptance-tests`, then `make lint`, `make format` and
  `make typecheck` in `acceptance-tests/`. Expected: green.
- [ ] **Step 6: Commit.** `docs(acceptance-tests): split CLAUDE.md by area`

### Task 10: Check the whole and land it

- [ ] **Step 1: Look for changes on `main`:** `git fetch`, then
  `git log <this branch's base>..origin/main -- '*CLAUDE.md' .claude`. Re-apply any by hand in the text's
  new home, then rebase.
- [ ] **Step 2: Run the checker on everything.** Expected: exit 0, or only the files the tasks reported as
  over their limit. Record the new total beside the old 890,715 bytes.
- [ ] **Step 3: Read as a newcomer.** From root alone, find where to write a trap about the orders page, about
  a Nosa table, and about the staging deploy. Each has one answer.
- [ ] **Step 4: Check the finance plan's links:** the three nested finance files that
  `2026-12-27-finance-proforma-items.md` names exist.
- [ ] **Step 5: Remove `scripts/claude-md-check.py`.** Commit `chore: remove the temporary CLAUDE.md checker`.
- [ ] **Step 6: Whole-branch review**, then the Definition of done: `make fix-violations`, and a dispatched
  CI run on the `wip/claude-md-restructure` branch (`CLAUDE.local.md`), full unless
  `make acceptance-scope` prints a narrow floor.
- [ ] **Step 7: Show the owner** the before and after sizes, every file still over its limit, and the commit
  messages. Land on `main` only after their yes.
