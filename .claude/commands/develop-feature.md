---
description: Develop a feature outside-in — plan the slice, QA automates the Gherkin, backend and frontend implement to green. Normal mode checkpoints the plan and the backend's pure layers; --auto never stops and pushes the commit; --retro records how the run itself went.
argument-hint: <feature-file> [--auto] [--retro] [notes]
---

You orchestrate an outside-in feature workflow across three subagents: `qa-engineer`
(owns `acceptance-tests/`), `backend-engineer` (owns `backend/`) and `frontend-engineer`
(owns `frontend/`). The Gherkin already exists; the goal is executable acceptance tests, a
passing implementation, the UI those tests drive, green guardrails, and a commit.

## Superpowers skills

This workflow runs on the `superpowers` skills; the orchestrator invokes them itself, and the
dispatches below tell each subagent which to invoke.

| Where | Skill |
|---|---|
| Step 1, design | `superpowers:brainstorming` |
| Step 1, plan | `superpowers:writing-plans` |
| Steps 2–5, every agent | `superpowers:test-driven-development` |
| Step 6, any failure | `superpowers:systematic-debugging` (the owning agent, before it fixes) |
| Steps 6 and 7, before any success claim | `superpowers:verification-before-completion` |
| Step 6 (before the first round) and step 7, diff review | `superpowers:requesting-code-review` |

Where a skill's own process says to ask the user or wait for approval, **normal mode** does so at
the checkpoints this file already names, and **auto mode** decides and continues — a skill never
adds a stop of its own. Subagents cannot ask anyone, so they take the default in every case.

## How this works (read first)

- **You are the only one who talks to the user.** Subagents run autonomously and cannot pause
  for approval, so every stop below is yours to own, not theirs.
- **One agent per project, resumed with `SendMessage`.** Dispatch each agent once with
  `Agent(run_in_background: false)`; every later instruction to it goes through `SendMessage`
  so its context survives. Never open a second `Agent` call for a project you already
  dispatched — that throws away everything it has built up. Keep each dispatched agent's raw
  `agentId` from its `Agent` spawn result for the whole run, even after it reports done —
  `ListAgents` is not guaranteed to keep listing a completed or killed agent, and the raw
  `agentId` may be the only way left to reach it.
- **A dispatch can be killed outright, not just fail.** Account-level session/usage limits can
  terminate an agent mid-task; when that happens `SendMessage` reports "No transcript found"
  and the agent may never reappear in `ListAgents`. Don't wait on it or guess at a peer name to
  resume it — dispatch a **fresh** agent for that project with full context of exactly what's
  already on disk and what remains, so it neither redoes nor contradicts the interrupted work.
  The orchestrator may make a trivial, single-line, zero-risk fix directly only when no agent is
  reachable for that project, and must disclose doing so in the final report.
- **Don't make an agent re-derive what you already know.** Step 1 produces the design and plan;
  every dispatch below quotes the slice of them that agent needs — the scenario names, the
  behaviour, the decisions already made, the user's notes. No agent should be re-opening the
  Gherkin to work out the scope. They still read their own project's CLAUDE.md and invoke their
  own skills; that is their job, not redundancy.
- **Terminology.** "Business Flow" = the Specification + Domain layers of the screenplay model
  (step-definitions delegating to named business tasks/questions). "Technical layer" = the
  Integration layer (abilities, HTTP interactions, test data). "UI slice" = the frontend's
  `core/` layer (gateway + session state) plus its `features/` + `ui/` layer (routed page +
  presentational components).
- **Never cross project boundaries.** `qa-engineer` never edits backend code or `.feature`
  files; `backend-engineer` never references `acceptance-tests/`; `frontend-engineer` stays
  inside `frontend/` and never hand-edits the generated API client.
- **Dispatches run asynchronously** even with `run_in_background: false`, so ordering between
  steps rests on completion notifications. Don't send an agent its next step until its report
  for the current one has arrived.
- **Agents run their checks in one foreground command and report once.** Tell every agent this
  in its dispatch: a subagent is never woken by its own background job, and each background
  check it waits on wakes you for nothing.
