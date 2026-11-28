# Retro — System Admin correction of a product's composition (issue #136)

| Field | Value |
| --- | --- |
| Date | 2026-11-28, ~16:30 → ~23:30 (+03:30), about 7 h wall clock |
| Invoked as | `/develop-feature acceptance-tests/specs/bom-registration/registring-product.feature --auto --retro Every commit message must contain "Refs #136" and none may use closing keywords.` |
| Mode | Auto |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer, the book reviewer and the code reviewer: all **inherited** (no `model` override passed) |
| Claude Code | 2.1.327 |
| Branch / commit | `worktree-auto-issue-136-65632bf5` (WIP runs on `wip/issue-136`); this run's feat commit |
| Feature | `acceptance-tests/specs/bom-registration/registring-product.feature`, 75 scenarios (≈12 new or changed by this issue) |
| Supersedes | — |

## Shape of the run

- Step 1: design and plan written without stopping (auto). The orchestrator added the approved Gherkin to the feature file *before* invoking the skill (the issue's own instructions), so step 1's "do not edit it" held only from then on.
- UI surface: every new `When` is active-voiced by یاشار, so UI was built; no question.
- Steps 2 and 3 dispatched **in parallel**; the plan pinned the request field names (`replacesId`, `standardWeights[{standardBomId, weight}]`), the problem type and the dialog's accessible names. QA never sends those fields (it drives the browser), so the only shared contract that mattered was the dialog's markup — and it held: the frontend reported no divergence from QA's `ASSUMPTION` locators.
- Step 3 backend: one dispatch "plan and write" (auto). Book review ran **in parallel with** step 4 instead of before it, to save wall clock; its findings were queued to the backend agent mid-round and folded into the same infrastructure round.
- Step 5 frontend: one dispatch after the orchestrator's `make sync-api-contract`.
- Step 6: guardrails via the WIP-branch CI (CLAUDE.local.md). Step 7 review ran while round 2 was in flight.

## Where the step-1 plan was wrong

- **Plan:** "the standard-weight check runs after the guard, before anything is written." **Reality:** `products` cannot read `manufacturing-instructions` (dependencies run the other way), so the check could only live in the downstream propagator, after the product's write, relying on the transaction's rollback. The plan noticed the dependency direction in its backend section but kept the "before anything is written" wording in the design; both reviewers flagged the contradiction and the docs were amended.
- **Plan:** "reuse the existing no-duplicate invariant, or add one if none exists." None existed anywhere; the backend first added it only on the correction path, the book review pushed it into the aggregate's registration and edit too.
- **Missed by the plan:** a kept line plus a replacement of the same line (or two replacements of it) — only the book review caught it; it became a new 400 `product-composition-entry-claimed-twice`.
- **Missed by the plan:** the export's «اختلاف با استاندارد» would show a spurious deviation for older daily BOMs once a material is added; fixed by comparing only the measured pairs.
- **Plan:** "final component order" for the propagator. The backend needed the full layout (`finalComposition`) and a shared `planCompositionChange` so standard and daily BOMs are laid out identically.
- **Not in the plan:** two routes' OpenAPI 400 documents were already lossy (one problem per status); the backend combined them into `oneOf`s.

## Guardrails

| Round | CI run | Result | Routed to | Fix landed |
| --- | --- | --- | --- | --- |
| 1 | 46164071255 | 9/10 green, **acceptance suite green first time**; `lint-accessibility` red — only the new `StandardWeightsDialog` audit | frontend-engineer | yes — a race in the audit (`.last()` resolved before the added row rendered, turning an addition into a replacement); no product code changed |
| 2 | 46171303178 | superseded (cancelled) by round 3 | — | — |
| 3 | 46173322441 | **all 10 green** (after the step-7 review's fixes) | — | — |

First pass green: **no** (one check, in test code the feature itself added).

## Friction

- **The a11y fix could not be confirmed locally** (step 6 asks the fixing agent for a targeted live check): the a11y image would not build on this machine (Chromium download, then apt packages). It was confirmed by reasoning from CI's `accessibility-report` artifact, and by the next CI run. — *Step 6.*
- **Book review in parallel with step 4** meant its findings arrived as a queued message while the agent was mid-round; it worked, but the agent had to re-open domain code it thought finished. — *Step 3.*
- **Background waits are chatty**: each subagent's own `run_in_background` checks produced several "waiting" notifications to the orchestrator. — *How this works.*
- **The orchestrator's shell commands were refused** twice by the worktree guard for compound commands mixing `git` with other commands; plain separate commands work. — *not this file's concern; CLAUDE.local.md.*

## Cost

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 0 | 67 | 297k | 20 min |
| backend-engineer | 1 | 3 | 187 + 173 + 15 | 704k (cumulative) | ~2 h 20 min |
| frontend-engineer | 1 | 1 | 140 + 31 | 417k (cumulative) | ~1 h 35 min |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | ~25 min per CI round |
| book reviewer (step 3) | 1 | 0 | 21 | 126k | 3 min |
| code reviewer (step 7) | 1 | 0 | 40 | 185k | 5 min |

The backend dominated (a new framework port, two propagators, a nullable column swept through every reader). The largest avoidable cost was the third CI round: the step-7 review's small fixes landed after round 2 had started, superseding it.

## Suggested improvements

1. **Observation:** the plan stated a validation order its own dependency rule made impossible. **Section:** Step 1. **Change:** add to the design bullet list: "— for every check the plan places 'before the write', name the module that can perform it given the dependency direction (`backend/CLAUDE.md`, Modules); if only a downstream module can, say the check relies on the transaction's rollback."
2. **Observation:** the book review's findings (two High) changed the infrastructure round's work. **Section:** Step 3, Book review. **Change:** keep "Once the layers are written, dispatch …", and add: "Wait for its findings before step 4's `SendMessage`; running it in parallel with step 4 saves minutes and costs a re-opened domain layer."
3. **Observation:** the step-7 review's fixes forced a CI round that superseded one already running. **Section:** Step 7. **Change:** "Dispatch the step-7 review as soon as step 6's first CI round is dispatched, so its fixes land before the round that is meant to be the last."
