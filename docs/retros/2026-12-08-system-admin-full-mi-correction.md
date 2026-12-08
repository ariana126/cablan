# Retro: System Admin's full MI correction (issue #147)

| Field | Value |
| --- | --- |
| Date | 2026-12-08, one afternoon/evening session (exact start/end not recorded) |
| Invoked as | `/develop-feature acceptance-tests/specs/bom-registration/registring-mi.feature --auto --retro Every commit message must contain "Refs #147" and none may use closing keywords.` |
| Mode | Auto |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer, DDD reviewer, code reviewer: all inherited (no `model` override passed) |
| Claude Code | 2.1.339 |
| Branch / commit | `worktree-auto-issue-147-6d8773dc` (CI on `wip/issue-147`); this run's feat commit |
| Feature | `acceptance-tests/specs/bom-registration/registring-mi.feature`, 69 scenarios/examples headers (100 scenarios after outline expansion), 12 new or changed |
| Supersedes | — |

## Shape of the run

Steps 1–10 all ran; none skipped. Auto mode decided: UI-voiced scenarios exist, so the frontend
was built; backend pure layers planned and written in one dispatch. QA (step 2) and backend
(step 3) ran in parallel, relying on the plan's pinned contract. Step 3's book review ran in
parallel with step 4 (infrastructure) rather than before it, to save wall clock; its findings
were queued to the backend agent behind the infrastructure work. Guardrails ran as wip-branch CI
dispatches (`CLAUDE.local.md`), not locally.

## Where the step-1 plan was wrong

- **The preview's order count.** The plan pinned «1 سفارش "ORD-5001"» for the preview scenario.
  QA found that every daily-BOM precondition defines an order of the same number (issue #101), so
  the MI really has three orders. The plan had to gain a rule: the sentence leaves out an order
  already named by a listed daily BOM, while `GET …/dependents` stays factual. The plan never
  asked "what other records do the preconditions create implicitly?".
- **"No standard weight" for a kept removed line.** The design said such a line compares as "no
  standard weight"; the backend already compared it as standard weight 0. Accepted as is.
- **Not foreseen at all:** editing an old daily BOM that still holds a removed line would have
  failed (the edit re-cloned lines from the MI). Backend raised it; decided to keep held lines.
- **Not foreseen at all:** a later replacement *into* a line a daily BOM kept from an earlier
  removal duplicated the line. Found only by the step-7 code review.

## Guardrails

1. Run 48105294082: 9/10 green; acceptance failed on one scenario («تغییر کد MI … به کد تکراری»):
   the MI dialog "not answered". Routed to frontend-engineer, which read the failure screenshot from
   the living-documentation artifact: focus returned to the product picker after the
   confirmation closed, and its open list covered the `mat-error`. Fixed (focus to «کد MI»).
2. Run 48120465570: cancelled by run 3's dispatch (it carried the step-7 review fix as well).
3. Run 48123080224: 10/10 green.

The first pass was not green (one scenario).

## Friction

- Step 3 ("Book review … before step 4") vs. wall clock: running the reviewer in parallel with
  infrastructure worked, but its findings then landed after infrastructure was written, so the
  backend agent touched the same files twice.
- Step 6/7: a step-7 review finding needed a backend change after CI had already started, so one
  CI round was spent and then cancelled.
- The QA agent couldn't run a single scenario on this machine (heavy checks are CI-only), so the
  failing UI interaction surfaced only in the full CI round.

## Cost

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 0 | 104 | 317,682 | 24.7 min |
| backend-engineer | 1 | 3 | 96 + 200 + 9 | 301,364 + 210,291 + 226,742 | 35.8 + 84.4 + 8.7 min |
| frontend-engineer | 1 | 1 | 83 + 27 | 205,448 + 295,045 | 33.0 + 19.5 min |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | 3 CI dispatches (~1 h each for the acceptance job) |
| book reviewer (step 3) | 1 | 0 | 19 | 119,983 | 2.4 min |
| code reviewer (step 7) | 1 | 0 | 35 | 172,847 | 3.7 min |

Backend infrastructure (84 min) dominated. The largest avoidable cost was the CI round spent before the
step-7 review had reported.

## Suggested improvements

1. **Implicit preconditions (step 1).** Add to step 1's design bullets: "- for every count or list a
   `Then` asserts, the records the scenario's preconditions create implicitly (e.g. a daily BOM
   defines its order), so the pinned contract counts what the scenario will actually hold;".
2. **Review before CI (steps 6–7).** In step 6, add: "Before the first CI dispatch, run step 7's
   correctness review on the diff, so a review fix doesn't cost a CI round of its own."
3. **Book review timing (step 3).** Replace "Once the layers are written, dispatch one fresh
   `general-purpose` reviewer" with "Once the layers are written, dispatch the reviewer; you may
   start step 4 in parallel, but tell the backend agent its findings will follow and to keep
   domain/application edits for after them."