- **"Waiting on background work" may mean stalled.** If an agent says it is waiting and two
  notifications (or ~10 minutes) pass with no new output, check the process yourself
  (`ps -eo etime,args`, `docker ps`). If a build, install or check has hung or already ended, kill
  what is hung and `SendMessage` the agent to re-run it in the foreground and report — don't wait.
  A hung `npm ci` once sat for 87 minutes as "waiting".
- **Shell commands: one command per call.** In a worktree session the isolation guard refuses
  compound lines that mix `git` with `cd`, heredocs or pipes. Run each `git` command on its own,
  from the worktree root, and write files with the Write tool, not heredocs.
- **Heavy checks may be CI-only on this machine.** Where `CABLAN_HEAVY_CHECKS_IN_CI` is set,
  `make run-guardrails`, the integration and acceptance suites and `lint-accessibility` refuse
  locally; a refusal is not a failure. Every "run guardrails" below then means the dispatched
  wip-branch CI run that `CLAUDE.local.md` describes, and agents can't run a scenario or an
  integration spec themselves — see steps 3 and 6 for what that changes.

## Arguments and modes

`$1` is the `.feature` file or area. **Several `.feature` paths may be given** when one issue
changes them around one design: they share one design, one plan, one dispatch per agent and one
guardrails round. Prefer that over one run per file. When the caller runs this once per file anyway,
design the whole issue in the first run and say so in the design; later runs reuse that design.

**Verification run.** If a CI or guardrails run on the current tree already shows every scenario of
the target feature passing (none pending), and no file it covers has changed since, skip steps 1–8:
cite that run, write the retro if `--retro` is set, and commit.

In the rest of `$ARGUMENTS`:

- **`--auto`**, anywhere, selects auto mode. Strip it before relaying anything.
- **`--retro`**, anywhere, turns on step 9's run retrospective. Strip it too — flags are yours,
  not theirs, and an agent that knows the run is being written up has a reason to report it
  smoothly. It is independent of `--auto`: both, either or neither.
- **Everything else is optional free-form notes** — a constraint or concern to honour, e.g.
  `/develop-feature specs/sign-up.feature --auto consider race conditions on duplicate email`.
  Relay them verbatim into every dispatch on a `User notes:` line; omit the line when empty.

**Normal mode** (the default) stops four times: the step-1 design and plan, the UI-surface
question when the Gherkin is ambiguous, the backend pure-layers checkpoint, and the commits.

**Auto mode stops for nothing.** At each of those four points, decide and keep going:

| Stop | What auto does instead |
|---|---|
| Step 1 design and plan | Write both, proceed straight to step 2. |
| UI surface | A UI-voiced scenario means build the UI; none means API-only. Report which. |
| Backend pure layers | One dispatch that plans **and** writes them, no plan relay. |
| Commits | Stage and commit without confirming, then **push**. |

The one thing auto mode still stops for is an empty `$1` — there is no feature to develop, and
guessing one is worse than asking. Step 6's failure cap applies in both modes.

## Steps

### 1. Understand the feature, design and plan the slice  *(normal: checkpoint)*
- If `$1` is empty, stop and ask which `.feature` file or area to develop. Do not guess.
- Read the target `.feature` under `acceptance-tests/specs/`. **Do not edit it** — it is
  read-only input authored by the team.
- Check every new or changed example against the other rules of its feature file (who may act,
  what is refused). Where two approved rules conflict, keep the older rule's actor or constraint,
  and note the deviation in the design and the final report.
- If this session authored or edited any `.feature` file, run the cucumber dry-run over the
  whole suite (`npx cucumber-js --dry-run` in the acceptance-tests container) before anyone
  approves it or any agent reads it: a parse error stops every scenario.
- Get only the grounding the decisions below need: at most the root `CLAUDE.md` and one
  module's, plus targeted reads the checklist below asks for (a `grep` of
  `acceptance-tests/specs/`, the existing response DTOs the contract touches). Do not survey the
  codebase — the owning agents do that inside their own projects.
