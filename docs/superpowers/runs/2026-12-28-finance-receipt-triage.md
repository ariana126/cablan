---
schema: 1
feature: finance-receipt-triage
spec: docs/superpowers/specs/2026-12-28-finance-receipt-triage-design.md
plan: docs/superpowers/plans/2026-12-28-finance-receipt-triage.md
issues: [190]
branches: ["wip/190-finance-receipt-triage","director/190-05cdac17"]
outcome: landed
started: 2026-12-28T09:36:41.795Z
ended: 2026-12-28T13:26:33.928Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":40,"input_tokens":171,"output_tokens":52936,"cache_read_tokens":16040878,"cache_write_tokens":300387}
  backend-engineer: {"dispatches":3,"models":["claude-opus-5-6"],"active_minutes":116,"input_tokens":230,"output_tokens":196613,"cache_read_tokens":25312694,"cache_write_tokens":2635626}
  frontend-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":53,"input_tokens":90,"output_tokens":97335,"cache_read_tokens":8109049,"cache_write_tokens":708381}
  general-purpose: {"dispatches":8,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":13,"input_tokens":138,"output_tokens":78659,"cache_read_tokens":6827609,"cache_write_tokens":1425659}
  qa-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":34,"input_tokens":72,"output_tokens":58778,"cache_read_tokens":6136718,"cache_write_tokens":520391}
ci:
  - {"run":52293592196,"workflow":"CI (scoped)","result":"failure","minutes":0}
  - {"run":52293711939,"workflow":"CI (scoped)","result":"failure","minutes":10}
  - {"run":52301301219,"workflow":"CI","result":"success","minutes":19}
fix_rounds: 3
---

# Run: finance-receipt-triage

## Lessons

Where the spec or plan was wrong:

- The agreed background broke an older agreed rule: terms of 30 million for a pro-forma of 100 million. The step's
  wording («فقط پیش‌پرداخت») looked right, so neither the design nor any review saw it. Only the first run of the suite did,
  and a question to the business followed.
- The plan seeded every receipt as allocated to sales but not what that writes: an entry in each account's history, which
  agreed tables pin. The pre-flight scan found it.
- The spec's statuses and the code's differed (`receipt-already-set-aside`, 400 or 409).

What the reviews caught and CI would not: a scenario that stayed green for the wrong reason (receipt 410, hidden as pending
and no longer by its date), and two ways for the page to keep a stale version after a write.

What to change:

1. Root `CLAUDE.md`, design checklist: "run the numbers of a new background through the older rules: do the terms add up to
   the final amount?"
2. A scoped CI run with `paths` as soon as the scenarios are on, beside the review, saved a round. When the floor is `all`,
   `areas` alone is refused.
3. The owner's `main` checkout can be ahead of `origin/main`: compare with `origin/main` before landing.

## Notes from the tasks

- Agreed text changed, with the business's consent: in the background of `receipt-triage.feature` the final amount of
  1405090801 is 30000000, not 100000000. With terms of 30 million for 100 million, the older rule on incomplete terms
  creates no obligation, and three scenarios expected one.
- Tasks 1-3: "An old instance still writing after the migration can make an account unreadable", and with it every list
  that loads all accounts. Repair: insert a `to-sales` decision for that receipt.
- Task 4: `hasSalesWrites()` "does not use the entries because `CustomerAccountReader.all()` loads accounts without them.
  My first version did, and would have dropped customers from the list in production while the specs passed."
- Task 5: the writes don't use `writeOnAccount`: an unknown customer is `receipt-not-found`.
- Task 6: "Amounts and the total use Persian digits with «٬», as the sibling pages do". The reason dialog is the account's
  `AccountReasonDialog`; no file of its own.
- Task 6: accessibility was checked with a filtered run of 32 cases on another Chromium than the pinned one, not with
  `make lint-accessibility`.
- Task 7: seeding allocates in `sales-documents.ts`, not in the step `receiptsInNosa`.
- Open, for staging: one decision by hand against the real Nosa, since the one-customer receipts query has never run
  there, and the migration's SQL on a copy of production's data.
- `CLAUDE.md` files changed: the root, `backend/`, `backend/src/modules/finance/`, `backend/src/modules/audit-logging/`,
  `frontend/src/app/features/finance/` and `acceptance-tests/screenplay/finance/`.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-28-finance-receipt-triage.md
Branch wip/190-finance-receipt-triage, base 5e3a85f0.
## Pre-flight
| Pair / task | Checked | Found |
| --- | --- | --- |
| 1 ↔ 2..8 | role, persona, contract | Task 1 spans three projects. R1 |
| 2 ↔ 3 | Task 2's race test needs Task 3's table | R1 |
| 2 ↔ 4 | Task 2 removes what Task 4's readers use | Task 2 keeps readers compiling with `receiptStateOf` |
| 2 ↔ 5 | both name `set-aside-receipt` | delete in 2, new in 5 |
| 2 ↔ spec | `receipt-already-set-aside` is 400 today, spec table says 409 | R2 |
| 2 ↔ 7 | seeding allocates each receipt, so each account gets a history entry; the agreed history tables don't have it | R3 |
| 4 ↔ 6, 5 ↔ 6 | DTO fields dropped / added | main session syncs the contract between |
| 5 ↔ audit | new audit action needs a label | backend in Task 5, label in Task 6 |
| 7 ↔ 8 | one project, one suite | done in one dispatch |
| each task alone | tests against code and files | 3: the old model must stay in the Prisma schema, or the draft migration drops its table |
Ruling R1: dispatches are A = 1 (backend) + 2 + 3; B = 4; C = 5; D = 1 (frontend) + 6; E = 1 (persona) + 7 + 8 — one project per dispatch, as the root CLAUDE.md asks — a larger review each.
Ruling R2: 409 for `receipt-already-set-aside` — the spec is the authority — one status code.
Ruling R3: the account page's history leaves out triage entries (`set-aside`, `to-sales`, legacy `bring-back`) — sales sees only receipts allocated to sales, and the agreed history tables don't list them; the triage page has its own history — a filter to remove.
Ruling R4: bounce look-ups and customer names in `sales-standing` keep reading all receipts; only the receipts counted are filtered — a cheque moved to another customer must still flag `bounced-cheque` on the pro-forma it paid.
Ruling R5: audit action `ReceiptBroughtBack` and its label stay, unwritten — old audit rows have it.
## Tasks
Dispatch A (Tasks 1 backend, 2, 3): complete (commits a8aecf7..efc74cc, review clean)
Task 3: minor (deferred): a rollback of the code after the migration, then a roll-forward, can make accounts used in between unreadable, and so finance's lists (500). Ruling: keep the check, note a repair step in the final report — finance is off in production — a staging repair by hand if it happens.
Task 3: minor: no test loads migrated rows through the aggregate → carried into Task 4's dispatch.
Task 2: minor: `isSalesAction` repeats the triage kinds → carried into Task 4's dispatch.
Dispatch B (Task 4): complete (commits efc74cc..17d1e0f, review clean)
Ruling R6: the account's history keeps sales' own entries about a receipt it used, undid, and the treasurer then set aside — it is sales' own past work and nothing is deleted — one more filter if the business disagrees.
Ruling R7: the accounts list and page may take a customer's name from a pending receipt — only the name shows, for a customer already known — else the name would be empty.
Task 4: minors (leftover set-aside branch in `receiptAmounts`; repeated scans in the cheque and accounts lists) → carried into Task 5's dispatch.
Dispatch C (Task 5): built (17d1e0f..776006a), in review; contract synced; D dispatched from HEAD
Dispatch C (Task 5): complete (commits 17d1e0f..776006a, review clean)
Task 5: minor (deferred): receipt-triage.http.spec.ts:317 "date in another form" case has a trailing space
Task 5: minor (deferred): both GETs of receipt-triage.controller.ts publish a 400 described as a body/write refusal
Report note: every triage write uses the one-customer receipts query, never yet run on real Nosa; one decision must be tried by hand on staging. And the migration SQL is to be checked on a copy of production's data there (spec decision 5).
Dispatch D (Tasks 1 frontend, 6): built (413c957..0e8fdd6), in review; E dispatched
Task 6: minor (deferred): at ~1100px with the menu open, amount and state are off screen until the table is scrolled, while the buttons stay pinned
Task 6: fix round 1/5 dispatched: 2 Important (dialog dismissed in flight; reload dropped while loading) + minors names, navigation comment
Task 6: fix round 1/5 (4 addressed, 0 open; commit 2f77864c)
Dispatch D (Tasks 1 frontend, 6): complete (commits 413c957..0e8fdd6, 2f77864, review clean)
Task 6: minor (deferred): browser Back during a send still closes the reason dialog; rows may be clickable during the dialog's exit animation (the server refuses a stale version); «ردیف N» in a name can renumber
Tasks 7-8: fix round 1/5 dispatched and built (1 Important: receipt 410 before the start date; 3 minors; commit 1b1aaa49)
Tasks 7-8: fix round 1/5 (4 addressed, 0 open; commit 1b1aaa49)
Dispatch E (persona, 7, 8): complete (commits a2b44f8, d8008a9, 1b1aaa4, review clean); CI fix loop pending
CI 52293711939 (fix loop, specs/finance specs/home, on d8008a9): every other gate green, integration included; 232 of 236 scenarios pass. The 4 failures (receipt-triage.feature, those that need the prepayment obligation) have one cause: the agreed background has terms of 30M for a 100M pro-forma, so incomplete terms, which create no obligation (settlement-terms rule, `settlement-terms.feature:194`). Agreed texts contradict each other → ask_critical_question (business). Recommended: final amount 30000000 in that background.
QUESTION OPEN (director, business, issue 190): option 1 = final amount 30000000 in the background of receipt-triage.feature (recommended); option 2 = keep 100M with delivery 1 (1405/10/05, مرحله اول) and terms prepayment 30M + قسط الباقی چک 30 روز پس از فاکتور تحویل 1. When answered: qa-engineer applies the exact text; add the final review's fixes, push, full ci.yml run, run record, land.
Final review (5e3a85f..1b1aaa4): Ready to land; no Critical or Important. Fix wave dispatched to the backend: 3 minors + Task 5's two deferred ones. Other deferred minors may wait.
ANSWER: option 1 (final amount 30000000 in the background). Session restarted; backend fix-wave agent a45acbfd50c395648 was interrupted.
Fix wave 6b7257d3, 67681a5a done; merged origin/main c5de4054; run record step 1 committed; full CI dispatched
Full CI 52301301219 green on 429d4ec7 (accessibility skipped).
