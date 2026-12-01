# Retro — sample length / per-metre weights (issue #143), run 1 of 3: registring-bom

| Field | Value |
| --- | --- |
| Date | 2026-12-01, ~08:40 → ~12:55 UTC (~4h15m wall clock) |
| Invoked as | `/develop-feature acceptance-tests/specs/bom-registration/registring-bom.feature --auto --retro Every commit message must contain "Refs #143" and none may use closing keywords.` |
| Mode | Auto |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer, the book reviewer: all inherited (no `model` override passed) |
| Claude Code | 2.1.333 |
| Branch / commit | `worktree-auto-issue-143-1362c968`; this run's feat commit |
| Feature | `acceptance-tests/specs/bom-registration/registring-bom.feature` — 9 new/changed scenarios of this issue (54 examples in the file's run) |
| Supersedes | — |

## Shape of the run

- Steps 1–10 all ran. Auto mode: design and plan written without a checkpoint; the UI surface was
  settled as UI (most scenarios are active-voice form actions); backend pure layers planned and
  written in one dispatch.
- The issue changed three feature files; the unattended scheduler asks for one `/develop-feature`
  per file. Because the request shapes are shared, this first run's design deliberately covered the
  whole issue (re-sampling and the edit-details change line included), so the two later runs are
  mostly automation.
- Step 2 and 3 were dispatched in parallel, as the step allows, with the plan pinning
  `sampleLength` and the meaning of `weight` per endpoint.
- Step 3's book review ran as `general-purpose`; 7 findings, all forwarded (one — round-to-zero
  giving a 500 — had already been spotted by the orchestrator from the backend's own report and
  sent before the review returned).
- Step 7's `superpowers:requesting-code-review` was **not** run: after the DDD review and a green
  CI the orchestrator judged it low-yield for the cost. That is a skipped step, not a passed one.
- Guardrails ran on GitHub (`wip/issue-143-sample-length`, per `CLAUDE.local.md`), not locally.

## Where the step-1 plan was wrong

- **"The `/boms` list and the details show «طول نمونه» (a column…)."** Wrong: `reporting-bom.feature`
  pins the list's nine column headers exactly, so the column failed CI. The length now shows only
  in the row's «جزئیات» dialog. The plan was written without checking which Gherkin pins the list's
  shape — the step-1 grounding limit ("at most the root CLAUDE.md and one module's") kept the
  orchestrator from looking.
- **Frontend layout.** The plan added a full-width field; `frontend/CLAUDE.md`'s 1280×720
  «شماره سفارش» in-view rule (an a11y browser check) failed it. The frontend agent had even
  flagged the risk in its first report; it was fixed only after CI confirmed it.
- **"Weights that round to 0" weren't in the plan at all**; the backend surfaced it as an open
  point and it became a new 400 `material-weight-too-small`.
- **Legacy weights with >2 decimals.** The plan said existing scenarios keep their numbers with a
  100 cm default. Not quite: exporting-bom registers a per-metre 0.4237 to test the export's
  rounding, which a 2-decimal-rounded registration can no longer store. Fixed by registering it
  through the legacy test door.
- **The rule's owner.** The plan put sample→per-metre conversion "in the domain", but the first
  backend pass did it in an application helper; the book review caught it.

## Guardrails

| Round | Failed | Routed to | Landed |
| --- | --- | --- | --- |
| CI 1 (run 46635617241) | lint-accessibility (preview spec didn't fill the length; «شماره سفارش» scrolled out) ; acceptance: reporting-bom headers, exporting-bom 0.4237 | frontend (both a11y + column), QA (export precondition) | yes |
| CI 2 (run 46643657503) | — all ten green | — | — |

First pass was not green (2 of 10 jobs red). registring-bom itself passed 54/54 on the first run.

## Friction

- The `wip`-branch flow fit well, but `gh run view --log-failed` from the job temp dir failed
  ("not a git repository"); it must run from the worktree. (`CLAUDE.local.md`, "The flow", step 3.)
- The worktree-isolation guard refused compound shell commands mentioning git (heredoc + `git diff`
  in one call), costing two retries. (Not this file — the session harness.)
- The backend agent spent long stretches "waiting on its own background work", each producing a
  notification without progress; its total wall clock (~2h) dominated the run.
- Docs (step 8) were delegated to the owning agents by `SendMessage` rather than via
  `claude-md-improver`, because they already held the context; this deviated from step 8's wording.

## Cost

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 2 | 88 | ~320k | ~25 min |
| backend-engineer | 1 | 4 | ~196 | ~452k | ~2h05m |
| frontend-engineer | 1 | 3 | ~127 | ~401k | ~55 min |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | 2 CI runs | — | ~35 min each |
| book reviewer (step 3) | 1 | 1 | 12 | ~113k | ~2 min |

The backend dominated; the largest avoidable cost was the CI round spent discovering the list
column and the form height — both knowable from existing Gherkin and `frontend/CLAUDE.md` before
dispatch.

## Suggested improvements

1. *Observation:* the plan added a list column a different feature file pins. *Section:* Step 1.
   *Change:* add after "Get only the grounding the decisions below need": "Before adding a visible
   column, field or line to an existing page, `grep` `acceptance-tests/specs/` for the page's
   pinned header/field lists (they are tables in the Gherkin) — a change another feature pins
   exactly must be placed elsewhere."
2. *Observation:* the frontend agent named a likely a11y-layout failure in its report and nothing
   happened until CI confirmed it. *Section:* Step 5. *Change:* append: "If the frontend report
   names a risk that only CI can check, ask the agent to remove the risk before step 6 rather than
   spend a CI round confirming it."
3. *Observation:* a feature spanning several `.feature` files with shared request shapes.
   *Section:* Arguments and modes. *Change:* add: "When the caller runs this once per feature file
   of one issue, design the whole issue in the first run and say so in the design; later runs
   reuse the design and plan and append a section rather than writing new ones."