- Invoke `superpowers:brainstorming` to produce the **design**, and `superpowers:writing-plans`
  to produce the **plan**. Both are written as files, and both are committed in step 10:
  - design → `docs/superpowers/specs/<YYYY-MM-DD>-<feature>-design.md`
  - plan → `docs/superpowers/plans/<YYYY-MM-DD>-<feature>.md`

  The design is short and in prose:
  - the business capability in a sentence, and the scenario names, marking which are
    **UI-voiced**;
  - the vertical slice: what QA automates, what the backend's pure layers must model, the HTTP
    surface it implies, the UI scope;
  - the decisions that are expensive to reverse once three agents have built on them — a new
    module or a behaviour on an existing aggregate, the endpoints and their problem types,
    sync or async, what the read model looks like;
  - the risks, and how the user's notes constrain any of the above.

  Before settling those decisions, go through this checklist. Each item cost an earlier run a
  CI round or a rework; answer the ones that apply in the design, and skip the rest silently:
  - **Pinned screens and exports.** Adding a column, field or line to anything an existing
    page or export shows? `grep` `acceptance-tests/specs/` for that screen's header and field
    tables. A table another feature pins exactly must not change: place the new value
    elsewhere, or list the amendment for approval.
  - **Where each refusal shows.** For every new problem type: a field error under which field,
    or the dialog's `role="alert"` banner.
  - **Implicit preconditions.** For every count or list a `Then` asserts: which records the
    scenario's preconditions create implicitly (a daily BOM defines its order, say), so the
    pinned numbers count what the scenario will actually hold.
  - **Existing contract first.** Read the existing response DTOs (and the audit module's
    change-line convention) for every endpoint the contract touches. Name only fields that
    exist, or mark them **new**, and state each field's nullability.
  - **"As X already does."** Name the file and symbol that does it. If you can't, say the
    mechanism is new.
  - **Dependency direction.** For every check placed "before the write", name the module that
    can run it given the dependency direction (`backend/CLAUDE.md`, Modules). If only a
    downstream module can, say the check relies on the transaction's rollback.
  - **Bulk writes.** For a write that changes many rows at once (a fan-out, a move, a bulk
    rename): which locks it takes, in what order, before or after its reads, and which unique
    constraints must be deferred to commit.
  - **Idempotency keys.** What a repeated key with *different* content means, and whether
    earlier outcomes are answered before or after the current state is re-checked.
  - **Precision.** Where a value is a time or a rounded number, its precision at both ends
    (e.g. `to` is the end of the stated minute, `HH:mm:59.999`; averages are taken on
    milliseconds and rounded once).
  - **Optional-value filters.** How a row with no value is selected, and what "every option
    ticked" sends.
  - **Reads over growing tables.** Which existing reader a new read may reuse, and whether its
    cost must scale with the filtered range rather than with all history.
  - **Removed fields and test doors.** For every field or endpoint the feature removes, the
    acceptance preconditions that use it and the door that will stage them afterwards (plan the
    test endpoint if none exists). For every test-only endpoint, which domain/application value
    it changes at runtime: a value tests can change is a port, not a constant.
  - **Audit labels.** A new audit record type or action is a frontend task too (the audit-log
    label maps), even when the feature's own UI never shows the audit log.

  The plan breaks that into tasks per agent (QA, backend, frontend), each with the exact field
  names of every new request/response body.
- If no scenario is UI-voiced, resolve the UI surface: **normal mode**, ask the user — a missing
  frontend is more often an oversight than an intent; **auto mode**, call it API-only. Either
  way it is settled here, and step 5 acts on it without asking again.
- **Normal mode: get the design and plan approved before dispatching anyone.** Brainstorming's
  questions are asked here, and only here. Auto mode: answer them yourself from the Gherkin and
  the notes, write both files and go.

### 2. QA — Business Flow and Technical layer
- Steps 2 and 3 may be dispatched in parallel as a wall-clock optimization — nothing here
  requires QA to wait for backend. But if you do, the step-1 plan must already have pinned the
  **exact field names** of every new request/response body it introduces, not just which
  endpoints and problem types exist: with no live contract yet, QA's Technical layer and
  backend's DTOs are two independent guesses at the same shape, and only a plan that names the
  fields gives them anything to converge on before guardrails.

One dispatch, no stop in either mode. `Agent(qa-engineer, run_in_background: false)`:

