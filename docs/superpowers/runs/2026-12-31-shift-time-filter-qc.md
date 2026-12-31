---
schema: 1
feature: shift-time-filter-qc
spec: docs/superpowers/specs/2026-12-31-shift-time-filter-qc-design.md
plan: docs/superpowers/plans/2026-12-31-shift-time-filter-qc.md
issues: [208]
branches: ["wip/208-shift-time-filter-qc","director/208-209-4f2fff27"]
outcome: landed
started: 2026-12-31T16:28:15.486Z
ended: 2026-12-31T19:53:11.356Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":44,"input_tokens":144,"output_tokens":41174,"cache_read_tokens":10344255,"cache_write_tokens":225691}
  backend-engineer: {"dispatches":3,"models":["claude-sonnet-5-6"],"active_minutes":161,"input_tokens":204,"output_tokens":97684,"cache_read_tokens":12743437,"cache_write_tokens":2000662}
  frontend-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":57,"input_tokens":78,"output_tokens":72322,"cache_read_tokens":9346355,"cache_write_tokens":1336274}
  general-purpose: {"dispatches":7,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":7,"input_tokens":78,"output_tokens":45675,"cache_read_tokens":3140108,"cache_write_tokens":915904}
  qa-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":19,"input_tokens":60,"output_tokens":25122,"cache_read_tokens":4208699,"cache_write_tokens":181917}
ci:
  - {"run":53022007692,"workflow":"CI (scoped)","result":"success","minutes":8}
  - {"run":53028636608,"workflow":"CI","result":"success","minutes":19}
fix_rounds: 2
---

# Run: shift-time-filter-qc

## Lessons

- **"No figure on the page bridges a hole" was a rule, but the plan listed only the figures the API computes.** The inspector's dialog
  subtracted visits in the browser and still showed a 20-hour gap. Only the whole-branch review saw it, since the file was in no
  diff. When a rule covers a page, grep the page's features for every place that computes such a figure, at design time.
- **A half-open window clipped to "now" loses a record made at that instant**, which a frozen test clock always has. Two agreed
  examples needed it. An example whose last event is also the reading time should be checked against the interval's end.
- **"With nothing asked" and "asked for the default" are different requests** when only the first has a fallback. The plan had the
  page send the default explicitly, which would have shown an empty dashboard on a factory without a shift program.
- The dialog and the API disagreed on a range with one bound. A shared control's outputs belong in the plan's contract.
- An accessibility state written but not run was unreachable. Whoever adds a state runs it at once.
- A CI run on two areas before the final review took 8 minutes and proved the SQL and the scenarios early.

## Notes from the tasks

- Task 1: "two agreed scenarios read the dashboard with the clock exactly at the last visit's instant". The backend now counts it;
  no step waits. `parseShiftRefs` is in `screenplay/common/time-filter.ts`, for issue 209.
- Task 3: "The domain can't import `TimeWindow`, so `QcSelection` uses its own `QcStretch`", the same shape.
- Task 4: the shift DTO is `MaintenanceShiftFilterDto`, shared with the PM history; `SHIFT_PRESETS` sits beside the port.
- Task 6: `TimeFilterDialogData.bothBounds` refuses a range with one bound; `pickTimeFilter()` opens the dialog. The audit log and
  the two BOM pages still open it with their own code.
- Task 6: "Free ranges now use the viewer's time zone, as on the other pages with this dialog, not Tehran's."
- The dashboard's closing note no longer says that shifts are left out.
- Fix wave: a field the plan didn't pin, `minutesSinceInspectorsPreviousVisit`, on each visit of the dashboard.
- Accessibility ran locally on the pages that use the dialog. `/shift-programs` failed once on `scrollable-region-focusable`, the
  flake #203 and #207 noted; not touched here.
- `CLAUDE.md` files changed: `backend/`, `backend/src/modules/maintenance/`, `frontend/src/app/ui/`,
  `frontend/src/app/features/qc-executions/`.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-31-shift-time-filter-qc.md
Branch: wip/208-shift-time-filter-qc, from origin/main d3aab5ca (land by pushing to origin/main; the local main checkout is behind).

## Pre-flight scan
| Pair / task | Checked | Found |
|---|---|---|
| 1 vs 4 | bodies, `separateShifts`, preset values | match |
| 1 vs 2 | none shared | can run together (different projects) |
| 2 vs 3,4 | `recentShifts`, `TimeWindow` | match; boms' StubShiftCalendarReader also needs the method |
| 3 vs 4 | `QcSelection`; Task 3 deletes `QcDashboardRange`, which Task 4's handler still uses | GAP: ruling 1 |
| 4 vs 6 | answer's fields | `from` has no value when no stretch is left: ruling 2 |
| 4 vs issue 209 | shift DTO named for QC, 209 wants one shared | ruling 3 |
| 1 alone | clock: background defines a program in the past, then visits, then now | #206's steps already do it; checked by QA |
| 2 alone | worked example by hand (now 07/02 20:00 → شب 07/01, صبح 07/02) | match |
| 3 alone | `lastHours` [now-h, now] against half-open stretches: today's `to` is inclusive | ruling 4 |
| 3, 4 alone | integration tests | ruling 5 |
| 6 alone | accessibility states that drive the old band | moved, not only stubbed; audit run once by the main session |
Ruling: 1. Task 3 adapts the handler minimally so the tree compiles, without the new request forms (Task 4's) — cost: a few throwaway lines.
Ruling: 2. With no stretch, `from` equals `to` — the field stays non-null — cost: one line.
Ruling: 3. The DTO is `MaintenanceShiftFilterDto` in `maintenance/infrastructure/http/shift-filter.dto.ts` from the start, not `QcShiftFilterDto` — 209's spec asks for one shared DTO, and renaming it later changes the contract — cost: a name.
Ruling: 4. `lastHours` is one stretch [now - h, now + 1 ms), `to` = now — the spec says the fallback keeps today's view, whose end is inclusive — cost: 1 ms.
Ruling: 5. Integration, acceptance: CI only. Accessibility: once locally by the main session with the override — CLAUDE.local.md — cost: later feedback.
Ruling: 6. `null` in a request body counts as absent, as the audit log and BOM filters do — `@IsOptional()` passes it — cost: none.
Tasks 1 and 2: dispatched together, base d3aab5ca
Task 1: implemented d3aab5ca..3d62e2d2 (agent ab81157fa5c13b3bd), in review
Ruling: 7. A stretch running now ends at now + 1 ms (to = now), as a free range and lastHours do; QA drops the one-second pause — two agreed scenarios read at the last visit's instant and count it, so the rule, not the test plumbing, should satisfy them — cost: 1 ms, and one plan test's wording.
Task 1: complete (commits d3aab5ca..775e65b9, review clean)
Task 1: minor (deferred): ShiftRef and AuditLogShift are twins (alias them); qc-api.ts readQcExecutionHistory repeats read's steps
Task 2: implemented 775e65b9..208e7fd3 (agent ace9a66a1ea54cacf), in review
Task 3: dispatched, base 208e7fd3
Task 2: complete (commits 775e65b9..208e7fd3, review clean)
Task 2: minors: stub-shift-calendar-reader.ts class comment; Task 4 needs a runtime preset list: make SHIFT_PRESETS an as-const array beside ShiftPreset and derive the type (goes into Task 4's brief)
Task 3: implemented 208e7fd3..73be1ea5 (agent a5edceee6d77824c1), in review; QcDashboardRange left for Task 4
Task 4: dispatched, base 73be1ea5
Task 3: complete (commits 208e7fd3..73be1ea5, review clean); its 4 minors sent to Task 4's agent ad3d01be60ed86ac5
Task 4: implemented 73be1ea5..13d35f8c (agent ad3d01be60ed86ac5), in review
Task 5: complete (contract synced and committed)
Task 6: dispatched, base ad9e7b49
Ruling: 8. The page opens, and clears, by asking nothing (`{}`), not `{ preset: 'previous-day' }` — the server falls back to 24 hours only when nothing is asked, and the plan's Review Focus 3 wants that on a factory without a program — cost: one field in a request, same view otherwise.
Ruling: 9. The dialog lets a free range have one bound, while the dashboard (and 209's search) refuse one: the shared dialog gets a host option that requires both — cost: one input and its message.
Task 4: review clean; minors 1, 2, 4 sent back to the agent. Minor 3 (three stubs of the port: boms, maintenance, audit-logging) deferred to the final review
Task 4: complete (commits 73be1ea5..13d35f8c, 5edf0940; contract synced again)
Task 6: implemented ad9e7b49..66a43cc3 (agent a37468436eebf9640), in review
Ruling: 10. The dashboard's closing note drops «و شیفت‌ها»: «برنامه تولید در آن لحاظ نشده است.» — shifts now decide which gaps count, so the old sentence is untrue — cost: one sentence, reported as a business note.
Note: Task 6's agent ran `down -v` on the default frontend project (stopped dev container, caches only); nothing of value lost.
Task 6: fix round 1/5 dispatched (unreachable a11y state; 5 minors; ruling 10's copy)
Early CI (partial: quality-control, audit-logging): 53022007692, see result
Task 6: fix round 1/5 implemented (66a43cc3..f26f57a1); re-review folded into the final whole-branch review, which gets the findings list
Early CI: 53022007692 green (paths, does not count as done)
Final review: dispatched over d3aab5ca..f26f57a1
Task 6: fix round 1/5 (6 addressed, 0 open; commits 66a43cc3..f26f57a1). Task 6: complete
Final review: 1 Important: the inspector's details dialog subtracts visits in the browser and shows the gap across separate shifts. Fix wave: backend (ad3d01be60ed86ac5), contract, frontend (a37468436eebf9640)
Ruling: 11. The API answers `minutesSinceInspectorsPreviousVisit: number | null` on each visit, measured inside one stretch, and the dialog shows it — the browser can't know the stretches, and the spec says no figure on the page bridges a hole — cost: one response field the plan didn't pin.
Final review triage: ShiftRef/AuditLogShift twins and qc-api's repeated steps left (alias in 209 if touched); three port stubs left
Accessibility (audit log, BOM pages, dialog, shift programs) at f26f57a1: see above
197 of 198 passed; /shift-programs (light) failed on the known scrollable-region-focusable flake of #203 and #207, not touched here
Fix wave: f26f57a1..3764760f, in scoped re-review
Fix wave: re-review clean (qc-dashboard.ts:55 comment still says 'fewer than two': minor, deferred to 209's backend task)
Full CI: 53028636608 on 3764760f
Full CI 53028636608 green on 3764760f; accessibility: 58 of 58 QC states passed at 3764760f
