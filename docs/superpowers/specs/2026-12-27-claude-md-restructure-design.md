# CLAUDE.md restructure and the move to superpowers

Status: approved 2026-12-27.

## Intent

The 12 tracked `CLAUDE.md` files total about 890 KB. The root one (62 KB) loads in every session, and
an agent in `acceptance-tests/` or `frontend/` then reads another 188 or 227 KB before it starts.
Important rules get lost at that length, and every session pays for detail it doesn't need.

They grew because the workflow told them to: `/develop-feature` step 8 had every feature add to them,
said not to rewrite untouched sections, and set no limit. Between mid-November and 2026-12-27 the
three largest went from 41, 75 and 106 KB to 62, 188 and 227 KB.

Separately, the owner wants the superpowers workflow used to its fullest instead of
`/develop-feature`, which overrides parts of it.

## Goals

- Superpowers runs the process: design, plan, build, review, finish. `/develop-feature` is deleted.
- Each `CLAUDE.md` holds only what a session there needs and can't learn from the code, the Gherkin or
  a design doc.
- Detail sits in the narrowest file that covers it, so it loads only for work there.
- Future sessions keep it that way, by a written rule and by a check that notices when they don't.

## Non-goals

- Changing how any product code behaves. Only comments that point at moved text may change.
- Changing CI, the deploys, the guardrails or the definition of done.
- Rewriting the existing designs, plans and retros that mention `/develop-feature`. They are history.
- `cablan-director`. Its build sessions follow this repository's rules, and section 1 covers what they
  need, so its prompts don't change.
- `cablan-github-automation`. It is deprecated and won't run again, so its use of the command is left.

## What would make this a failure

- A trap or a safety rule disappears because it looked like detail.
- The text is moved but not pruned, so the total stays the same.
- The files grow back.

## Approaches

**The process**

1. **Full superpowers, with the three project agents as its implementers. Chosen by the owner.** Each
   plan task goes to a fresh `backend-engineer`, `frontend-engineer` or `qa-engineer` and is reviewed
   before the next one. Keeps the agents' boundaries, required skills and browser tools. Costs a new
   context per task and per review, and rules out building in the main session.
2. **Stock superpowers, without the agents.** Purest, and cheapest for small work, but the boundaries
   and required skills would rest on the `CLAUDE.md` files alone.

One long-lived agent per project was ruled out: it is the old command's model.

**The detail**

1. **Move and prune. Chosen.** Keep traps, reasons and cross-feature rules; delete what is already
   said elsewhere.
2. **Move everything.** Loses nothing, but the total stays near 890 KB and outdated notes survive.
3. **Keep only rules and commands.** Smallest, but agents would hit old traps again.

## Design

### 1. How work is done (root `CLAUDE.md`)

A short section replaces the paragraph about `/develop-feature` and extends "Orchestration and
delegation". This is its content; the wording may be tightened:

