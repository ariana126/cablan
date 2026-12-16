# Retro: temporary product registration (issue #152)

| Field | Value |
| --- | --- |
| Date | 2026-12-16, 12:30 → about 15:15 CET, about 2 h 45 min |
| Invoked as | `/develop-feature acceptance-tests/specs/bom-registration/registring-temporary-product.feature --auto --retro Every commit message must contain "Refs #152" and none may use closing keywords.` |
| Mode | Auto |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-, backend- and frontend-engineer, both reviewers: inherited, no override |
| Claude Code | 2.1.348 |
| Branch / commit | `worktree-auto-issue-152-e6afa13c`, pushed to `main`; this run's feat commit |
| Feature | `registring-temporary-product.feature`, 33 scenarios with outline rows |
| Supersedes | — |

## The shape of the run

All steps ran. QA and the backend's pure layers were dispatched together, the book reviewer alongside the
backend's infrastructure, the frontend after the contract was synced. The code review ran before the first
CI round. Auto mode decided: UI-voiced, so the UI was built; a full CI run, since the scope floor was `all`.

## Where the step-1 plan was wrong

- It named `GET /api/audit-log` for the list; the route is `POST /api/audit-log`, with change lines under
  `GET /api/audit-log/:id/changes`. QA found the real ones.
- "A similar product's name is prefilled without its star" didn't say it holds for the temporary way only.
  QA flagged it; it was settled in the frontend's dispatch.
- It said the unclassified section is selected after saving, as "for any new product". The store selected
  all products for a product without a folder, so this was new behaviour, and it read as existing. The
  frontend agent missed it and the code review caught it.
- It didn't notice that a save with no family defined showed no error at all, an older gap this feature
  makes likelier to be met. QA read it in the form; a failing frontend test confirmed it.
- It gave the new event and the new exception one natural name, `TemporaryProductRegistrationDisabled`. The
  exception was renamed.

The routes, fields, problem types and the aggregate stood unchanged.

## Guardrails

One full round, run 49799193368: all ten checks green on the first pass, the 33 new scenarios included. It
took 81 minutes, nearly all of it the acceptance job.

## Friction

- Nobody had seen the screens when the frontend reported: that agent had no browser tool and no backend to
  reach (step 5). After CI the orchestrator took screenshots with stubbed API answers, from the Chromium in
  the acceptance suite's image. They showed nothing to fix; had they, another 81-minute round would have
  followed.
- The step text and `CLAUDE.local.md` say a CI round takes about 15 and 45 minutes. It took 81 (step 6).
- Grounding for step 1 read far more than it used, whole `CLAUDE.md` files among it.

## Cost

Figures as each agent's last notification gave them. Tokens look cumulative per agent; tool uses and wall
clock don't consistently, so those two are the largest value reported.

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 0 | 46 | 336,342 | 9 min 44 s |
| backend-engineer | 1 | 4 | 60 | 344,308 | 37 min 24 s |
| frontend-engineer | 1 | 1 | 37 | 328,968 | 15 min 4 s |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | 81 min |
| book reviewer (step 3) | 1 | 0 | 13 | 127,663 | 55 s |
| code reviewer (steps 6–7) | 1 | 0 | 43 | 334,334 | 4 min 26 s |

The CI round dominated. The largest avoidable cost was none of the rounds but the order: the screenshots
came after the round they could have invalidated.

## Suggested improvements

1. **From the unseen screens. Step 5, after the frontend's dispatch.** Add: "If the frontend agent had no
   browser pass, take one before step 6: start the frontend alone under a `-i<issue>` project, and
   screenshot each new state with Playwright from the `cablan-acceptance-tests-suite` image
   (`--network host`, API stubbed with `page.route`), at 1280px light and 375px dark."
2. **From the branch selected after saving. Step 1, the "As X already does" item.** Add: "This covers
   phrases like 'as for any new product' too: check that X does it for *this* kind of record, or mark it
   new."
3. **From the audit route. Step 1, the "Existing contract first" item.** Add: "Copy the method and path of
   every existing route the plan names from `backend/docs/openapi.json`."
4. **From the round's length. Step 6, "Review before the first round".** Replace "about 45 minutes of CI
   each time" with "45 to 80 minutes of CI each time".
