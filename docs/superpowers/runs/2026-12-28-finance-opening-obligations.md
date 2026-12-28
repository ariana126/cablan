---
schema: 1
feature: finance-opening-obligations
spec: docs/superpowers/specs/2026-12-28-finance-opening-obligations-design.md
plan: docs/superpowers/plans/2026-12-28-finance-opening-obligations.md
issues: [193]
branches: ["director/193-323979ef","wip/193-finance-opening-obligations","wip/193-finance-opening-obligations-2"]
outcome: landed
started: 2026-12-28T15:51:47.665Z
ended: 2026-12-28T20:57:20.782Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":29,"input_tokens":159,"output_tokens":34698,"cache_read_tokens":10338225,"cache_write_tokens":201407}
  backend-engineer: {"dispatches":2,"models":["claude-sonnet-5-6"],"active_minutes":150,"input_tokens":216,"output_tokens":131531,"cache_read_tokens":23004426,"cache_write_tokens":4386728}
  frontend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":51,"input_tokens":88,"output_tokens":56796,"cache_read_tokens":11244586,"cache_write_tokens":333711}
  general-purpose: {"dispatches":9,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":10,"input_tokens":124,"output_tokens":68926,"cache_read_tokens":6337396,"cache_write_tokens":1282456}
  qa-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":19,"input_tokens":54,"output_tokens":32761,"cache_read_tokens":4533763,"cache_write_tokens":228623}
ci:
  - {"run":52368244273,"workflow":"CI","result":"cancelled","minutes":1}
  - {"run":52368364453,"workflow":"CI","result":"failure","minutes":18}
  - {"run":52380990685,"workflow":"CI","result":"success","minutes":18}
fix_rounds: 4
---

# Run: finance-opening-obligations

## Lessons

Where the plan was wrong:

- It relied on "every exhaustive switch the compiler flags". Most branches on the source kind were two-way ternaries
  (`=== 'invoice' ? … : <pro-forma>`), which compile and would have read the new kind as a pro-forma. They were listed
  by hand in the briefs and are exhaustive switches now where an opening one can reach them.
- It pinned history lines with a due date and no field that carries it. `openingDueDate` was added while building.

What CI caught that the reviews missed: two older integration specs. One pins a whole obligation body; the other feeds
rows of an old schema to today's mapper. Nobody ran them, as they refuse on this machine. This cost one CI round.

Another CI dispatch was wasted: a container had left a root-owned migration folder, the rebase stopped on it, and the
push and dispatch that followed ran the tree from before the rebase.

What to change:

1. A plan that adds a kind to a union lists the places that compare with the old kinds (grep), not "what the compiler flags".
2. A plan that adds a response field or a child list to an aggregate greps `backend/test/integration/` too.
3. Check that a rebase finished before pushing, and look for root-owned files after generating a migration.

## Notes from the tasks

- Task 1: «The suite was not run»; the red run was reasoned from the code. Its review found one Important issue: the undo
  step's last wait passed on a page whose table was missing.
- Task 2: no departure in pinned names. `SettleableObligation.documentNumber` is now `string | null`. Its review found the
  settlement mapping duplicated; there is one now, `CustomerAccount.activeObligationSettlements()`.
- Task 3: "Contract gap for Task 4": the plan's history lines show a due date that `ObligationRefView` didn't carry, and
  an undone obligation is in no list to look it up from. Added `openingDueDate: string | null`; spec and plan updated.
- Task 4: a field error, not the banner, says what a row lacks (amount 0 included), as in the sibling dialogs; the banner
  holds the server's refusals. "The RED run was a compile failure, not behavioural." The accessibility specs were
  extended but have never run.
- Reverting this code once an opening obligation is settled is unsafe: the old code reads that settlement as having no
  obligation, and the customer list and the sales plan fail.
- `CLAUDE.md` files changed: finance's in `backend/` (now 14.8 of 15 KB: the next addition needs a prune), `frontend/` and
  `acceptance-tests/`.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-28-finance-opening-obligations.md
BASE of branch: b8105a26. Branch: wip/193-finance-opening-obligations (first branch director/193-323979ef)

## Pre-flight
| Pair / task | Checked | Found |
|---|---|---|
| 1-3 | HTTP preconditions vs routes; REFUSALS type vs problem table; `opening: true` rows | same names; clean |
| 1-4 | button, dialog, field labels, «افزودن ردیف», «برگشت تعهد اولیه» vs the dialog's spec | same words; clean |
| 2-3 | `openingTarget`, `openingObligations()`, source `opening` | 2 resolves in the aggregate, 3 in `account-write.ts`; task 2 must compile alone |
| 3-4 | DTO fields and `opening: boolean` through the synced spec | clean; sync between |
| 1 | "write empty" the planned steps file | delete the file instead |
| 2 | "exhaustive switches the compiler flags" | most branches are `=== 'invoice' ? … : proforma` ternaries, which the compiler does NOT flag and which would read an opening one as a pro-forma |
| 3 | "audit-logging's action list if it enumerates them" | audit lines have handlers per event and the same ternary (customer-account-audit-lines.ts:230) |
| 4 | statement row action, role-gated | clean |

Ruling: every `document === 'invoice'`/`'proforma'` branch in finance and audit-logging is checked by hand, listed in the briefs of tasks 2 and 3 — the plan's reliance on the compiler is wrong — costs nothing.
Ruling: the planned steps file is deleted, not emptied — root CLAUDE.md replaces pending steps — costs nothing.
Ruling: the red run of Task 1 is reasoned, not run: heavy checks refuse here.
Task 1: implemented c7571015 (DONE_WITH_CONCERNS: observations only). Agent a460a8aceee51664d. Review pending.
Task 2: in progress, base c7571015
Task 2 agent: acc8b0c86c83d8d18
Task 1 review: 1 Important (undo wait passes on a missing table), 3 minors; all sent to a460a8aceee51664d as fix round 1 (FIX_BASE c7571015, path acceptance-tests/)
Ruling: the Task 1 fix runs beside Task 2 — different projects, commits by explicit path — costs at most an interleaved diff range.
Task 1: fix round 1/5 (4 addressed, 0 open; commits c7571015..2039243d)
Task 1: complete (commits b8105a26..2039243d, review clean). Assumption for Task 4: undo dialog named «برگشت تعهد اولیه»; markup list in task-1-report.md; amount labels of two opening obligations should differ by due date.
Task 2: implemented 978b710c, review pending
Task 2 agent acc8b0c86c83d8d18. Review: 1 Important (duplicate ActiveSettlement mapping), minors (docs, loose CHECK assertion) -> fix round 1 sent, FIX_BASE 978b710c
For Task 3 brief: call openingTarget only on the account loaded inside exclusively().
Task 2: fix round 1/5 (all addressed, 0 open; commits 978b710c..dedf2c84)
Task 2: complete (commits 2039243d..dedf2c84, review clean)
Task 3: in progress, base dedf2c84
Task 3: implemented 21a162ac (agent a7215f330caea5e33), review pending; gap: no due date on the obligation ref
Ruling: ObligationRefView gains a second new required field `openingDueDate: string | null` (ISO date; the opening obligation's due date, null for any other) — spec §4.4 names settlements and history with the due date, the plan pins history lines with it, and an undone one is in no list to look it up from; a new name because the statement/obligation views already have `dueDate` — costs one extra field.
Task 3 review: Approved, 5 minors. Fix round 1 sent to a7215f330caea5e33: openingDueDate + the 5 minors, FIX_BASE 21a162ac
Task 3: fix round 1/5 implemented 76443558, re-review pending. Contract synced in next commit; Task 4 in progress on top of it
Task 3: complete (commits dedf2c84..76443558, review clean). Sync commit 852c37b2.
Task 4: in progress, base 852c37b2, agent a12e7f29b85609000
Task 4: implemented aefc551c, task review and final whole-branch review running
Task 4 review: Approved, 6 minors. Final whole-branch review (aefc551c): no Critical/Important, 6 minors, ready once CI is green.
Fix wave (single): frontend a12e7f29b85609000 (disableClose while sending, same-date names, same-day order, phone card footer, obligation-settled wording, shared CSS, middle-row test); backend a7215f330caea5e33 (route-roles comment); main session: spec and plan mention openingDueDate. FIX_BASE aefc551c
minor (deferred): onSubmit's catch block and reason check repeat account-amount-dialog.ts, the per-dialog pattern of the area
minor (deferred): backend finance CLAUDE.md is 14.8 of 15 KB; the next addition needs a prune
minor (deferred): reverting the code after an opening obligation is settled breaks the customer list and the sales plan (old code reads such a settlement as having no obligation)
Ruling: the undo refusal keeps the spec's bare sentence «این تعهد تسویه شده است…» — spec §4.3 quotes it — costs nothing.
Fix wave done: f22dd315 (backend), b20db2fc (docs), b8e0402d (frontend); re-review running
Task 4: complete (commits 852c37b2..b8e0402d, review clean)
Final review: clean after the one fix wave (f22dd315, b8e0402d). Next: record, rebase on origin/main (hashes change), full CI (floor: all).
Rebased on aaffbe13; CI dispatched on f549fb49
First dispatch 52368244273 cancelled: it ran the tree before the rebase (a root-owned migration folder had stopped it). Continued on wip/193-finance-opening-obligations-2 (old remote branch deleted), full CI dispatched on 75c23426
CI 52368364453: all green but integration: finance-invoice-agreement.int-spec.ts:528 pins the whole obligation body without opening/openingDueDate; finance-receipt-triage-migration.int-spec.ts loads old-schema rows without openingObligations. Tests only. Sent to a7215f330caea5e33.
CI fix 7bcc92e8 (specs only, diff read by the main session, 32/32 on a throwaway database); full CI dispatched again
CI 52380990685 result: success
