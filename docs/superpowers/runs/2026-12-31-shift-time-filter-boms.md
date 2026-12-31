---
schema: 1
feature: shift-time-filter-boms
spec: docs/superpowers/specs/2026-12-31-shift-time-filter-boms-design.md
plan: docs/superpowers/plans/2026-12-31-shift-time-filter-boms.md
issues: [206]
branches: ["wip/206-shift-time-filter-boms","director/206-207-d547ff0f"]
outcome: landed
started: 2026-12-31T12:38:27.672Z
ended: 2026-12-31T15:16:20.798Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":38,"input_tokens":136,"output_tokens":31836,"cache_read_tokens":9681982,"cache_write_tokens":201231}
  backend-engineer: {"dispatches":2,"models":["claude-sonnet-5-6"],"active_minutes":64,"input_tokens":114,"output_tokens":46351,"cache_read_tokens":7249156,"cache_write_tokens":486283}
  frontend-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":40,"input_tokens":76,"output_tokens":68640,"cache_read_tokens":8873344,"cache_write_tokens":1421461}
  general-purpose: {"dispatches":5,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":6,"input_tokens":62,"output_tokens":40077,"cache_read_tokens":2631940,"cache_write_tokens":747894}
  qa-engineer: {"dispatches":2,"models":["claude-haiku-5-5","claude-sonnet-5-6"],"active_minutes":20,"input_tokens":72,"output_tokens":42279,"cache_read_tokens":5382500,"cache_write_tokens":566276}
ci:
  - {"run":52979693004,"workflow":"CI (scoped)","result":"success","minutes":9}
  - {"run":52983088895,"workflow":"CI","result":"success","minutes":19}
fix_rounds: 0
---

# Run: shift-time-filter-boms

## Lessons

- An example that names a clock time must say in which zone the fixtures register it. The agreed example read Tehran time and the
  fixtures register UTC, so ORD-2004 fell into the other shift. The design's check of examples should cover fixtures.
- A precondition written for one area ("the program has run since …") can be impossible in another's clock. Name how each reused
  precondition works when the feature's background has already moved the clock.
- Lifting one limit exposes the next: keeping selections across ranges broke the dialog's own 31-day opening range and made the
  API's 400-item limit reachable. The spec mentioned neither.
- A wait on a wrongly named progress bar is silently only a pause. The review of another task found it.
- A CI run on the affected areas alone, before the final review, cost 9 minutes and proved the untested parts early. The full
  run then passed at the first try.

## Notes from the tasks

- Task 1: the agreed examples need the list's «تاریخ و زمان ثبت» read as Tehran time (ORD-2004's 16:45 is otherwise
  «شب»), so a hook switches the fixtures for scenarios that filter by shifts. Other scenarios still register in UTC.
- Task 1: the backend refuses a program that starts in the past, so «… اجرا شده باشد» turns the frozen clock back to define it,
  then restores it.
- Task 2: "`route-roles.spec.ts`: its two isolation tests now exempt exactly those three reads." The finance and maintenance
  roles read the shift calendar too, as the spec's "every role" says.
- Task 3: "A `shifts: null` passes `@IsOptional()`. The resolver treats it as absent", as the audit log does; it was a 500 otherwise.
- Task 5: the dialog reopens on the last 31 days of a longer selection, and refuses more than 400 shifts, the API's limit.
- Task 5: the dashboard's «پاک کردن فیلترها» now lifts the time filter too; it used to leave the date range.
- Task 5: `timeFilterCriteria()` is shared with the audit log, and `app-active-filters` has an `inline` input.
- `CLAUDE.md` files changed: the root, `backend/`, `backend/src/modules/{boms,shift-scheduling}/`, `frontend/src/app/ui/`,
  `frontend/src/app/features/bom-dashboard/`, `acceptance-tests/screenplay/{bom-reporting,bom-analyzing,shift-scheduling}/`; also
  the `cablan-design-system` skill.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-31-shift-time-filter-boms.md
Branch: wip/206-shift-time-filter-boms, from origin/main df3e5977 (land by pushing to origin/main).

