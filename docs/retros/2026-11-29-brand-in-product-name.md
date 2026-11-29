# Retro — brand in the product name (issue #142)

| Field | Value |
| --- | --- |
| Date | 2026-11-29 23:39 → 2026-11-30 02:15 (+03:30), ~2 h 35 min |
| Invoked as | `/develop-feature acceptance-tests/specs/bom-registration/brand-in-product-name.feature --auto --retro Every commit message must contain "Refs #142" and none may use closing keywords.` |
| Mode | Auto |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer, book reviewer, code reviewer: all inherited (no `model` override passed) |
| Claude Code | 2.1.327 |
| Branch / commit | `worktree-auto-issue-142-98cc3743`; this run's feat commit |
| Feature | `acceptance-tests/specs/bom-registration/brand-in-product-name.feature`, 8 scenarios |
| Supersedes | — |

## Shape of the run

- **Before step 1**, the orchestrator added the approved Gherkin to the repo: the new feature file,
  and changes to `registring-standard-bom.feature` and `exporting-bom.feature`. Approved
  assumption 5 also removed the brand column and filter from `reporting-bom`,
  `reporting-standard-bom` and `exporting-standard-bom`; their brand filter examples were rewritten
  on «نام محصول», with the same results.
- **Scope.** This run's target feature file is API-only. The run also carried the brand removal
  across every other changed feature, because the two can't be split: the contract loses `brand`
  in one go.
- **Step 1.** The orchestrator wrote the design and the plan itself, with the HTTP contract pinned
  (two test endpoints, every removed field). The UI surface was settled as: the new feature is
  API-only, but the frontend still has removal work.
- **Steps 2 and 3** ran in parallel, as the plan allowed. **Step 3** (auto) was a single backend
  dispatch for all three layers (domain, application, infrastructure). Step 4 was folded into it.
- **The book review** produced one finding the orchestrator acted on: the migration trimmed with
  `btrim` instead of the JS trim set. Dropped findings:
  - no audit entries for the carry-over: the design decided this;
  - order re-pointing across split products: consistent with "another brand is another product";
  - "brand buried in a name": that is the approved model;
  - framework field leak: this predates the change.
- **Step 5.** The orchestrator synced the contract, then the frontend removed the brand.
- **Step 6** ran as a wip-branch CI dispatch, per `CLAUDE.local.md`.
- **Step 7.** The code reviewer found nothing critical. Its "important" item, the rolling deploy
  window, is already settled by the documented Darkube recreate behaviour. The minor items went
  into the design as recorded calls. No code changed, so the guardrails weren't re-run.

## Where the step-1 plan was wrong

- **The plan said:** "QA: keep the audit-log brand-change example stageable" through "whatever
  door already seeds audit entries".
  - **What was true:** no such door existed. The example had been staged by a real brand edit.
  - **What it cost:** a third test endpoint, `POST testing/audit-log/legacy-entries`, which QA asked
    for after its run. The backend added it mid-task. The plan could have caught this by grepping
    how that example is staged.
- **The plan said nothing about** the historical `normalise_persian_digits` migration's
  integration spec, which re-runs SQL that writes `bom.brand`. The backend had to make that spec
  add the columns back temporarily.
- **The plan's star rule** ("taken by another product or folder under the same parent") was
  incomplete. The backend also had to check the deferred `full_name` uniqueness, and to number
  `TMP-B` after folder codes too, or the migration could fail at commit.

## Guardrails

- **Round 1** (CI run 46315615251, on `wip/issue-142`): all ten jobs green. 1013 scenarios passed,
  including 8 of 8 for «انتقال برند به نام محصول».
- **First pass green: yes.**

## Friction

- **Worktree isolation.** It refused compound shell commands that combined `cd` and `git`. Splitting
  them into plain commands was enough. This belongs under "How this works".
- **Step 6 vs `CLAUDE.local.md`.** Step 6 says `make run-guardrails`. On this machine that means a
  wip CI dispatch, and in a background worktree session the "squash onto main" flow doesn't apply.
  The orchestrator used a temporary wip commit, then `git reset --soft`.
- **Scope across feature files.** The skill takes one feature file, but the issue changed six that
  share one contract change. The first run did all of the work, so later invocations on the other
  five files are verification runs.

## Cost

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 0 | 114 | 304,762 | 21.9 min |
| backend-engineer | 1 | 2 | 189 + 37 | 517,038 → 558,463 | 73.1 + 22.3 min |
| frontend-engineer | 1 | 0 | 62 | 162,088 | 19.9 min |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | ~45 min (CI) |
| book reviewer (step 3) | 1 | 0 | 13 | 109,681 | 1.8 min |
| code reviewer (step 7) | 1 | 0 | 28 | 134,856 | 3.5 min |

The backend dominated: a removal touching two modules, two migrations and three test endpoints.
The largest avoidable cost was the mid-run audit endpoint round-trip, which reading the audit
fixture in step 1 would have avoided.

## Suggested improvements

1. **Observation:** the plan assumed a staging door existed for a precondition that a removed field
   used to produce.
   **Section:** step 1. **Change:** add the bullet "For every field or endpoint the feature
   *removes*, grep the acceptance suite's preconditions that use it and name in the plan the door
   that will stage them afterwards. If none exists, plan the test endpoint."
2. **Observation:** a contract change spans several feature files, but the skill takes one.
   **Section:** "Arguments and modes". **Change:** add "When the issue changes several feature
   files around one contract change, run the first invocation over all of them (list them in the
   design's Scenarios) and treat the later invocations as verification runs that only re-check and
   commit what is left."
3. **Observation:** step 6's wording clashed with the local CI-dispatch rule in a background worktree.
   **Section:** step 6. **Change:** add "Where `CLAUDE.local.md` says to verify via a wip CI
   dispatch, push the current tree as a temporary commit to `wip/<slug>`, dispatch, and `git reset
   --soft` back before step 10's commits."
