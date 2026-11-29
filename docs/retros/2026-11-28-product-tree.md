# Retro: Product tree

| Field | Value |
| --- | --- |
| Date | 2026-11-28 23:05 to 2026-11-29 ~08:15 (+03:30), about 9 h of wall clock (first dispatch 23:29) |
| Invoked as | `/develop-feature specs/bom-registration/product-tree.feature --retro`; no free-form notes |
| Mode | Normal |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer, builder check, book reviewer and code reviewer: all **inherited** (no `model` override passed) |
| Claude Code | 2.1.327 |
| Branch / commit | `main` (WIP runs on `wip/product-tree`); this run's feat commit |
| Feature | `acceptance-tests/specs/bom-registration/product-tree.feature`, 40 scenarios (new), plus a 4-scenario rule appended to `registring-product.feature` |
| Supersedes | — |

## Shape of the run

- **Gherkin.** Before `/develop-feature` there was a separate `/bookshelf:bdd-in-action-book` session with the user. It produced `product-tree.feature` and the similar-product rule. The orchestrator wrote both with the user, so the Gherkin existed before step 1.
- **Step 1.** The design included the brainstorming builder check, run by a subagent. The user answered three questions: the `(2)` suffix only in the carry-over, approach 1, and the code column only in three places. Then the plan. Two checkpoints, both approved.
- **UI surface.** Many `When`s are in the active voice, so the UI was built without asking.
- **Steps 2 and 3** were dispatched in parallel, with the plan's Contract pinning every field name.
  - In the middle of the run QA found that two existing Gherkin files (`reporting-bom`, `exporting-bom`) compare columns exactly. They would break once «کد محصول» was added. The user chose to amend that Gherkin, and the orchestrator edited it.
- **Step 3, pure layers.** The backend's plan came back with five corrections to the step-1 plan. The user approved all five, then the layers were written.
- **Book review.** Seven of its findings were accepted and one was declined: passing a `Siblings` object into the aggregate's methods. The seven went to the backend in the **same message** as the step-4 infrastructure request.
- **Step 5.** The orchestrator ran `make sync-api-contract`, then made one frontend dispatch.
- **Step 6.** Four CI dispatches on `wip/product-tree`, listed below.
- **Step 7.** The code review returned "with fixes": three Important items and eight Minor ones. All three Important items and most of the Minor ones were fixed, then one more CI round.
  - The review also raised writes during a rolling deploy. That question went to the user, who confirmed that Darkube stops the old pod first, so it was dropped.
- **Step 8.** The orchestrator edited the root `CLAUDE.md`, and each agent edited its own project's files.

## Where the step-1 plan was wrong

- **"Delete check in the probe."** The plan put the stricter folder-delete rule (no product below at all) in `ProductFolderDependentsProbe`. That probe answers the edit question, "is anything below in use?", so the backend moved the delete rule into the delete handler.
- **"Per-parent advisory locks."** Not enough. A move or a folder edit changes paths in many places at once, so a tree-wide structure lock was needed, shared or exclusive, taken **before any read**. The book review then added that product delete must also take it. A delete also has to lock its subtree.
- **Plain unique indexes on `full_name`/`full_code`.** A move rewrites many rows in one transaction, so plain uniques would fail midway. They became `DEFERRABLE INITIALLY DEFERRED`. Prisma can't model that, which left a drift trap that is now documented.
- **Contract said non-null `code`/`fullCode`/`productCode`.** Pre-tree products have none until the carry-over runs, and the carry-over integration test needs such rows. All three became nullable, the composite product uniques became partial, and the frontend renders «-».
- **Contract had no full-code problem type.** A full-code clash found at commit was mapped to `product-tree-code-taken`.
- **Folder response DTO classes.** The lint rules reject response classes without validators, so the folder responses use inline schemas.
- **"«کد محصول» immediately after «محصول»".** The plan had it wrong: the column is «نام محصول». It was corrected mid-run after the backend asked.
- **"Refusals through `server-errors.ts`".** Too vague. QA's dialog-answer helper only counts a `role="alert"` or the dialog closing. The frontend showed the 409 as a field `mat-error`, and CI round 2 caught it.
- **"Options «<fullName> — <fullCode>»".** True for the dropdown list, but an existing scenario reads the *chosen value*. That value has to be the full name alone, which needed a new `chosenLabel`. CI round 1 caught it.
- **Missed by the plan: the audit-log UI.** The plan added a record type `ProductFolder` and an action `Moved` on the backend but no frontend task to label them. The code review caught it: the labels rendered blank.
- **Missed by the plan: the standard BOM registration race.** An MI registration could read a product's old full name while a folder edit committed, keeping a stale snapshot. The fix was row locks: `FOR SHARE` on registration, `FOR UPDATE` in the editors before probing. The code review caught it.
- **Missed by the plan: thin audit entries.** Product registration and deletion entries recorded only the product's own name, so two «LEGRAND» products in different folders couldn't be told apart. The code review caught it.

## Guardrails