> **Superpowers runs the process**: `brainstorming` → `writing-plans` → `subagent-driven-development`
> → `finishing-a-development-branch`, with `test-driven-development`, `systematic-debugging` and
> `verification-before-completion` along the way. This section holds only what those skills can't know.
>
> - **Execution is always subagent-driven**; don't offer the native method. The implementer of a task is
>   a fresh agent of the project it touches (`backend-engineer`, `frontend-engineer`, `qa-engineer`),
>   given the skill's implementer prompt. The main session edits only cross-cutting files.
> - **A plan task belongs to one project.** Order them so that each has what it needs: normally QA's
>   automation (red), backend, `make sync-api-contract` (the main session runs it), frontend.
> - **A plan pins the contract**: the exact name and nullability of every new request and response
>   field, and every problem type. Agents can't see each other's work.
> - **Work happens in a worktree** under `.claude/worktrees/`; no need to ask.
> - **"The full test suite" means the Definition of done below.** Run it after the whole-branch review,
>   never before: a review after a green run costs a second run.
> - **Reviewers of backend `domain/` and `application/` tasks** also invoke `bookshelf:ddd-book` and
>   `bookshelf:implementing-ddd-book`.
> - **The text of a `.feature` file is agreed.** No agent changes it. Making agreed scenarios live is
>   part of `qa-engineer`'s task: remove `@planned` and `@task-<slug>`, merge a `.planned.feature` file
>   into its original, and remove what the spec's "Scenarios" table lists as replaced or removed. If an
>   approved text must change, say so in the final report and the commit body.
> - **Landing.** Task commits stay on the work branch. On `main` the work is squashed into
>   `docs(<feature>): design and plan` (unless already there), `feat(…)` or its like, and
>   `docs(<feature>): …` for the `CLAUDE.md` files if they changed. In the finishing skill's menu,
>   "merge" means this. The tree that lands is the one the green run checked, so it isn't tested again;
>   if `main` moved, rebase and re-run first. With a person present, show the messages before committing.
> - **When nobody is watching** (Cablan Director's build sessions, say) and the spec and plan are agreed,
>   don't stop for approval, the finishing menu or the commit messages: decide, note it in the report,
>   and land on `main` as the session's own instructions say.

Then a **design checklist**, one line each, for what earlier features paid for with a CI round:

- grep `acceptance-tests/specs/` for a table that pins a screen or export before adding to it;
- where each refusal shows: under which field, or in the dialog's alert;
- which records a precondition creates implicitly, before pinning a count;
- read the existing response DTOs, and mark every field that is new;
- "as X already does" names the file and symbol;
- for every field or endpoint removed, the acceptance preconditions that used it;
- a new audit record type or action needs a label in the frontend;
- for backend work, the checklist in `backend/CLAUDE.md` too.

### 2. The split rule (root `CLAUDE.md`)

Recorded as a section of its own, in these words:

> ## Keeping these files small
>
> **Put a fact in the narrowest `CLAUDE.md` that covers it**, so it loads only for work there:
>
> | The fact is about | It goes in |
> | --- | --- |
> | every project, or how they fit together | this file |
> | a whole project | `<project>/CLAUDE.md` |
> | one backend module | `backend/src/modules/<module>/CLAUDE.md`, or a folder inside it |
> | one frontend feature | `frontend/src/app/features/<feature>/CLAUDE.md` |
> | one acceptance-test area | `acceptance-tests/screenplay/<area>/CLAUDE.md` |
> | deploys, CI internals, or another subject few sessions need | `docs/<subject>.md`, with a one-line link from here |
>
> A rule shared by several folders lives once, in the one named by their project's `CLAUDE.md`; the
> others link to it.
>
> **Write only what a session can't learn elsewhere**: a trap, a reason, a rule that crosses features.
> Not what the code, the Gherkin or a design doc already says, not a feature's history, and not a list
> of its screens, fields or endpoints.
>
> **Replace, don't append.** A change that makes a line untrue rewrites or deletes it. Never key text by
> issue number or add "as issue N left it".
>
> **Limits:** this file 20 KB, a project's file 25 KB, any other `CLAUDE.md` 15 KB. A hook warns when an
> edit leaves a file over. Then prune it or split it by folder; never raise the limit without asking the
> owner.
>
> Finishing a feature includes this: check the files of what it touched, and prefer no change to a
> needless one.

`claude-md-management:claude-md-improver` is no longer invoked as a step. It mostly proposes additions.

### 3. The size check

`.claude/hooks/check-claude-md-size.sh`, a `PostToolUse` hook on `Write|Edit` beside
`sync-env-examples.sh` and in its style. When the edited file is named `CLAUDE.md` and is over its
limit, it tells the session the size, the limit and to prune or split. It warns and never blocks,
because a file being pruned is over the limit until it is done. Limits are in bytes (`wc -c`,
1 KB = 1024), so Persian text counts double; that is accepted.

It sees only the Write and Edit tools, not shell edits. That is accepted too.

### 4. Where today's text goes

Everything is pruned before it is moved.

| Today | Destination |
| --- | --- |
| **`/develop-feature`** (deleted) | |
| orchestration, plan rules, cross-project checklist | root, sections 1 and 2 above |
| checklist items on dependency direction, bulk writes and locks, idempotency keys, precision, optional-value filters, reads over growing tables, test-only ports | `backend/CLAUDE.md` |
| lessons on fixtures, `When`s asserting their answer, triage from raw results | `acceptance-tests/CLAUDE.md` |
| lessons on QA's `ASSUMPTION` locators | `acceptance-tests/CLAUDE.md` only; `frontend/` never names that project |
| the commit sequence | root, section 1 |
| tips on CI run IDs, `gh run watch`, follow-up branches | `CLAUDE.local.md` |
| lost or stalled agents | root, two or three lines |
| `--auto`, fixed steps, the retro format | deleted; existing retros stay |
| **Root** | |
| staging and production runbook | `docs/deployment.md` |
| CI internals: sharding, scoped runs, artifacts, living documentation | `docs/ci.md` |
| the System Admin exceptions, one by one | `docs/record-dependency-exceptions.md` |
| finance details | already in the finance module's file; delete from root |
| **`acceptance-tests/CLAUDE.md`** | |
| how to choose a door | stays, with one line per area |
| the door table's rows | `acceptance-tests/screenplay/<area>/CLAUDE.md` |
| **`frontend/CLAUDE.md`** | |
| each feature section | `frontend/src/app/features/<feature>/CLAUDE.md` |
| shared maintenance rules | `features/pm-plans/CLAUDE.md` |
| shared Production QC rules | `features/qc-executions/CLAUDE.md` |
| text on `core/` and `ui/` that doesn't fit the project file | `frontend/src/app/core/CLAUDE.md`, `frontend/src/app/ui/CLAUDE.md` |
| **`backend/`** | |
| every existing file | stays where it is, pruned to its limit |

**These stay in root whatever else is cut**, because breaking them does harm:

- records in use can't be edited or deleted; a new feature gets no System Admin exception without the
  product owner; the three things a referencing feature does;
- promotion is always a fast-forward, and `staging` and `production` are never force-pushed;
- never prune the `postgres` image on the team server; never `down -v` staging;
- no workflow uses a self-hosted runner;
- no test connects to Nosa, and finance is off in production until the business publishes it;
- the one-way dependency between projects;
- the definition of done, including when a scoped run counts, and that accessibility is off in CI;
- generated files are regenerated, not edited.

A file that can't fit its limit after pruning is split by folder where a part stands alone, such as
`finance/infrastructure/nosa/CLAUDE.md` or a folder of `backend/src/framework/`. One that is still over
is listed for the owner, who accepts it or not **before** the work lands.

`CLAUDE.local.md` keeps its flow (wip branch, dispatched CI, squash); section 1 agrees with it.

### 5. The agents

- `qa-engineer` and `frontend-engineer` read the nested `CLAUDE.md` of every area or feature they touch,
  with the Read tool, as `backend-engineer` already does. Claude Code loads a nested file only when a
  file in its folder is opened with Read, so a shell `cat` doesn't bring it in.
- "What one dispatch covers" loses the plan-only mode and the layer checkpoints, which belonged to the
  old command. A dispatch is one plan task. The order of layers within a task stays.
- `qa-engineer`'s first boundary allows the edits that make agreed scenarios live (section 1), and still
  forbids changing a scenario's text.
- All three invoke `superpowers:test-driven-development`, may commit their task on the work branch, and
  may edit their own project's `CLAUDE.md` files under the split rule.

### 6. Fixes made on the way

- Root says the acceptance suite runs as four shards; it is six. `acceptance-tests/CLAUDE.md`'s
  Commands section says four too.
- `acceptance-tests/CLAUDE.md` names `product-order-audit.ts` and `product-composition-correction.ts`,
  deleted in `12a307ca`, and says some locators are assumptions "until the frontend lands".
- The guard hook's message and code comments that point at a section which moves are updated.
- `CLAUDE.local.md` mentions `develop-feature` step 6. It is untracked, so it is edited in the main
  checkout and is in no commit.

### 7. Order against other work

The restructure lands before the planned feature `finance-proforma-items`, whose plan is already adapted
to it. No other build starts while it runs, or a merge could bring deleted text back or lose a new trap.
If `main` gains a `CLAUDE.md` change anyway, that change is re-applied by hand to the text's new home.

## Pruning, safely

- The agent that owns a project prunes its files. The main session does the root, `docs/` and `.claude/`.
- For every trap or rule it deletes, the agent names where else it is said (file, scenario or design
  doc) in its task report. No such place means it is kept or moved. Descriptions of screens, fields and
  endpoints need no such note.
- The task's reviewer checks the deleted lines against that list, not only the new text.
- When in doubt, keep it. If that leaves a file over its limit, report it instead of forcing the cut.

## Done when

- Every `CLAUDE.md` is within its limit, or the owner has accepted a named exception.
- `/develop-feature` is gone, and nothing outside `docs/` history and `CLAUDE.md`'s own past refers to it.
- Every file path and `make` target the files name exists.
- Each rule listed under "These stay in root" is there.
- The hook warns on an oversized `CLAUDE.md` and stays silent on one within its limit and on other files.
- The Definition of done is met, since comments in code files change.

## Left to the builder

The order of the tasks and the number of them, the exact wording outside section 2, how many nested files
an area needs, and the internals of the hook.
