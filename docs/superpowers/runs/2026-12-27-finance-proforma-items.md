---
schema: 1
feature: finance-proforma-items
spec: docs/superpowers/specs/2026-12-27-finance-proforma-items-design.md
plan: docs/superpowers/plans/2026-12-27-finance-proforma-items.md
issues: [189]
branches: ["wip/189-finance-proforma-items"]
outcome: landed
started: 2026-12-27T16:16:57.737Z
ended: 2026-12-27T21:12:44.806Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":28,"input_tokens":146,"output_tokens":37057,"cache_read_tokens":10026786,"cache_write_tokens":274989}
  backend-engineer: {"dispatches":3,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":85,"input_tokens":150,"output_tokens":89145,"cache_read_tokens":9847767,"cache_write_tokens":919759}
  frontend-engineer: {"dispatches":2,"models":["claude-sonnet-5-6"],"active_minutes":24,"input_tokens":64,"output_tokens":31827,"cache_read_tokens":3477114,"cache_write_tokens":247224}
  general-purpose: {"dispatches":8,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":6,"input_tokens":84,"output_tokens":40333,"cache_read_tokens":2392988,"cache_write_tokens":779775}
  qa-engineer: {"dispatches":2,"models":["claude-haiku-5-5","claude-sonnet-5-6"],"active_minutes":8,"input_tokens":50,"output_tokens":18692,"cache_read_tokens":1978374,"cache_write_tokens":194385}
ci:
  - {"run":52145297889,"workflow":"CI (scoped)","result":"success","minutes":10}
  - {"run":52170138980,"workflow":"CI","result":"success","minutes":17}
fix_rounds: 2
---

# Run: finance-proforma-items

## Lessons

Both CI runs passed the first time, so CI caught nothing that the reviews had missed.

Where the spec or plan was wrong:

- The plan had the builder query Nosa, but a build session has no login and the guard keeps it out of the
  owner's checkout. A person had to be asked in the middle of the build.
- The spec called every line with `prtr_TransKind <> 0` an addition or deduction. Only kind 2 is one.
- The plan asked for a comparison with a discounted pro-forma and one with an addition or deduction. Nosa has
  neither, so those columns are untested on real data.
- The plan named a CSS class that the stylesheet's own comment rules out for this table.

What to change:

1. Root `CLAUDE.md`, design checklist: "for work that reads Nosa, the plan says how the build session gets the
   login, or the design finds the columns itself".
2. The full accessibility audit has 637 tests and takes about 45 minutes on this machine. Give it an hour: a
   first run was cut off at 1,700 seconds.
3. `frontend/a11y/accessibility.spec.ts`, "new family dialog, refused without a name": three of its four variants
   failed (the other 634 checks passed). It fails on `main` without this feature too: `chooseOption` clicks an
   option of the list that is still closing. Wait for the first list to close.

## Notes from the tasks

- Task 3: "`kind` is `adjustment` only for `prtr_TransKind = 2`, not for every `prtr_TransKind <> 0`. Kinds 1
  and 3 have goods by Nosa's constraints, so they are answered as `goods`." The spec was amended; the plan's
  Review Focus 1 still says `<> 0`.
- Task 3: "`unitPrice` is `null`, not 0, for a goods line where Nosa holds none."
- Task 3: "The sign of a deduction is unknown. [...] If Nosa stores deductions as positives, both are wrong
  together and still agree." No pro-forma has a discount, a fare or an addition or deduction yet, so none was
  seen with real data.
- Task 3: "Nosa's printed pro-forma or its screen: never compared." Task 6, the check on staging, is open.
- Task 4: "The lines read starts only after the detail read has answered, because the component sits inside the
  loaded page."
- Final review: `table--labelled-title`, which the plan's Task 4 asks for, was dropped. The stylesheet keeps it
  for a first column that is a bare number or code.
- `CLAUDE.md` files changed: `backend/src/modules/finance/infrastructure/nosa/`,
  `frontend/src/app/features/finance/` and `frontend/src/app/ui/`.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-27-finance-proforma-items.md
Branch wip/189-finance-proforma-items, base dd05b082.
## Pre-flight
| Pair / task | Produces vs consumes | Found |
|---|---|---|
| 1-2 | proformaLines, proformaLinesTotal, HeldProformaLine, availability | consistent |
| 1-3 | port; Nosa placeholder replaced in 3 | consistent |
| 2-4 | ProformaLinesView via synced contract | consistent; goods flattened to goodsCode |
| 2-5 | testing doors | consistent |
| 4-5 | table/alert markup | consistent |
| 1 | self | adjustment amount = unitPrice as price; fine |
| 2 | self | ok |
| 3 | self | needs Nosa access from this machine |
| 4 | self | lineMoneyText(0)='-' vs amount column; lint-accessibility refuses here |
| 5 | self | feature run is CI only |
| 6 | self | after staging promotion: director's, not mine |
Ruling: every column but amount and total uses lineMoneyText; amount and total show a real 0 — spec speaks of optional columns only — a 0 amount cell would read '-' instead.
Ruling: plan's order kept (QA last) — plan is agreed — none.
Ruling: accessibility runs locally by the lead at the end — implementer's machine refuses it — late finding.
Ruling: order 1, 2, 4, 5, then 3 — the guard hook refuses the owner's checkout (.env/.tmp hold the Nosa login), and no login was given to this session; not worked around. Before Task 3, ask with ask_critical_question (technical) for the columns or for access. — cost: none, 4 and 5 don't depend on 3.
Task 1: BASE dd05b0828a1bb959d11c6d4b8f53c4329dfd4a80
Task 1: complete (commits dd05b08..8cd2633, review clean)
Task 1: minor (deferred): proforma-line.ts comment states total==final amount as fact (open question for TransKind<>0; by construction equal to our finalAmount, not Nosa's printed)
Task 1: minor (deferred): in-memory priceOf parsing could be one regex; proformaLines repeats proformaByReference's lookup; ProformaLine could be a discriminated union (plan-mandated shape: Ruling keep)
Task 2: BASE 8cd2633e
Task 2: complete (commits 8cd2633..46e04f6, review clean); contract synced in 593936b
Task 2: minor (deferred): recordsInMemory() copied in finance HTTP specs (existing convention); seed DTO's quantity not validated as decimal (500 unlogged on a bad seed)
Task 4: BASE 593936b7
Task 4: complete (commits 593936b..551902c, review clean)
Task 4: minor (deferred, FIX in final wave): toAppLine sits between ProformasGateway's doc comment and the class
Task 4: minor (deferred): totals-footer scss repeats sales-plan-page.scss
TODO lead: lint-accessibility locally with override; browser look at 375px
Task 5: BASE 551902c3
Task 5: complete (commits 551902c..4c9f891, review clean); CI acceptance-only run 52145297889 pending
Task 5: minor (deferred, FIX in final wave): screenplay/finance/proforma-items.ts header doesn't name the plan and its doors
Floor is 'all' -> final run is the full ci.yml
Task 3: BASE 4c9f8917; asking a technical question for Nosa access/columns
Answer (technical): use the read-only login in this worktree's backend/.env for light SELECTs; never print or commit it.
CI acceptance-only run 52145297889: green (3 scenarios).
Task 3: dispatched, BASE 4c9f89174020bd8abde72447fce4aed4023ea4dd; login in backend/.env (gitignored). Remove the i189 stack afterwards.
Task 3: review of 57645fb3: 1 Important (adjustment nulls not enforced). Ruling: kinds 1,3 as goods accepted (spec leaves the meaning to the builder; constraints say they have goods) — amend the spec's '<> 0' lines. unitPrice NULL stays null, accepted.
Task 3: fix round 1/5 dispatched (also type of prtr_TransKind, shared amount fragment, rounding note)
Spec amended: prtr_TransKind = 2 (was <> 0). a11y audit running locally on cablan-frontend-i189.
Task 3: fix round 1/5 (4 addressed, 0 open; commits 57645fb..7484284)
Task 3: complete (commits 4c9f891..7484284, review clean)
Task 6: not this session's (after staging promotion) — goes in the report's notes
Final review of dd05b08..d9cf332: 0 Critical, 0 Important, 5 Minor. Verdict: with fixes.
Ruling: drop table--labelled-title from «اقلام» though the plan names it — the stylesheet reserves it for bare numbers/codes, and a charge would read «کالا …» on a phone — cost if wrong: one class back.
Ruling: in-memory twin's looser blanks/zeros left — test stack only.
Fix wave (one, split by project): toAppLine, labelled-title, fixture comments; acceptance header.
a11y run 1: killed by my 1700s timeout at ~334 tests, no failure; NOT a full pass. Rerun after the fix wave, 3500s.
Final fix wave: ef929666 (header), 99d6cc7d (frontend). Looked at in Chromium at 375px and 1280px: reads right.
minor (deferred): on a phone card a goods code («bdi.cell-id», shared style) sits on the opposite side from the other values; same for every code column.
a11y run 2 (full, 3600s) running in background.
Final fix wave re-review: 4 addressed, 0 open.
Full ci.yml run 52170138980 dispatched on e42b81e4 (floor all). Next: a11y run 2 result, run record step 2 (lessons, issues [189], outcome landed, fix_rounds 1+final wave), squash-land on main, delete wip branch, report_ready.
