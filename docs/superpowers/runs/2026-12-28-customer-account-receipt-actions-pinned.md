---
schema: 1
feature: customer-account-receipt-actions-pinned
spec: docs/superpowers/specs/2026-12-28-customer-account-receipt-actions-pinned-design.md
plan: docs/superpowers/plans/2026-12-28-customer-account-receipt-actions-pinned.md
issues: [191]
branches: ["wip/191-customer-account-receipt-actions-pinned"]
outcome: landed
started: 2026-12-28T13:28:22.295Z
ended: 2026-12-28T14:10:57.186Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":3,"input_tokens":36,"output_tokens":8052,"cache_read_tokens":1420935,"cache_write_tokens":40976}
  frontend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":30,"input_tokens":64,"output_tokens":23594,"cache_read_tokens":3705998,"cache_write_tokens":172274}
  general-purpose: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":1,"input_tokens":12,"output_tokens":4901,"cache_read_tokens":385126,"cache_write_tokens":100767}
ci:
  - {"run":52310219512,"workflow":"CI (scoped)","result":"success","minutes":10}
fix_rounds: 0
---

# Run: customer-account-receipt-actions-pinned

## Lessons

- The plan was right on the mechanism, but its check list named a set-aside row that the receipt triage feature, landed
  hours earlier, had removed from this page. A plan written beside another feature should be re-read against `main`.
- Only looking at screenshots showed that a pinned column without an edge makes a cut value read as a whole one. Neither
  the unit test nor the acceptance suite can see it. The other pinned tables (`/boms`, the MI list, the QC and PM sheets)
  have no edge either: a shared style could give them one.
- A design that pins a column should measure its width: two buttons side by side cover three columns at 1280px.
- CI caught nothing.

## Notes from the tasks

- Departure from the plan ("add no SCSS"): the browser check showed a value cut flush under the pinned column, with nothing
  marking the cut. As the spec allows, both tables' pinned columns got a start edge (`.cell-pinned`), where the table is
  a table. The phone cards' screenshots are byte-identical to those before.
- "The pinned column is wide (374px of a 990px sheet at 1280px, because a row's two buttons sit side by side). Unscrolled,
  it now covers columns that used to show: «مبلغ», «تخصیص‌یافته», «به اعتبار»." Left as is, since the buttons weren't to
  change. `receipt-triage-page.scss` stacks its buttons for this reason.
- The plan's and spec's set-aside row (`.receipt--aside`) doesn't exist on this page any more, so it wasn't checked.
- Not run: `make lint-accessibility` (CI skips it too). No role or name changed. No screenshot of a table between 40rem and 990px.
- One review served as both the task's and the branch's, as the plan has one task.
- `CLAUDE.md` files changed: none needed.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-28-customer-account-receipt-actions-pinned.md
BASE 67ada84c, branch wip/191-customer-account-receipt-actions-pinned
Pre-flight:
| Task(s) | Checked | Found |
| 1 (only task, no pairs) | test vs code, files, constraints; template lines 362 (receipts, no stickyEnd) and 514 (returns, stickyEnd) | consistent |
Task 1: implementer a02fbbe7192da7ce8, commit 9c52da23
Ruling: add a start edge to the pinned column of both tables — the browser check shows a value cut flush with nothing marking the cut («۴۰۵/۱۰/۰۲»; an amount could lose digits the same way), and the spec leaves that to the builder — if wrong, one CSS rule to delete
Ruling: Review Focus 4 (set-aside row) doesn't apply — no such row or class on this page — if wrong, a muted row's cell is unmuted
Task 1: 51a304e0 adds the edge
Ruling: one review seat covers the task review and the whole-branch review — the plan has one task, so both would read the same small diff — if wrong, one less pair of eyes
Final review: clean, ready to land; minors (deferred): pinned column is wide (375 of 990px), buttons could stack as in receipt-triage-page.scss; plan/spec stale on the set-aside row
Scoped CI 52310219512 (finance) green on f49c8145 (accessibility skipped); origin/main unmoved