> Automate <scenario names> from `<path>`. Invoke `superpowers:test-driven-development`.
> <The behaviour, and the API surface from the plan.>
> First the **Business Flow** (Specification + Domain): the step→task mapping and the
> task/question vocabulary. Then the **Technical** (Integration) layer — abilities,
> interactions, test data — so those tasks execute. Typecheck clean. The suite will be red
> until the backend exists, or `@wip` per your rules; that is expected.
> Every `When` that sends a request asserts the answer it got (status and the fields the
> scenario is about); never leave the judgement only to `Then`s whose facts a precondition
> could already have made true. Before reporting, grep the Technical layer for every request
> field the plan removes or renames and list them with zero remaining hits, and name every
> background fixture you did not touch with why it still holds — a dry-run proves step
> binding, not that a fixture speaks the new contract. Run your checks in one foreground
> command and report once. <User notes: …>

### 3. Backend — domain + application  *(normal: checkpoint)*
- Every backend dispatch opens with: "Invoke `superpowers:test-driven-development`." and
  carries these lines: "Run your checks in one foreground command and report once. ts-jest
  does not type-check here: confirm a new spec's red is a behaviour failure, and run
  `make backend/lint` (or `nest build`) before reporting. Where `CABLAN_HEAVY_CHECKS_IN_CI`
  stops you running a new integration spec, trace each expected value back to the fixture or
  handler that produces it, and list in your report every spec that has never run."
- **Normal mode.** `Agent(backend-engineer, run_in_background: false)`: "Plan the **pure
  layers** for <scenario names> — <the behaviour and the decisions from the step-1 plan>.
  Domain: aggregate, value objects, domain events, port interfaces. Application: command/query
  handlers, read models, application exceptions. Output the plan only — do NOT write.
  <User notes: …>" Relay it to the user, take their edits, then `SendMessage`: "Approved. Write
  the domain and application layers. <their edits>"
- **Auto mode.** The same dispatch, one message, ending "…Then write them." — no plan relay.
- **Book review, both modes, no stop.** Once the layers are written, dispatch one fresh
  `general-purpose` reviewer (an independent pair of eyes; it is not a project agent, so this is
  not a second dispatch for `backend/`). It invokes `bookshelf:ddd-book` and
  `bookshelf:implementing-ddd-book`, then reviews `domain/` and `application/` of the touched
  module against them: aggregate boundaries and invariants, value objects, domain events,
  ubiquitous language, repository ports, command/query handler responsibilities, CQRS read-model
  separation. Read-only; it returns findings ranked by severity, each with the book's reasoning.
  `SendMessage` the findings that hold up to the `backend-engineer` as a message of their own,
  and drop the ones that contradict the plan or `backend/CLAUDE.md` (say which in the report).
  You may send step 4 while the reviewer runs, to save wall clock; if you do, tell the backend
  agent its findings will follow and to hold domain/application edits until they arrive. Either
  way, the review's fixes land before step 6's `make fix-violations`, never after it.
- **Relay contract changes verbatim.** When the backend's report changes anything QA was given
  (a field, a problem type, a nullability), `SendMessage` QA the backend's own words, quoted —
  never your summary. A paraphrased delta once sent QA asserting the wrong refusal.

### 4. Backend — infrastructure
- `SendMessage` to the same agent: "Write the **infrastructure** layer to support the domain +
  application you just wrote — controllers + DTOs, repositories + mappers, exception mapper.
  Regenerate the OpenAPI spec if the HTTP surface changed."

### 5. Frontend — UI slice
- Skip this step if step 1 settled that the feature is API-only, and say so in your report.
- **Sync the contract yourself first**: `make sync-api-contract` from the repo root. The backend
  just regenerated `backend/docs/openapi.json` and the frontend generates its client from its
  own copy. Do not delegate — only the root may name both projects.
