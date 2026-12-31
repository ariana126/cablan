---
schema: 1
feature: shift-time-filter-pm-history
spec: docs/superpowers/specs/2026-12-31-shift-time-filter-pm-history-design.md
plan: docs/superpowers/plans/2026-12-31-shift-time-filter-pm-history.md
issues: [209]
branches: ["wip/209-shift-time-filter-pm-history"]
outcome: landed
started: 2026-12-31T19:53:20.754Z
ended: 2026-12-31T21:35:32.847Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":31,"input_tokens":95,"output_tokens":24459,"cache_read_tokens":9941059,"cache_write_tokens":62162}
  backend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":57,"input_tokens":100,"output_tokens":43673,"cache_read_tokens":6093809,"cache_write_tokens":467810}
  frontend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":39,"input_tokens":84,"output_tokens":39666,"cache_read_tokens":7841739,"cache_write_tokens":238268}
  general-purpose: {"dispatches":4,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":4,"input_tokens":58,"output_tokens":28820,"cache_read_tokens":2338135,"cache_write_tokens":511348}
  qa-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":25,"input_tokens":60,"output_tokens":25550,"cache_read_tokens":3651051,"cache_write_tokens":302579}
ci:
  - {"run":53037885919,"workflow":"CI (scoped)","result":"success","minutes":9}
  - {"run":53039644998,"workflow":"CI","result":"success","minutes":19}
fix_rounds: 2
---

# Run: shift-time-filter-pm-history

## Lessons

- **Building the sibling task first made this one short.** The shift DTO, the parser of shifts, `pickTimeFilter()` and the end of a
  range's minute were all reused. Where a series of tasks shares a shape, let the first one name its pieces for the others.
- **A "not in the list" test needs the counterpart that puts the row in.** The required case for the night shift's next due date
  passed whatever the code did, because that occurrence was overdue and never listed.
- The plan pinned a `core/` signature with a type from `ui/`, which reversed the layering and allowed a request the API refuses.
  A pinned signature deserves the same check of layers as code.
- The plan dropped a range with one bound without saying that people lose it. A plan that removes a helper should say which
  behaviour goes with it.
- It was built on top of its sibling's branch while that one's CI ran, then rebased. The tasks touch other folders, so it cost nothing.

## Notes from the tasks

- Task 1: the delete-recording helper read the history with its own GET; it now shares the one read. `AuditLogShift` became `ShiftRef`.
- Task 2: "an unknown shift name on a real date keeps no job but still selects that date's missed due dates", as the spec says.
- Task 2: a bound that a date can't hold is a 400 on its field; a shift's date that doesn't exist matches nothing.
- Task 2: no route could reach `DateRangeStartsAfterEnd` any more, so its mapping went.
- Task 4: "A one-bound free range still works"; its open end is closed at 2000-01-01 or 2100-12-31, as before.
- Task 4, departure: `maintenanceHistory(id, criteria?)` takes `{ shifts } | { from, to }`, declared in `core/`.
- Fix wave: a deletion that finishes while the history is being read now starts a second read. The old page had the same gap.
- Accessibility ran locally: 73 of 73 states of the equipment folder, before the last fixes, which don't change what is rendered.
- `CLAUDE.md` files changed: `backend/src/modules/maintenance/`, `frontend/src/app/ui/`,
  `acceptance-tests/screenplay/maintenance-management/`.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-31-shift-time-filter-pm-history.md
Branch: wip/209-shift-time-filter-pm-history, stacked on wip/208-shift-time-filter-qc at 6a7869d7 while 208's full CI runs; rebased onto main once 208 has landed.

## Pre-flight scan
| Pair / task | Checked | Found |
|---|---|---|
| 1 vs 2 | body `{ shifts?, from?, to? }`, instants, 200 | match; different projects, can run together |
| 2 vs 4 | generated client; both bounds or neither | the page takes one bound today (it closes the open end): ruling 1 |
| 2 vs 208 | `MaintenanceShiftFilterDto`, the stub port in maintenance | on the branch: reuse |
| 1 vs 208 | `parseShiftRefs` in screenplay/common | reuse |
| 2 alone | worked examples by hand against the spec | match; a ref's date may be impossible (`1405/13/40`) and passes the pattern: ruling 2 |
| 4 alone | other callers of `maintenanceHistory` (two delete dialogs) | unfiltered, now a POST with `{}` |
| 2, 4 alone | integration, accessibility | CI only; accessibility locally by the main session |
Ruling: 1. A free range with one bound keeps working on this page, its open end closed at the furthest day as today, instead of `bothBounds` — the page has always allowed it — cost: two constants stay.
Ruling: 2. A date that doesn't exist, or lies outside the dates the module accepts, matches nothing and never fails the request — as `windowsOf` treats an unknown shift — cost: one filter.
Tasks 1 and 2: dispatched together, base 6a7869d7
208 landed as a3cb4742 on main. Task 1: implemented 6a7869d7..a8d560ea (agent a9109be662d79354b)
Task 1: complete (commits 6a7869d7..a8d560ea, review clean); 4 tidiness minors sent back to its agent, qc-api.ts's same repetition included
Rebased onto main a3cb4742 (hashes changed). Task 1 minors fixed. Task 2: implemented (agent ad4d5956b90f09ed9), in review. Task 3: complete, contract synced
Task 4: dispatched, base 0cc8d4f2
Task 2: review: 1 Important (vacuous test of the night shift's due date), 3 minors; fix round 1/5 sent to ad4d5956b90f09ed9
Task 2: fix round 1/5 implemented (22eba010..efea6525, backend only); re-review folded into the final whole-branch review
Task 4: implemented 0cc8d4f2..c646e4ae (agent ae1418c55579eb761); task review folded into the final whole-branch review (one frontend task, small branch)
Early CI (partial): 53037885919
Final review (a3cb4742..c646e4ae): ready to land, 0 Important, 4 minors; efea6525's four fixes verified. All 4 minors sent back.
Ruling: 3. The gateway takes plain criteria declared in core/, not `AppTimeFilter` from ui/ as the plan pins — core/ would depend on ui/, and the type allows a range the API refuses — cost: a type's name.
Early CI result: success
Fix wave: c646e4ae..5551bac7, in scoped re-review. Full CI: 53039644998 on 5551bac7
Fix wave: re-review clean (4 addressed, 0 open)
Full CI 53039644998 green on 5551bac7
