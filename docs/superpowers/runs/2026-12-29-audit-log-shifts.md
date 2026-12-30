---
schema: 1
feature: audit-log-shifts
spec: docs/superpowers/specs/2026-12-29-audit-log-shifts-design.md
plan: docs/superpowers/plans/2026-12-29-audit-log-shifts.md
issues: [199]
branches: ["wip/199-audit-log-shifts","director/199-3a5f7ae3"]
outcome: landed
started: 2026-12-30T05:39:49.351Z
ended: 2026-12-30T07:54:03.531Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":38,"input_tokens":106,"output_tokens":24364,"cache_read_tokens":6190080,"cache_write_tokens":163619}
  backend-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":74,"input_tokens":54,"output_tokens":36605,"cache_read_tokens":2955215,"cache_write_tokens":1459982}
  frontend-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":42,"input_tokens":64,"output_tokens":47209,"cache_read_tokens":5798767,"cache_write_tokens":559663}
  general-purpose: {"dispatches":5,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":5,"input_tokens":60,"output_tokens":36313,"cache_read_tokens":2098408,"cache_write_tokens":582675}
  qa-engineer: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":12,"input_tokens":36,"output_tokens":20316,"cache_read_tokens":2050229,"cache_write_tokens":340817}
ci:
  - {"run":52697438444,"workflow":"CI (scoped)","result":"success","minutes":8}
  - {"run":52704272764,"workflow":"CI","result":"success","minutes":18}
fix_rounds: 1
---

# Run: audit-log-shifts

## Lessons

- The spec was written before its prerequisite was built, and by then the prerequisite had taken the port's name and made
  `daysBetween` throw on impossible dates. The earlier task had left both as notes for this one, which settled them before the
  first dispatch. Leaving such notes in the earlier design is worth repeating.
- «فقط …» in the shared step checks presence only. A plan that reuses an older step for a filter should say what makes it fail
  when the filter is ignored.
- The plan pinned a label («روز شیفت») that broke the design system's naming rule. Labels pinned in a plan should be checked
  against each other for one containing the next.
- A module that starts to need a port bound by another module breaks every integration spec that boots it. The plan should list
  those specs.
- Making the scenarios live right after the backend, before the page, let one partial run prove the integration specs and all
  scenarios early. The last full run then had nothing new to find.

## Notes from the tasks

- Task 1: "The correction goes through shift-programs' `shiftDayWasCorrectedBy`, which now takes optional shifts." The planned steps
  file is deleted, not left empty.
- Task 2: "I also added `ShiftSchedulingModule` to 25 existing specs that boot `AuditLoggingModule`, because its list handler now needs
  the port and they would fail at boot without it."
- Task 2: "I rebuilt the shared image `cablan-backend-dev`. It had multer 2.2.0 against the lockfile's 2.5.0." A checkout older than
  the upgrade needs the image rebuilt.
- Task 2: `filters.shift: null` counts as unfiltered, and `shift: []` is a 400.
- Task 4: the visual check "found four faults, all fixed": lost focus after a retry, messages touching the select, a squeezed
  error banner, digits out of line. `fromJalaliDate` moved to `core/date/calendar-date.ts`.
- Task 4: only the `/audit-log` accessibility checks ran, not the full `lint-accessibility`.
- Deferred: no HTTP spec of `shift: null`; the binding works a day out twice per entry; the dialog's spec imports shift-programs'
  test helpers.
- `CLAUDE.md` files changed: `backend/`, `backend/src/framework/`, audit-logging's, shift-scheduling's and
  `acceptance-tests/screenplay/audit-logging/`. Frontend and root: none needed.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-29-audit-log-shifts.md
Branch: wip/199-audit-log-shifts (from director/199-3a5f7ae3). Base 4e82e728. Stacks: *-i199.

## Pre-flight
| Pair/task | Produces vs consumes | Finding |
|---|---|---|
| T1–T2 | filters.shift / items[].shift {date,name} | consistent |
| T2–T4 | same fields through the generated client | consistent |
| T1–T5 | tags removed only in T5 | consistent |
| T2–#198 | port ShiftCalendarReader vs #198's own application service of that name | collision → R1 |
| T2–#198 | windowsOf uses daysBetween, which throws on impossible dates | → R2 |
| T2 self | two reads (programs, corrections) outside a transaction could straddle a correction | → R3 |
| T1 self | «فقط رویدادهای ردیف» checks presence only, so an ignored filter would pass | → R4 |
| T2, T5 self | integration and acceptance runs are refused locally | → R5, CI |
| T4 self | one date can hold two shift days | select merges the names of all days with that date |
Ruling: R1 #198's internal service is renamed ShiftCalendarLoader; the port keeps the spec's name — two same-named classes invite a wrong injection — cost: a rename.
Ruling: R2 an impossible Jalali date in the filter gives an empty list, as a missing day does — plan Review Focus 3 — cost: a 400 instead is a small change.
Ruling: R3 the binding reads in a snapshot unit of work, as get-shift-days does — cost: none.
Ruling: R4 for this feature's staged table, the rows not listed must be absent too — cost: none, the text says «فقط».
Ruling: R5 integration and acceptance run on GitHub, per CLAUDE.local.md.
Task 1: implemented 92244f61 (agent a052d39bb7a03b4cc), review pending. Task 2 dispatched, BASE 92244f61, in parallel with T1's review (other project).
Task 1: complete (4e82e728..92244f61, review clean)
Task 2: implemented eb3ecde4 (agent a388ac2a61aa4a043), review pending.
Task 3: complete, contract synced (lint clean). Task 4 dispatched on top; Task 5 (tag removal) given to the QA agent now, since it needs only the backend, so that one CI run proves integration specs and scenarios early.
Ruling: the filter's windows and the labels come from two calendar loads (spec, Cost); a correction landing between them can mislabel one response until reload — accepted — cost: small.
Note: shared image cablan-backend-dev rebuilt by Task 2 (it was stale against main's lockfile).
Task 2: complete (92244f61..eb3ecde4, review clean). minor (deferred): no HTTP spec of body→query mapping (shift: null); day worked out twice per entry in the binding.
Task 5: implemented ccd97b88 (one-line tag removal; diff checked by main session: only that line). Early scoped CI on it in progress (feedback only).
Task 5: complete. Scoped run 52697438444 on ccd97b88 green: integration + specs/audit-logging + specs/shift-scheduling.
Task 4: implemented 8305c99c (agent ae3ece0fc89d29504), review pending; final whole-branch review dispatched in parallel.
Task 4: review: 1 Important, plan-mandated (label «روز شیفت» contains the label «شیفت», against the design system's naming rule). Held for the single fix wave with the final review.
Ruling: the day field's label becomes «روز» — the spec names no label, only the plan does, and the design system's rule is binding — cost if wrong: one word.
minor (deferred): shift-filter-dialog.spec.ts imports shift-programs' test helpers.
Final review: ready, 0 Critical/Important, 3 Minors. Fix wave (BASE 8305c99c): label «روز», null wording (backend + gateway), stale design note. Ruling: the time column stays on the viewer's clock (existing convention, shared with the range filter) — cost: none inside Iran.
Fix wave: 95b77247, 49912d62, contract 5d8ebf1f, docs f9bbb885; re-review and full CI 52704272764 running.
Fix wave: complete, re-review clean.
Full CI 52704272764 green on f9bbb885.
