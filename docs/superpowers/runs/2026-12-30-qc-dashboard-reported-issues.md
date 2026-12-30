---
schema: 1
feature: qc-dashboard-reported-issues
spec: docs/superpowers/specs/2026-12-30-qc-dashboard-reported-issues-design.md
plan: docs/superpowers/plans/2026-12-30-qc-dashboard-reported-issues.md
issues: [202]
branches: ["wip/202-qc-dashboard-reported-issues"]
outcome: landed
started: 2026-12-30T12:35:48.332Z
ended: 2026-12-30T14:00:39.537Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":17,"input_tokens":65,"output_tokens":15598,"cache_read_tokens":6748538,"cache_write_tokens":43479}
  backend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":31,"input_tokens":50,"output_tokens":19547,"cache_read_tokens":2983256,"cache_write_tokens":151478}
  frontend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":22,"input_tokens":56,"output_tokens":28293,"cache_read_tokens":3702403,"cache_write_tokens":179086}
  general-purpose: {"dispatches":4,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":4,"input_tokens":50,"output_tokens":27875,"cache_read_tokens":1887215,"cache_write_tokens":527736}
  qa-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":7,"input_tokens":26,"output_tokens":11499,"cache_read_tokens":1051709,"cache_write_tokens":116763}
ci:
  - {"run":52761779880,"workflow":"CI","result":"success","minutes":20}
fix_rounds: 0
---

# Run: qc-dashboard-reported-issues

## Lessons

- Nothing failed: no fix rounds, and CI was green on the first run. The plan pinned every field, the order of ties and the
  filter rule, and reused the steps of the feature before it.
- The empty message says there is no issue "in this range", also when a filter hides them. Word an empty state for
  the filtered case too while designing.
- The accessibility suite takes 45 minutes here. Running only the pages of the change (`playwright test -g "qc-"`) took
  under 5.

## Notes from the tasks

- Task 2: `sequence` was not added to the rows, though the plan asked for it. Both readers already return them in that
  order, and an existing integration case pins it.
- Task 2: an issue row with null notes makes the dashboard fail, naming the record; the domain rule prevents creating one.
- Task 4, beyond the plan: sorting and paging, after the neighbouring sheets. Times are in Persian digits, as theirs are.
- Task 4: at 360 px the fourth tab takes four or five taps of the pager arrow to reach.
- Documentation changed: the maintenance module's `CLAUDE.md`.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-30-qc-dashboard-reported-issues.md
Branch wip/202-qc-dashboard-reported-issues, base 891ff23e. Issue #202. #201 is on main and reported.

## Preflight
| Pair / task | Produces vs consumes | Found |
|---|---|---|
| T1-T2 | `issues` array on the dashboard response | agree |
| T1-#201 | old-record step, `result` option, qcResultFrom, notes on preconditions | exist |
| T2-T4 | contract through T3 sync | agree |
| T1 self | old-record literal in the pending file | already removed by #201 |
| T1 self | running the feature | CI only on this machine |
| T2 self | tests vs code | agree; `sequence` must reach the handler |
| T4 self | tests vs code | agree |

Ruling: T2 also corrects two backend comments that still say "ticked" (left from #201's final review) — same module — cheap to undo.
Task 1: implemented 0c6eaf2c (agent a5dfc664425debaeb). Under review. Task 2 dispatched, base 0c6eaf2c.
Task 1: complete (0c6eaf2c, approved). Minors for the final fix wave: qc-execution.ts:162 redundant inner loop; qc-dashboard.ts:20 reflow comment. minor (deferred): asAPrecondition's five positional parameters.
Accessibility for #201: see final report of #202; full local run finished.
Task 2: implemented e5aa9728 (agent a2d620e1df2d4f7de), under review. Task 3: complete. Task 4 dispatched, base = the sync commit.
Task 2: complete (e5aa9728, approved). Minors for the final fix wave (agent a2d620e1df2d4f7de): integration case for the tie order; qcDashboardOf JSDoc on input order.
Task 4: implemented 4a5e4b93 (agent a89604d0f0a995b0d), base 93d2be645a199ccb1805499e2fcabe4a9bd71641. Task review and whole-branch review dispatched together.
Task 4: complete (4a5e4b93, approved). Final whole-branch review: ready to merge, no Critical/Important.
Ruling: no fix wave; the open minors are cosmetic or already covered (tie order: production-qc.int-spec.ts:735) — cost if wrong: small cleanups later.
minor (deferred): qc-execution.ts:162 inner loop; qc-dashboard.ts:20 comment width; asAPrecondition's five parameters; qcDashboardOf JSDoc on input order; the sheet spec can't see a lost `white-space: pre-line`; fourth tab takes several taps at 360 px.
For the owner: the empty message says "in this range" also when a filter hides the issues; the copy is agreed.
CI run 52761779880 (8a31ce85): success. Local accessibility: 66 QC tests passed, 8 of them new.
