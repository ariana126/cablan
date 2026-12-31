---
schema: 1
feature: shift-time-filter-audit-log
spec: docs/superpowers/specs/2026-12-30-shift-time-filter-audit-log-design.md
plan: docs/superpowers/plans/2026-12-30-shift-time-filter-audit-log.md
issues: [203]
branches: ["wip/203-shift-time-filter-audit-log","director/203-4ffaffe3"]
outcome: landed
started: 2026-12-31T08:33:10.308Z
ended: 2026-12-31T11:12:53.380Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":23,"input_tokens":100,"output_tokens":24521,"cache_read_tokens":5615001,"cache_write_tokens":170509}
  backend-engineer: {"dispatches":5,"models":["claude-sonnet-5-6"],"active_minutes":97,"input_tokens":158,"output_tokens":60006,"cache_read_tokens":7534755,"cache_write_tokens":718761}
  frontend-engineer: {"dispatches":3,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":51,"input_tokens":108,"output_tokens":92776,"cache_read_tokens":10812200,"cache_write_tokens":552591}
  general-purpose: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":4,"input_tokens":18,"output_tokens":16734,"cache_read_tokens":991948,"cache_write_tokens":184893}
  qa-engineer: {"dispatches":2,"models":["claude-sonnet-5-6"],"active_minutes":8,"input_tokens":34,"output_tokens":10870,"cache_read_tokens":1020695,"cache_write_tokens":139307}
ci:
  - {"run":52951568320,"workflow":"CI","result":"success","minutes":19}
fix_rounds: 1
---

# Run: shift-time-filter-audit-log

## Lessons

- The plan's example for «شیفت قبل» at 03:00 contradicted the spec's rule: that night shift is still running then. The
  pre-flight scan found it. Worked examples in a plan should be checked against the rule they illustrate.
- "At most 31 days" was written two ways, one counting both ends and one not. A limit should be given as the first value that
  is refused.
- The plan gave the accessibility spec one vague line, and removing a dialog left 16 of its tests driving it. Only the task
  review noticed, as CI skips that job. A plan that removes a screen or dialog should list the accessibility states to move.
- A limit counted in shift days was first built in calendar dates, which differ across a hole between one-time programs.
- CI found nothing the reviews had missed, in one round.

## Notes from the tasks

- Task 2: "`recentShifts` returns `RecentShift[]`, not framework's `ShiftRef[]`, because lint-architecture forbids the domain
  importing `@framework/application`." The shape is the same.
- Task 2, afterwards: `previous` first reached 7 calendar dates; `ShiftCalendar.daysThrough` now walks 7 shift days.
- Task 3: "I added one decorator beyond the brief, `@IsObject({ each: true })` on `shifts`, because `shifts: [[]]` would
  otherwise pass validation."
- Task 5: "At most 31 days" counts both ends: 31 pass, 32 are refused, as the plan's Review Focus says; the spec's "31 days
  after it" would allow one more.
- Task 5: `AppShiftPreset` and `AppShiftRef` live in the shift-scheduling gateway; pages take `timeFilterChip(filter)`.
- Task 5: "a `mat-chip-listbox` keeps its last tapped value and selects it again when its chips change", so its `value` is bound.
- Task 5: the page was checked in a browser against stubbed endpoints only.
- The full accessibility audit ran locally: 722 of 723 passed. `/shift-programs` at 375px fails about half the time
  (`scrollable-region-focusable`), and does so with the spec from before this work too. Not fixed here.
- `CLAUDE.md` files changed: `frontend/src/app/ui/`. Others: none needed.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-30-shift-time-filter-audit-log.md
Branch: wip/203-shift-time-filter-audit-log, from origin/main 953acc6c (local `main` is stale: land by pushing to origin/main).

## Pre-flight scan
| Pair / task | Checked | Found |
|---|---|---|
| 1 vs 2 | recent-shifts path, presets, {date,name}[] | match |
| 1 vs 3 | filters.shifts | match |
| 2 vs 3 | both touch shift-scheduling; ShiftRef from framework | match; sequential |
| 2,3 vs 4,5 | generated client, `shifts`, `recentShifts` | match |
| 1 alone | grouped steps vs planned steps | generic steps replace the planned ones in the same task: no ambiguity |
| 2 alone | examples vs the spec's rule for `previous` | CONFLICT: see ruling 1 |
| 3 alone | step 7 runs integration tests | refused on this machine: ruling 2 |
| 5 alone | step 10 runs lint-accessibility | off in CI, refused here: ruling 2 |
Ruling: 1. `previous` at 1405/10/17 03:00 on the corrected day is صبح 1405/10/16, not شب — at 03:00 the current shift IS شب 16; spec: latest non-closed segment ending at or before the current one's start — cost if wrong: one test value.
Ruling: 2. Integration and acceptance run in CI only; accessibility is run once locally by the main session with the override after checking disk — CLAUDE.local.md — cost: later feedback.
Task 1: complete (commits 953acc6..eaba8fa, review clean)
Task 1: minor (deferred): preset step does two activities + actor.answer; screenplay/common/task-depending-on.ts would make it one line
Task 1: minor (deferred): recent-shifts.ts imports AuditLogShift from audit-logging; a shared type would invert it
Task 2: implemented eaba8fa..b6c6c3c (agent a68da4f19abcc0826), in review
Ruling: recentShifts returns a domain RecentShift {date,name}, not framework ShiftRef — lint-architecture forbids domain importing @framework/application — costs nothing, same shape
Task 2: complete (commits eaba8fa..b6c6c3c, review clean)
Task 2: minor (deferred): `previous` reaches 7 calendar dates, so a hole between one-time programs can hide a shift within 7 shift days
Task 2: minor (deferred): preset list written three times; one `as const` would do
Task 2: minor (deferred): no test of `previous` with two shift days on one date
Task 3: dispatched (agent a0761e36cc33f8ad8), base b6c6c3c
Task 3: implemented b6c6c3c..edb8584, in review (reviewer ad116abd793d06cf9)
Task 4: complete (contract synced and committed)
Ruling (Task 5): a free range with neither bound is refused with an alert, as no chips is in shift mode — an empty range filters nothing — cost: one line
Ruling (Task 5): reopening on a shifts filter shows its first to last date with its chips selected; applying from there drops the preset — spec silent — cost: small
Task 3: complete (commits b6c6c3c..edb8584, review clean)
Task 5: dispatched (agent a5e12631d88d6609a), base 0b24acc8
Task 2: minors fixed in 352fbfd3 (daysThrough, one preset list, tests); reviewed by main session + final review
Task 5: implemented 352fbfd..35b43f4, in review
Task 5: review round 1: 1 Important (16 a11y tests drive the deleted dialog), 5 minors; all sent to implementer. FIX_BASE 35b43f40
Task 5: fix round 1/5 done at 11720d04; scoped re-review + final whole-branch review dispatched
Task 5: complete (commits 0b24acc..11720d0, re-review clean)
Final review: clean, 1 minor (deferred): the no-shifts notice can show twice (days + preset) when no program exists
