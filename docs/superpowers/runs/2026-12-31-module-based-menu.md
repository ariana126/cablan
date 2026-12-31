---
schema: 1
feature: module-based-menu
spec: docs/superpowers/specs/2026-12-31-module-based-menu-design.md
plan: docs/superpowers/plans/2026-12-31-module-based-menu.md
issues: [204]
branches: ["wip/204-module-based-menu","wip/204-module-based-menu-2"]
outcome: landed
started: 2026-12-31T06:28:16.330Z
ended: 2026-12-31T07:40:16.554Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":32,"input_tokens":92,"output_tokens":16616,"cache_read_tokens":4958786,"cache_write_tokens":70619}
  frontend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":35,"input_tokens":92,"output_tokens":49998,"cache_read_tokens":8447965,"cache_write_tokens":257222}
  general-purpose: {"dispatches":3,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":4,"input_tokens":42,"output_tokens":25160,"cache_read_tokens":1751860,"cache_write_tokens":410699}
  qa-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":14,"input_tokens":50,"output_tokens":21850,"cache_read_tokens":2702663,"cache_write_tokens":294297}
ci:
  - {"run":52917261632,"workflow":"CI (scoped)","result":"failure","minutes":5}
  - {"run":52921107855,"workflow":"CI (scoped)","result":"success","minutes":6}
  - {"run":52922764868,"workflow":"CI","result":"success","minutes":18}
fix_rounds: 0
---

# Run: module-based-menu

## Lessons

- No fix rounds, and the full run was green the first time. The red run failed only on the old folder names, as planned.
- The spec listed the names in code and specs, but not the comments that name a menu folder. About twenty in three
  projects went stale, and it took a review to find those in the acceptance suite. For a rename, grep the comments too
  while planning.
- The plan had the acceptance scenarios run locally, which this machine refuses. A scoped CI run with `paths` took 5 to
  6 minutes for each of red and green.
- Taking the access table from the old code before touching the tree made "nobody gains or loses a page" a test. Do the
  same for any regrouping of the menu.

## Notes from the tasks

- Task 1, beyond the plan: the home shortcut check also compares the order of the groups, as the changed rule says they
  follow the menu. The old check sorted them.
- Task 2: the `bar-chart` glyph went, as nothing used it any more.
- Task 2: the drawer's nested rendering has no test, as no real folder is nested. The tree functions are tested with a
  made-up nested folder.
- Task 2: long folder names wrap in the 15rem drawer; «نگهداری پیشگیرانه (PM)» takes three lines on a desktop.
- Left: three backend comments still explain the QC inspector's access by the «گزارشات» folder.
- Documentation changed: the root `CLAUDE.md` and the frontend's `ui/` and `features/finance/` ones.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-31-module-based-menu.md
Branch wip/204-module-based-menu (from origin/main de89e1ec; land with push to origin main). Local main is stale.

## Preflight
| Pair/Task | Checked | Found |
|---|---|---|
| 1 x 2 | share no file; Task 1's labels vs Task 2's tree | agree with the spec table |
| 1 | red run vs this machine | heavy acceptance runs refuse locally |
| 2 | tests vs code; shortcut order per role vs feature | agree; Step 9 acceptance run also refuses locally |
Ruling: acceptance runs (red and green) go to ci-scoped.yml on the wip branch, dispatched by the controller — machine policy — costs a CI round.
Task 1: implemented d7e0200e (qa agent a576b371dd5d40c34), base de89e1ec; review + red CI run 52917261632 pending
Ruling: Task 2 starts while Task 1 is under review — different projects, no shared file — a fix to Task 1 lands after Task 2's commit
Ruling: home shortcut check now also compares group order (beyond the brief) — the changed rule says «به ترتیب آن ها» — none if wrong
Task 1: complete (commits de89e1ec..d7e0200e, review clean)
minor (deferred to the ASSUMPTION follow-up): stale folder names in comments: ui/pm-overview-page.ts:8, daily-pm-schedule-page.ts:5, pm-plans-page.ts:92, pm-dashboard-page.ts:4 («فنی»); ui/follow-ups-page.ts:26, cheques-page.ts:28, customer-accounts-page.ts:6, proformas-page.ts:7, finance/proforma-list.ts:141, finance/receipts-and-credit.ts:1932 («مالی»→«فروش»); ui/receipt-triage-page.ts:23 («خزانه»); home-page-shortcuts.ts:127 rewrap
Task 1 red run 52917261632: failures all on old folder names, as expected
Task 2: implemented c8bbb345 (frontend agent a2a47355215b122fb), base d7e0200e; review + green CI run 52921107855 pending
Ruling: drawer width stays 15rem though long folder names wrap — widening isn't in the spec — a later design tweak
minor (add to Task 2 fix): ui/app-shell/app-shell.ts:46 comment says three categories, one nested
Task 2: complete (commits d7e0200e..c8bbb345, review clean); minors 1,2 + app-shell comment sent to the implementer
minor (deferred): three backend comments (route-roles.spec.ts:383, bom-dashboard.controller.ts:49, standard-bom.controller.ts:440) still say «گزارشات» folder — frontend-only task
Follow-ups e8201d65 (frontend), root CLAUDE.md committed; green run 52921107855 success. QA resumed for comments. origin/main moved to a3981446: rebase needed. Next: final review, run-record, scoped CI, land
QA follow-up done. Rebased onto a3981446 as wip/204-module-based-menu-2 (head 367e17bf; the first wip branch is still on origin, delete both after landing). Floor: all -> full ci.yml after final review (opus agent dispatched)
Final whole-branch review: ready to land, no Critical/Important. One comment fix (pm-dashboard-page.ts:4) sent to QA.
Ruling: no test for the drawer's nested rendering — no nested folder exists — add one if nesting returns
minor (deferred): the drawer's recursive template is untested over nested data
Full CI run 52922764868 on d83cf820 (branch -2) started; partial a11y running locally
Partial a11y (5 routes, both schemes): 10 passed
Full CI run 52922764868: success (accessibility job skipped, off). Main unmoved: landing.