- One dispatch, no stop in either mode. `Agent(frontend-engineer, run_in_background: false)`:

  > Build the **UI slice** for <scenario names> — <the behaviour and UI scope from the plan>.
  > Before designing markup, read `acceptance-tests/screenplay/ui/<feature>-page.ts` and its
  > companion `<feature>-form.ts` in full, if they exist — every locator QA wrote is commented
  > `ASSUMPTION` about markup that didn't exist yet. Match your accessible names/roles to them
  > where the assumption is reasonable; where you deliberately build something different, say so
  > and why in your report so the orchestrator can reconcile QA's side afterward.
  > The `core/` layer (gateway methods, state) and the `features/` + `ui/` layer (routes, page
  > components, form model, error/empty/loading states, navigation), with co-located specs.
  > Register every new route in `a11y/accessibility.spec.ts`, then run the browser pass on the
  > rendered page if you have a browser tool and a reachable dev backend; if not, say so first
  > and list the states CI's accessibility audits must cover instead. Run your checks in one
  > foreground command and report once. <User notes: …>
- If the frontend's report names a risk only CI can check (a layout that may fail an
  accessibility rule, say), ask the agent to remove the risk before step 6 rather than spend a
  CI round confirming it.

### 6. Guardrails
- **Review before the first round.** Run step 7's code review on the working tree first, and
  route its Critical/Important findings to their owners before any full guardrails round. A
  review after a green round always costs a second round: about 45 minutes of CI each time, which
  happened in seven runs in a row before this ordering.