## Pre-flight scan
| Pair / task | Checked | Found |
|---|---|---|
| 1 vs 5 | page object: «زمان» button, «از روز», «انتخاب‌شده در روزهای دیگر:» | match; the kept selections make extra chips/buttons named like a shift: page object must scope to a date's listbox |
| 2 vs 3 | both backend, different modules | match |
| 2 vs 5 | reads open to every role | match |
| 3 vs 4,5 | `shifts` on three DTOs | match |
| 1 alone | step 2 "ASSUMPTION" locators | dialog already exists: read its template instead |
| 2 alone | calendar tests; existing role-refusal tests | existing http spec loops non-planner roles over reads: must be narrowed to writes |
| 3 alone | step 8 integration tests | refused on this machine: ruling 1 |
| 5 alone | dialog opens on the selection's span; a 32-day selection breaks its own 31-day limit | GAP: ruling 2 |
| 5 alone | accessibility states that drive the band | must be moved, not only stubs added: ruling 3 |
Ruling: 1. Integration and acceptance run in CI only; accessibility is run once locally by the main session with the override — CLAUDE.local.md — cost: later feedback.
Ruling: 2. When the current selection spans more than 31 days, the dialog reopens on the 31 days ending at its last date; the earlier ones are listed in «انتخاب‌شده در روزهای دیگر:» — otherwise it reopens on an invalid range showing nothing — cost: a few lines.
Ruling: 3. Task 5 moves every accessibility state and spec that drives the removed band — lesson of #203.
Task 1: implemented df3e5977..78bcd7df (agent afc7ca5447ba191e8), in review
Ruling: Task 1's two departures accepted for review (Tehran-time fixtures in shift scenarios; clock turned back to define a past program) — agreed examples can't pass otherwise — cost: test plumbing only
Task 2: dispatched, base 78bcd7df
Task 1: complete (commits df3e5977..78bcd7df, review clean)
Task 1: minor (deferred): note in screenplay/bom-analyzing/CLAUDE.md that dashboard fixtures register times as UTC
Task 1: minor (deferred): two over-long comment lines in bom-dashboard-list.ts and bom-report-list.ts
Task 2: implemented 78bcd7df..66d6c4b3 (agent a180ebaa6e86739ad), in review
Ruling: finance and maintenance roles get the calendar reads too — the spec's technical decision says every authenticated role; ADR 0012 says nothing against it; main session updates the root CLAUDE.md line — cost: one role list
Task 3: dispatched, base 66d6c4b3
Task 2: complete (commits 78bcd7df..66d6c4b3, review clean; root CLAUDE.md updated by main session)
Task 2: minor (deferred): role.ts comments (~9, 18-23, 54) still say the maintenance/finance roles reach nothing else
Task 3: implemented 66d6c4b3..6510a431 (agent a078b9a2fd65bcf64), in review; `shifts: null` treated as absent, as the audit log does
Task 4: complete (contract synced and committed)
Task 5: dispatched, base 7df56c73
Task 3: complete (commits 66d6c4b3..6510a431, review clean)
Task 3: minors (shared handler-spec fixtures, comment wrapping, int-spec for exclusive window end) + Task 2's role.ts comments: sent to agent a078b9a2fd65bcf64, to be covered by the final review
Task 3: minors fixed in 625db9a8
Task 5: implemented 625db9a8..c4d4cd6c (agent ab15cc853a89f3a50), in review
Feedback CI run (does not count): 52979693004
Task 5: complete (commits 625db9a8..c4d4cd6c, review clean)
Ruling: over 400 selected shifts the dialog refuses «اعمال» with «حداکثر ۴۰۰ شیفت را می‌توان انتخاب کرد.» — the API's limit became reachable, and the page would show a load error — cost: one sentence of copy
Ruling: the dashboard's «پاک کردن فیلترها» lifts the time filter too — as on /boms, one button clears all — cost: one line
Task 5: minor (deferred): removing a page's time chip drops focus to the body, as every page's chips do
Task 5: minor (deferred): .elsewhere__chip repeats the pill styles of active-filters.scss
Fix wave: QA (afc7ca5447ba191e8) minors sent; frontend (ab15cc853a89f3a50) 400 limit + comment wrapping to send once the a11y run ends
Feedback run 52979693004: all jobs green (paths run, doesn't count). Full a11y stopped at 119 of the suite (too slow): targeted run after the fix
Correction: the full a11y takes ~50 min (119 in 8 min), so it is run in full after the fix
Fix wave done: a030872d (QA), f9d01533 (frontend). Final review + full a11y started at f9d01533
Final review: clean of Critical/Important code findings; 1 minor (two stale comments) being fixed. Deferred: hint «مطابق فیلترها و بازه» kept as the spec says
Full a11y: every state passed, in three parallel parts (first runner to state 549, then 98 and 180), no failure. Full CI 52983088895 green.