| Round | CI run | Result | Routed to | Fix landed |
| --- | --- | --- | --- | --- |
| 1 | 46203781063 | 8/10. `lint-accessibility` red: `/products` was 8 px too wide at 375 px. Acceptance red: 12 arity errors, about 10 search-box timeouts, 1 standard BOM form value | QA (arity, wait); frontend (overflow, chosen value, search box check) | yes, all. Arity: a rest-parameter helper has a `Function.length` of 1. Wait: the label covers an empty input, so `isVisible()` never resolves. Overflow: 48 px touch targets. Chosen value: `chosenLabel` |
| 2 | 46208963623 | 9/10; acceptance had 1 scenario red: the similar-product name clash went unanswered | frontend | yes: the refusals moved to the form's alert banner |
| 3 | 46213521078 | **all 10 green** | — | — |
| 4 | 46222339825 | **all 10 green**, after the step-7 review fixes | — | — |

The first pass was not green: 2 of 10 checks were red. No failure needed more than one routed fix.

## Friction

- **`Agent(run_in_background: false)` launched asynchronously anyway**, every time. It made no practical difference, because the orchestrator waited for notifications, but it isn't what *How this works* describes.
- **An agent idled on a background task that had already finished.** The backend agent said "waiting for the `fix-lint` notification" after that run had ended, and it sat idle for about 15 minutes. It only resumed when the orchestrator checked `ps` and nudged it. *How this works* doesn't say how to tell a stalled agent from a busy one.
- **Five structural corrections to the plan arrived only at the step-3 plan-only checkpoint:** locking, deferrable uniques and the delete rule's home. Step 1 had committed three agents to a locking model that was too weak. *Step 1*.
- **The exact-column conflict was found by QA mid-run, not in step 1.** Adding a column to a list that an existing feature pins exactly is predictable from the Gherkin alone. *Step 1*.
- **The book-review fixes and the whole infrastructure layer went in one backend message**, which took about 85 min. Any review-fix regression would have been buried in the infrastructure diff. *Step 3, Book review* and *Step 4*.
- **QA's UI locators reached nodes below the root by searching the tree.** This was an `ASSUMPTION` that held, but the search-box `isVisible()` wait was a known trap already documented in `acceptance-tests/CLAUDE.md`, and it still cost a CI round. *Step 2*.
- **The plan didn't state how the UI reports a refusal.** Field error or alert was left open, and it cost one CI round (round 2). *Step 1*.
- **The orchestrator gave QA a wrong premise.** It said "no CI scenario exercised «مقصد»", but three scenarios had. QA checked the log and declined the change, which was correct. *Step 6*, on confirming against the log before routing.

## Cost

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 5 | 159 | 467k (cumulative) | ~68 min |
| backend-engineer | 1 | 5 + CLAUDE.md | 10 + 90 + 252 + 53 | 683k (cumulative) | ~3 h 20 min |
| frontend-engineer | 1 | 3 + CLAUDE.md | 182 + 25 + 25 + 24 | 592k (cumulative) | ~2 h 2 min |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | ~15–20 min per CI round, 4 rounds |
| builder check (step 1) | 1 | 0 | 10 | 97k | 2 min |
| book reviewer (step 3) | 1 | 0 | 11 | 115k | 2 min |
| code reviewer (step 7) | 1 | 0 | 56 | 235k | 7 min |

The backend dominated: its infrastructure message alone took about 85 minutes. The largest **avoidable** cost was the backend's 15-minute idle wait on a task that had already finished. After that came CI round 2, about 20 min, which a plan that pinned "refusals render as `role="alert"`" would have avoided.

## Suggested improvements

1. **Observation:** the step-1 plan had to be corrected five times on concurrency and constraints, all at the step-3 checkpoint. **Section:** *Step 1*. **Change:** add this bullet to the design's list of expensive decisions:
   > - for any write that changes many rows at once (a fan-out, a move, a bulk rename), the
   >   concurrency model: which locks it takes, in what order, before or after its reads, and which
   >   unique constraints must be deferred to commit.
2. **Observation:** QA, not step 1, found the existing exact-column Gherkin that a new column breaks. **Section:** *Step 1*. **Change:** add:
   > - If the feature adds a field to anything an existing feature displays or exports, `grep` the
   >   other `.feature` files for that screen's or export's column tables and list each exact-match
   >   one in the design, with the proposed amendment, for the user to approve at the checkpoint.
3. **Observation:** round 2 was lost because the plan didn't say whether a refusal is a field error or an alert. **Section:** *Step 1*, the plan bullet. **Change:** append to "each with the exact field names of every new request/response body":
   > …and, for every new problem type, where the UI shows it (field error under which field, or the
   > dialog's `role="alert"` banner).
4. **Observation:** a backend record type and action reached the audit log with no frontend label task. **Section:** *Step 1*. **Change:** add:
   > - A new audit record type or action is a frontend task too (the audit-log label maps), even
   >   when the feature's own UI never shows the audit log.
5. **Observation:** an agent waited on a background task that had already finished, and sat idle unnoticed. **Section:** *How this works*. **Change:** add:
   > - **An agent that reports "waiting on background work" may be stalled.** If no notification
   >   follows within ~10 minutes, check whether that work is still running (`ps`, `docker ps`); if
   >   it isn't, `SendMessage` the agent to re-run it in the foreground and report.
6. **Observation:** review fixes and the whole infrastructure layer went in one message. **Section:** *Step 3, Book review*. **Change:** replace "to fix before step 4" with:
   > …to fix before step 4, as a message of its own; send step 4's message only after it reports
   > the fixes and green unit tests.