- Run `make fix-violations` to converge auto-fixable issues, then `make run-guardrails` — the
  local mirror of the ten CI jobs — or, where `CABLAN_HEAVY_CHECKS_IN_CI` is set, the dispatched
  wip-branch CI run `CLAUDE.local.md` describes. **Do not run `make run-acceptance-tests`
  separately**: `run-guardrails` ends with it, and the blended suite is the most expensive thing
  here.
  - **A scoped run may stand in for the full one** (root `CLAUDE.md`, Definition of done). Run
    `make acceptance-scope` to get the floor. If it isn't `all`, add every area the feature
    affects indirectly (a renamed record shown in another area's report, a new audit label), each
    with a one-line reason, and never drop one; then dispatch `ci-scoped.yml` with those `areas`
    and `reasons`. Use the full run when the floor is `all` or you're unsure. List the floor, the
    added areas with reasons and the run link in the final report and the `feat` commit body. For a
    fix loop on one failing scenario, `paths` plus `acceptance-only` gives a quick answer, but such a
    run never counts as done.
  - Scope the fix-ups to what changed: if only `acceptance-tests/` changed, run
    `make -C acceptance-tests fix-lint` instead of the root `make fix-violations` (about
    10 minutes for nothing otherwise); CI's full run still covers the rest.
  - If the backend's Prisma schema or npm dependencies changed this run, run
    `make backend/build` before `fix-violations`: a stale shared image fails
    `generate-swagger` on the old Prisma client.
  - Take a CI run's ID from
    `gh run list --workflow ci.yml --branch <wip> --limit 1 --json databaseId -q '.[0].databaseId'`,
    never from the dispatch URL by hand. `gh run watch` can exit early on a queued run (404) or
    on GitHub API 502s; confirm with `gh run view "$RUN" --json status,conclusion` before
    reading the result.
  - A follow-up run on the same work uses a new wip branch (`wip/<slug>-2`), not a force-push
    of rewritten history to the old one.
- Report the **actual** output; never claim a pass you didn't run.
- **Diagnose an acceptance failure from the raw results, not the log.** The CI log
  shows the assertion; the run's `acceptance-results-<n>` artifacts
  (`gh run download "$RUN" -p 'acceptance-results-*' -D <dir outside the repo>`) hold one JSON file
  per scenario, with its HTTP exchanges, and a screenshot of a failing UI step. To browse them as
  living documentation, render them: `gh workflow run living-documentation.yml -f run-id="$RUN"`. Quote the failing scenario's
  title, its outline row, and the last request and response (or the screenshot's finding) in
  the routed message. Never route from the log's `feature:line` alone: one run routed a scenario
  three times because a line number was mapped to the wrong outline row.
- Route each failure to its owner by `SendMessage` (reuse the `agentId` from that project's step
  2/3/5 dispatch — never open a fresh `Agent` call for a project already dispatched this run,
  per "How this works" above), telling it to invoke `superpowers:systematic-debugging` before
  touching anything — an **automation bug** to `qa-engineer`, a **backend gap** to
  `backend-engineer`, a **UI gap** to `frontend-engineer` — and re-run until clean. The suite is
  blended: some examples drive a real browser at the frontend test stack on 4201, so an
  acceptance failure is as likely to be a UI one as an HTTP one. If the owning agent isn't
  reachable (see "How this works" above), dispatch fresh rather than resuming a dead reference.
- **Before triggering the next full `make run-guardrails` round, have the fixing agent confirm
  its own fix against a targeted, live check** — the specific failing scenario, a direct
  `curl`/API round-trip, a throwaway browser pass — rather than reporting done from a code read
  alone. A full round is the most expensive thing here; spend one confirming a fix that's
  already been verified once, not discovering for the first time whether it worked. Where the
  check is CI-only on this machine (a scenario, an accessibility audit, an integration spec),
  the agent confirms what it can locally and says what only the next round will prove.
- **If one failure survives three routed fixes, stop and report it** with the output, in both
  modes. Three agents taking turns at a wall is not progress. The cap counts failed attempts at
  the **same** failure: a chain of fixes that each landed and uncovered a different failure
  does not count towards it.
- `make down` once green.

### 7. Review and refactor
- The first review — `superpowers:requesting-code-review` on the full diff of every touched
  project — ran at the start of step 6. Here, after the green round, review only what changed
  since then, if anything did. The owning agents already applied their own
  skills — `handbook:screenplay-guideline`, `handbook:oop-guideline` /
  `handbook:architecture-guideline` / `handbook:test-guideline`, `angular-developer` /
  `frontend-design:frontend-design` — so you don't invoke them.
- Apply improving refactors through the owning agent. Re-run `make run-guardrails` **only if
  you changed something** — and apply `superpowers:verification-before-completion`: report only
  what you ran — then `make down`. A new CI dispatch on the same ref cancels the running one, so
  batch everything that needs a round into one dispatch.

### 8. Update docs and CLAUDE.md files
- Invoke `claude-md-management:claude-md-improver` on the root `CLAUDE.md` and the `CLAUDE.md`
  of every project and module the feature touched, so they describe the code as it now is:
  new endpoints, modules, commands, conventions, and anything that turned out to be a trap.
- Keep edits targeted: add what the feature changed or taught, don't rewrite untouched
  sections. Respect the one-way dependency rule — `backend/` and `frontend/` docs never name
  `acceptance-tests/`.
- Also update any other doc the feature made stale (READMEs, living-documentation notes).
- A project or module `CLAUDE.md` may instead be updated by its owning agent, which already
  holds the context: `SendMessage` it, and say outright that it is authorized to edit its
  project's own `CLAUDE.md` in this step (an agent once refused, reading it as outside its remit).

### 9. Run retrospective  *(only with `--retro`)*

Write how the run went to `docs/retros/<YYYY-MM-DD>-<feature>.md`. **If that path already exists,
append `-2`, `-3` — never overwrite.** A second run of the same feature on the same day is usually a
re-run after this file changed, which is exactly the comparison worth keeping; name the run it
supersedes in the metadata table below.

The audience is whoever next edits **this file**, and the subject is these instructions, not the
feature — the diff and the commit message already cover the feature. You are the only witness to the
rest: the diff shows what was built, never what it cost to build.

Because you read this step before step 1, you have known all along that you would be writing it.
Draw on what you actually saw at the time rather than reconstructing a tidy account from the final
state — a plan that was wrong in step 3 and quietly corrected in step 6 leaves no trace in the diff
at all.

#### Run metadata

Open with this table, filled in. It is what makes two retros comparable — a run that hit step 6's
failure cap says something quite different about these instructions depending on what was driving
them.

| Field | Value |
| --- | --- |
| Date | start → end, and the wall-clock span |
| Invoked as | the command verbatim — flags and free-form notes included; `—` for no notes |
| Mode | Normal or Auto |
| Orchestrator model | name and exact ID, e.g. Opus 5 (`claude-opus-5`) |
| Subagent models | per agent, the model and whether it was **inherited or overridden**. The three `.claude/agents/*.md` carry no `model:` frontmatter today, so all three inherit yours — record it anyway; the point of the row is to catch the day that stops being true |
| Claude Code | `claude --version` |
| Branch / commit | the branch and the branch; the SHA does not exist yet (the retro ships inside the `feat` commit), so write `this run's feat commit` and nothing else |
| Feature | the `.feature` path, and how many scenarios it holds |
| Supersedes | the earlier retro this run repeats, or `—` |

Record what you know, not what you can guess. If you passed the `Agent` tool's `model` parameter to
override a subagent, that is the single most load-bearing line on the table.

Record:

- **The shape of the run** — steps run and steps skipped with the reason; the checkpoints you
  stopped at, or what auto mode decided instead.
- **Where the step-1 plan was wrong.** This is the most valuable section. That plan commits three
  agents to endpoints, problem types and a read model before anyone has written a line, so every
  divergence marks a decision the planning step asked you to make too early or with too little.
  Quote what the plan claimed and what turned out to be true.
- **Guardrails.** Each `run-guardrails` round: the check that failed, who you routed it to, whether
  the fix landed. Whether the first pass was green is the single number worth comparing across runs.
- **Friction.** Anything you had to re-explain, a boundary an agent crossed, a dispatch that would
  have gone better worded differently. Name the section of this file each one belongs to — that is
  what makes the retrospective actionable instead of merely true.
- **Cost.** One row per agent and per unattended step, from the figures the `Agent` results and your
  own tool calls give you. A cell you don't have is `—`; do not estimate it.

  | Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
  | --- | --- | --- | --- | --- | --- |
  | qa-engineer | | | | | |
  | backend-engineer | | | | | |
  | frontend-engineer | | | | | |
  | orchestrator (steps 1, 7, 8) | — | — | | | |
  | guardrails (step 6) | — | — | | | |
  | book reviewer (step 3) | | | | | |
  | code reviewer (steps 6–7) | | | | | |

  A skipped agent is a `0 | 0 | — | — | —` row, not a missing one — three of these can be empty and
  that shape is itself the finding. Follow the table with a sentence on which step dominated and
  what the largest **avoidable** cost was.

#### Suggested improvements

Close with these — one per friction item worth acting on. Each gives the observation it comes from,
the section of this file it belongs to, and the **concrete change: proposed wording, not a
description of a direction.** A suggestion the reader has to re-derive before applying is not one.

Keep them below and separate from the record, and do not fold them into the friction items. The
record is what you witnessed; a suggestion is your opinion about it, and the reader has to be able
to reject the second without discarding the first. They are proposals — **do not edit this file as
part of the run.** Applying them is the reader's call.

Two habits to resist. **Don't grade the run.** "It went well" is not evidence, nobody can act on
it, and self-assessment drifts generous in exactly the cases worth catching. **Don't write the
record backwards from the suggestion** — settle what you saw before deciding what you'd change, or
the observations quietly arrange themselves behind the fix you already have in mind. A run that
burned three routed fixes and hit the cap is a better artifact than a clean one; don't smooth it.

The retro ships in the same `feat` commit as the implementation (step 10), so write it **before**
committing and leave it staged with everything else. In auto mode, name the path in your final
report.

### 10. Commit
- `git status` and `git diff` to review what will be committed.
- Make separate Conventional Commits, in this order, each ending with the `Co-Authored-By`
  trailer the session's attribution names (the running model, not a fixed one):
  1. `docs(<feature>): design and plan` — the step-1 files under `docs/superpowers/`, **if not
     already committed** (a brainstorm before the command may have committed them); skip it
     otherwise.
  2. `feat(...)` — the implementation, tests, regenerated artifacts and, with `--retro`, the
     retro file.
  3. `docs(<feature>): update CLAUDE.md files` — step 8's changes (skip if none).
- If any approved `.feature` file was edited after approval, list each edit (scenario and a
  one-line reason) under "Gherkin changed after approval" in the `feat` commit body and in the
  final report.
- Where guardrails ran as a wip-branch CI dispatch, commit on the branch `CLAUDE.local.md`'s
  flow lands on (squash from the wip branch onto `main`). In a background worktree session
  where that flow doesn't apply, `git reset --soft` the temporary wip commit before making these
  commits.
- **Normal mode:** show the messages to the user and commit **only after they confirm**. Do not
  push — that is theirs to do.
- **Auto mode:** commit, then `git push` on whatever branch is checked out, `main` included
  (`-u origin <branch>` if it has no upstream). Report the branch and the commits you pushed.
