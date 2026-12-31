---
schema: 1
feature: shift-presets-day-week-month
spec: docs/superpowers/specs/2026-12-31-shift-presets-day-week-month-design.md
plan: docs/superpowers/plans/2026-12-31-shift-presets-day-week-month.md
issues: [207]
branches: ["wip/207-shift-presets-day-week-month"]
outcome: landed
started: 2026-12-31T15:17:39.580Z
ended: 2026-12-31T16:27:14.915Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":23,"input_tokens":63,"output_tokens":15817,"cache_read_tokens":5990897,"cache_write_tokens":55607}
  backend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":23,"input_tokens":48,"output_tokens":16883,"cache_read_tokens":2461498,"cache_write_tokens":130448}
  frontend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":19,"input_tokens":46,"output_tokens":17603,"cache_read_tokens":2295215,"cache_write_tokens":136349}
  general-purpose: {"dispatches":2,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":3,"input_tokens":24,"output_tokens":17774,"cache_read_tokens":722361,"cache_write_tokens":261308}
  qa-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":10,"input_tokens":20,"output_tokens":7728,"cache_read_tokens":745032,"cache_write_tokens":102597}
ci:
  - {"run":52995667369,"workflow":"CI","result":"success","minutes":20}
fix_rounds: 0
---

# Run: shift-presets-day-week-month

## Lessons

- Worked examples with a date, a time and the exact expected shifts left nothing to interpret: every rule was right the first
  time, and neither the reviews nor CI found a wrong result.
- The plan said what to do if the other planned task landed first. That one paragraph made the rename across four pages routine.
- A shared constant for the filter's name meant three pages changed with one line; only specs, page objects and comments followed.
- The accessibility audit takes about 50 minutes in one piece here. In three parts against one
  dev server it took 25.

## Notes from the tasks

- `shift-time-filter-boms` landed first, so the rename covers `/boms` and the BOM dashboard too. QA renamed the shared page object
  in Task 1, instead of the frontend agent in Task 4.
- Tasks 1 and 2 were built at the same time: different projects, and the contract was pinned.
- Task 1: "The brief expects «شیفت قبلی» to fail with 400, but it maps to `previous`, which the old backend accepts."
- Task 2: `shift-scheduling-schemas.ts` needed no change: the enum comes from `RECENT_SHIFTS_PRESETS`. A spec for a program change
  inside the window was added after the review.
- Task 4: `valueLabel` needed no change. The dashboard's scope line keeps its own label «بازهٔ زمانی», with the hamza.
- The full accessibility audit ran locally: 780 of 783 passed. `/shift-programs` failed three times on `scrollable-region-focusable`,
  as #203 noted; this work doesn't touch it, and it passed 16 of 16 alone on an idle machine. Not fixed here.
- `CLAUDE.md` files changed: `frontend/src/app/ui/`. Others: none needed.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-31-shift-presets-day-week-month.md
Branch: wip/207-shift-presets-day-week-month, from origin/main c8f51370 (land by pushing to origin/main).

## Pre-flight scan
| Pair / task | Checked | Found |
|---|---|---|
| 1 vs 2 | preset values | match |
| 2 vs 3,4 | the enum in the generated client | match |
| 1 vs 4 | both plans touch acceptance page objects («فیلتر زمان» button and dialog, on main since #206) | ruling 1 |
| 1 alone | step 5 runs the feature red | refused on this machine: ruling 2 |
| 2 alone | worked examples against the spec's rules, all six recomputed by hand | match |
| 2 alone | step 7 integration tests | ruling 2 |
| 4 alone | file list names only the audit log's specs; /boms and the dashboard host the dialog too | their specs and a11y states follow (plan's Review Focus 5) |
Ruling: 1. QA renames the acceptance page objects in Task 1, not the frontend agent in Task 4 — a plan task belongs to one project — cost: none.
Ruling: 2. Integration and acceptance run in CI only; accessibility runs locally by the main session, in parallel parts — cost: later feedback.
Ruling: 3. Tasks 1 and 2 are built at the same time — different projects, contract pinned — cost: none.
Tasks 1 and 2: dispatched, base c8f51370
Task 1: implemented fe1d7e85 (agent a703d9d71b5b52b82)
Task 2: implemented fe1d7e85..af57b6c2 (agent aa23d66f8f78a03d2); one reviewer for Tasks 1 and 2
Task 3: complete (contract synced and committed)
Task 4: dispatched, base 93c49f0e
Task 1: complete (c8f51370..fe1d7e85, review clean)
Task 1: minor (deferred): two renamed comments run past the wrap width
Task 2: complete (fe1d7e85..af57b6c2, review clean); minor (a program change inside the window has no test) sent to aa23d66f8f78a03d2
Task 2: extra spec case 73c3b489. Task 4: implemented ce302129 (agent a65e047ee0b4a012f). Its review is combined with the final whole-branch review (small branch); full a11y started in three parts at ce302129
Task 4: complete (93c49f0e..ce302129, review clean)
Final review: clean. Minors (deferred): the dashboard's scope line reads «بازهٔ زمانی» with the hamza, the button without; a few comments past the wrap width
Full CI 52995667369 green. Full a11y in three parts: 780 of 783 passed; /shift-programs failed 3 times (scrollable-region-focusable, known since #203, page untouched) and passed 16/16 rerun alone
