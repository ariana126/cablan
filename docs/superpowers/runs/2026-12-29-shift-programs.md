---
schema: 1
feature: shift-programs
spec: docs/superpowers/specs/2026-12-29-shift-programs-design.md
plan: docs/superpowers/plans/2026-12-29-shift-programs.md
issues: [198]
branches: ["wip/198-shift-programs","director/198-d449147c"]
outcome: landed
started: 2026-12-29T19:40:53.955Z
ended: 2026-12-30T00:12:12.728Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":54,"input_tokens":158,"output_tokens":39711,"cache_read_tokens":9391089,"cache_write_tokens":481829}
  backend-engineer: {"dispatches":2,"models":["claude-opus-5-6"],"active_minutes":100,"input_tokens":120,"output_tokens":174714,"cache_read_tokens":10681521,"cache_write_tokens":1182429}
  frontend-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":130,"input_tokens":140,"output_tokens":132072,"cache_read_tokens":11673439,"cache_write_tokens":1187174}
  general-purpose: {"dispatches":8,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":27,"input_tokens":134,"output_tokens":88147,"cache_read_tokens":6650364,"cache_write_tokens":1244747}
  qa-engineer: {"dispatches":2,"models":["claude-opus-5-6"],"active_minutes":23,"input_tokens":58,"output_tokens":66784,"cache_read_tokens":4312868,"cache_write_tokens":460768}
ci:
  - {"run":52618279634,"workflow":"CI (scoped)","result":"failure","minutes":0}
  - {"run":52618397832,"workflow":"CI","result":"failure","minutes":18}
  - {"run":52624260037,"workflow":"CI (scoped)","result":"failure","minutes":0}
  - {"run":52624372586,"workflow":"CI (scoped)","result":"success","minutes":5}
  - {"run":52640642948,"workflow":"CI","result":"cancelled","minutes":1}
  - {"run":52640684720,"workflow":"CI","result":"success","minutes":19}
fix_rounds: 2
---

# Run: shift-programs

## Lessons

- The spec assumed that shift days are always whole. Its own rule 7 lets a program start at the end of any shift, in the middle of a
  day, so dates can hold two shift days and a 24-hour correction would spill into the next one. The worked example only
  started at 06:00. A design about time spans should work through one example that starts off the grid.
- Spec and plan disagreed on two refused attempts: the page can't offer what the plan wanted to try on it. For each «تلاش می کند»
  step, the design should say whether the screen offers the attempt at all.
- Accessible names for repeated things (day groups, row fields, option texts) were not in the plan. Pinning them before the first
  task let the scenarios pass on their first real run.
- CI caught one thing the reviews missed: a new module without its lines in `scripts/acceptance-scope/areas.json`. The backend's
  "new module" checklist could name it. An early full run right after the backend task found it and proved the integration spec.
- A scoped run for a fix loop needs `paths`; with `areas` alone it is refused when the floor is `all`, even with `acceptance-only`.
- The page was only looked at after its review asked for it, and the look found four visual faults. The brief said it wasn't
  required; that was wrong.

## Notes from the tasks

- The rulings A1–A9 and P1–P7 that the ledger cites were a separate brief file. What they settled is in the design, "Settled while
  building": cut days, `day_ends_at`, `startsAt` of a correction, `withoutProgramId`, the date field.
- Task 2: "`ShiftDayCorrection.correct` also takes `dayEndsAt` and `before`; `edit` takes the full details, not a partial."
- Task 3: "`shift-program-already-started` carries `programId`. `startsAt` must have a zone, be on a whole minute and fall in years 2000–2100."
- Task 5: "the empty-footer fix is in the shared `_stacked-table.scss`, so it affects every table that folds into cards." The full
  accessibility run (689 passed) was before the last line of that fix; after it only the 24 audits of this page ran.
- Task 5: "`cablan-frontend-dev` was still on Angular 21, so nothing compiled and I rebuilt it with 22." A checkout older than the
  upgrade needs the image rebuilt.
- Final review fuzzed the domain with 60 random histories: no past hour ever changed its shift.
- `CLAUDE.md` files changed: new `backend/src/modules/shift-scheduling/CLAUDE.md` and `acceptance-tests/screenplay/shift-scheduling/CLAUDE.md`;
  `backend/CLAUDE.md`, audit-logging's and `acceptance-tests/CLAUDE.md` updated. Frontend and root: none needed.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-29-shift-programs.md
Branch: wip/198-shift-programs (started on director/198-d449147c). Base cb3acd97. Stacks: *-i198.
Rulings are in addendum.md (A1–A8, P1–P6), given to every implementer and reviewer.

## Pre-flight
| Pair/task | Produces vs consumes | Finding |
|---|---|---|
| T1–T3 | HTTP contract | :date format unpinned → A6 Gregorian |
| T1–T5 | accessible names | start option text, day/row grouping unpinned → P2–P4 |
| T1–T5 | step 4: page shows every کامرانی refusal vs page offers no ended start / no edit of started program | contradiction → P6 API; spec wins ("read in the alert when the attempt was made in the browser") |
| T1–T5 | view a day a year ahead (no clock step in scenario 1) vs week buttons only | → P1 date field |
| T2–T3 | domain types; correction window 24h vs days cut mid-day (rule 9 "that day only", rule 7) | → A4, A5 |
| T3–T5 | edit lists starts from a calendar incl. the program | → A2, A7 |
| T1–T6 | tags removed only in T6 | consistent |
| T2 self | tie of startsAt, null current with programs | → A1, A3 |
| T3 self | runs integration tests locally | refused on this machine → CI |
| T4 | sync after T3 fix-violations | consistent, may be a no-op |
| T6 self | acceptance locally | CI scoped run instead |
Ruling: one-time inside a one-time resumes the outer one after it (spec's programAt), though rule 6 says "last repeating" — spec pins the function — cheap to change; business note.
Task 1: implemented d2282a46 (agent a99b3c39958e0c0d9), review pending
Task 1: complete (cb3acd97..d2282a46, review clean). 3 Minors deferred to Task 6: (1) edit attempt should send program's own startsAt (A9), drop override + CLAUDE bullet; (2) custom-name wait may match an earlier row (shift-programs-form.ts:52); (3) unused API overlap branch in shift-refusals.ts:59-89.
Task 2: dispatched, agent a248fc35840f0df78, BASE d2282a46
Task 2: implemented fce68c7d. Ruling: concerns confirmed as built (interrupted one-time resumes; later-starting correction wins on overlap).
Task 2: complete (d2282a46..fce68c7d, review clean + fuzz). Minors 1-4 folded into Task 3's brief.
Task 3: dispatched, BASE fce68c7d
Task 3: implemented effe6241 (agent a8c6d0074e0310269), review pending; early CI run for integration tests dispatched
Task 4: contract synced within effe6241 (lint-api-contract clean), no separate commit. Task 5 dispatched BASE effe6241 in parallel with T3's review (contract pinned, separate project).
Task 3: review clean, 5 Minors sent to implementer (one fix commit). Ruling: unchanged first correction = no-op. Early CI run in background (feedback only).
Task 3: complete (fce68c7d..84de9e40)
Early CI 52618397832 on effe6241: integration + all acceptance green; only unit red = scope map lacked shift-scheduling → fixed by main session. 
Task 5: implemented a35dd715 (agent afc764ffce3228fc1), review pending. Task 6 dispatched BASE a35dd715 in parallel. Note: cablan-frontend-dev image rebuilt on Angular 22.
Task 5 round 1: 2 Important (no visual check, own date helpers) + Minors 2,3,4 sent; Minor 1 (number input shows Latin digits) parked: app precedent, PM interval dialogs.
Task 6: implemented 9cb4b7d4 (agent a66a10fe01a85f55d), review + acceptance-only CI pending
Task 6: complete (review clean, 1 Minor: EnterTheShifts indirection, left). Acceptance fix-loop run 52624372586 green (shift-scheduling + audit-logging).
Task 5: fix round 1/5 (5 addressed per implementer; commits 9cb4b7d4..a83ef31a), re-review pending. Final review dispatched in parallel.
Task 5: complete (7b8e7a63..a83ef31a, re-review clean). minor (deferred): _stacked-table.scss:170 empty action cell leaves a gap → display:none.
Final review: ready, 0 Critical, 1 process Important (merge main), 6 Minors. One fix wave to frontend agent: from==to field error, bound jump date, stacked gap.
Ruling: cancelling/moving a future program may lengthen the running shift (rule 8 allows it) — left; business note. Ruling: message for a start not on a shift end stays the spec's. Notes for follow-up task audit-log-shifts: daysBetween throws on impossible dates; port name ShiftCalendarReader collides.
Final fix wave 871ba167: re-review clean. main merged (57b49557), spec amended (b390110f). Full CI on b390110f running.
Full CI green on b390110f.
