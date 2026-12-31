# Presets «روز قبلی», «هفته قبلی», «ماه قبلی» and the name «بازه زمانی» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the time filter's presets «امروز», «۷ روز گذشته», «۳۰ روز گذشته» by «روز قبلی», «هفته قبلی», «ماه قبلی»,
rename «شیفت قبل» to «شیفت قبلی», and rename the filter «زمان» to «بازه زمانی», for every page that hosts #203's dialog.

**Architecture:** shift-scheduling's pure `recentShifts(calendar, preset, now)` gets three new cases and loses three;
`GET shift-calendar/recent-shifts?preset=` takes the new enum. After `make sync-api-contract`, the frontend's
`AppShiftPreset`, `SHIFT_PRESET_LABELS`, `TIME_FILTER_FIELD` and the dialog's button list follow. The audit log is the
only host today, tested over HTTP.

**Tech Stack:** NestJS + CQRS, Angular 22 zoneless + Material + Signal Forms, Cucumber + Serenity/JS Screenplay.

**Spec:** [docs/superpowers/specs/2026-12-31-shift-presets-day-week-month-design.md](../specs/2026-12-31-shift-presets-day-week-month-design.md)

**Must be finished first: #203** (`shift-time-filter-audit-log`). Start only once it is on `main`: this plan changes its
`recentShifts`, `GET shift-calendar/recent-shifts`, `TimeFilterDialog`, `time-filter.ts` and `audit-log-shifts.feature`.

## Global Constraints

- The text of `.feature` files is agreed: no agent changes it.
- Presets are resolved by the server (`Clock`, never `new Date()`); never in the browser.
- Preset values (exact): `current`, `previous`, `previous-day`, `previous-week`, `previous-month`. `today`,
  `last-7-days`, `last-30-days` are removed everywhere (backend, client, acceptance helpers).
- Copy (exact): button and chip «بازه زمانی» (chip «بازه زمانی: …»), dialog heading «فیلتر بازه زمانی», toggle
  aria-label «نوع فیلتر بازه زمانی», presets in this order «شیفت جاری», «شیفت قبلی», «روز قبلی», «هفته قبلی», «ماه قبلی».
- The API client is refreshed only by `make sync-api-contract` (main session).
- Persian and RTL, logical CSS only, design tokens, phones at 360–390px, AXE + WCAG AA.

## The contract

- **Changed:** `GET /api/shift-calendar/recent-shifts?preset=` → enum
  `current | previous | previous-day | previous-week | previous-month`; any other value (incl. `today`) → 400
  `validation-error`. Response unchanged (`{ date: string; name: string }[]`). Roles unchanged.

## Review Focus

1. **«روز قبلی» at a closed hour** (the running segment is «تعطیل»): the cut is that closed stretch's start, and the
   answer is the day of work before it — not `[]`.
2. **«روز قبلی» after a shutdown longer than 31 shift days, or right after the first program started:** returns the work
   it found (possibly `[]`), never throws or loops.
3. **«هفته قبلی» while an evening shift runs** (cut 18:00): the window starts 18:00 seven days earlier; the morning shift
   of that first day is out, its night shift in.
4. **A chip restored from an old saved filter** with a removed preset value can't exist (filters aren't persisted), but
   the TypeScript `Record<AppShiftPreset, string>` must not keep the old keys.
5. **`shift-time-filter-boms` landing before this task:** `/boms` and the BOM dashboard must also read «بازه زمانی»
   (their page objects and specs find the button by name).

---

### Task 1 (qa-engineer): acceptance automation (red)

**Files:**
- Modify: `acceptance-tests/specs/audit-logging/audit-log-shifts.feature`
- Modify: `acceptance-tests/screenplay/shift-scheduling/recent-shifts.ts`

There is no `*.planned.steps.ts` for this task: every step of the three blocks is already defined in
`acceptance-tests/step-definitions/audit-logging/audit-log-shifts.steps.ts`.

**Interfaces:**
- Produces: `type RecentShiftsPreset = 'current' | 'previous' | 'previous-day' | 'previous-week' | 'previous-month'`
  and `recentShiftsPresetNamed(label)` for «شیفت جاری», «شیفت قبلی», «روز قبلی», «هفته قبلی», «ماه قبلی» only.

- [ ] **Step 1:** Read `acceptance-tests/CLAUDE.md` and the audit-logging screenplay `CLAUDE.md` if any; invoke
  `handbook:screenplay-guideline`.
- [ ] **Step 2:** In `audit-log-shifts.feature`, remove the old rule «بازه آماده «شیفت جاری» از شروع شیفت در جریان تا اکنون
  و «شیفت قبل» شیفتی است که پیش از آن تمام شده» with its outline (it is replaced), and remove only the tags
  `@planned @task-shift-presets-day-week-month` from the three rules of this task. Change no other text.
- [ ] **Step 3:** Update `PRESET_BY_LABEL` and `RecentShiftsPreset` in `recent-shifts.ts` to the five labels above.
- [ ] **Step 4:** `make acceptance-tests/check-steps`. Expected: no undefined or ambiguous step. `make lint`, `make
  typecheck` in `acceptance-tests/`. Expected: clean.
- [ ] **Step 5:** Run the audit-logging feature against the current backend. Expected: the «روز قبلی», «هفته قبلی»,
  «ماه قبلی» and «شیفت قبلی» rows FAIL with 400 (unknown preset); «شیفت جاری» passes.
- [ ] **Step 6:** Commit: `test(audit-log): presets previous day, week and month`.

### Task 2 (backend-engineer): the new presets

**Files:**
- Modify: `backend/src/modules/shift-scheduling/domain/service/recent-shifts.ts`, `recent-shifts.spec.ts`
- Modify: `backend/src/modules/shift-scheduling/infrastructure/http/controllers/shift-calendar/dto/shift-calendar.dto.ts`
- Modify: the `recent-shifts` schema in `shift-scheduling-schemas.ts`
- Modify: `backend/src/modules/shift-scheduling/infrastructure/http/controllers/shift-scheduling.http.spec.ts`
- Modify: `backend/src/modules/shift-scheduling/application/queries/list-recent-shifts/list-recent-shifts.handler.spec.ts`
  (only where it names an old value)

**Interfaces:**
- Produces:
  ```ts
  export const RECENT_SHIFTS_PRESETS = ['current', 'previous', 'previous-day', 'previous-week', 'previous-month'] as const;
  export function recentShifts(calendar: ShiftCalendar, preset: RecentShiftsPreset, now: Date): RecentShift[];
  ```

- [ ] **Step 1: Failing domain tests** in `recent-shifts.spec.ts`, on the scenarios' program (7-day cycle from
  1405/10/12 06:00: days 1–5 صبح 06–18 / شب 18–06; day 6 صبح 06–14 / عصر 14–22 / شب 22–06; day 7 nothing):
  - `previous-day` at 1405/10/16 20:00 → `[{date:'1405/10/15',name:'شب'},{date:'1405/10/16',name:'صبح'}]`.
  - `previous-day` at 1405/10/19 08:00 → `صبح`, `عصر`, `شب` of `1405/10/17`, in that order.
  - `previous-day` at 1405/10/18 10:00 (running segment is «تعطیل», cut 1405/10/18 06:00) → the same three.
  - `previous-day` at 1405/10/12 08:00 (the program's first shift) → `[]`.
  - `previous-week` at 1405/11/17 08:00 → first ref `صبح 1405/11/10`, last ref `تعطیل 1405/11/16`, no ref of 1405/11/09.
  - `previous-month` at 1405/11/17 08:00 → first ref `صبح 1405/10/17`, includes `تعطیل 1405/11/09`, no `شب 1405/10/16`.
  - `previous-week` at 1405/10/26 20:00 (cut 18:00 on day 1) → includes `شب 1405/10/19`, excludes `صبح 1405/10/19`.
  - Every preset with no program → `[]`; `previous` unchanged by the existing tests.
- [ ] **Step 2:** Run `make sh`, then `npx jest src/modules/shift-scheduling/domain/service/recent-shifts.spec.ts`.
  Expected: FAIL (type errors / unknown preset).
- [ ] **Step 3:** Implement in `recent-shifts.ts`, deleting `today`, `last-7-days`, `last-30-days` and `daysSince`:
  - cut = `running.startsAt`.
  - `previous-day`: over `calendar.daysThrough(today, 31)`, segments in reverse time order with
    `name.kind !== 'closed' && endsAt <= cut`; sum durations; stop after the segment that brings the sum to ≥ 24 h
    (that segment included). Return distinct `{ date, name }` in time order.
  - `previous-week` / `previous-month`: `windowStart = plusTehranDays(cut, -7 | -30)`; days from
    `calendar.daysBetween(tehranJalaliDate(plusTehranDays(windowStart, -1)), today.date)`; every segment (closed
    included) with `startsAt >= windowStart && endsAt <= cut`. Return distinct `{ date, name }` in time order.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Failing HTTP tests:** `GET shift-calendar/recent-shifts?preset=previous-day|previous-week|previous-month`
  → 200 with an array; `preset=today` → 400 `validation-error`.
- [ ] **Step 6:** Change the DTO enum and the schema to `RECENT_SHIFTS_PRESETS`. Run. Expected: PASS.
- [ ] **Step 7:** `make lint`, `make lint-architecture`, `make lint-swagger`, `make run-unit-tests`,
  `make run-integration-tests` in `backend/`. Expected: clean. Commit:
  `feat(shift-scheduling): presets previous day, week and month`.

### Task 3 (main session): sync the API contract

- [ ] **Step 1:** `make fix-violations`, then `make sync-api-contract` from the root.
- [ ] **Step 2:** Check `frontend/api/openapi.json`: the `preset` enum of `ShiftCalendarController_recentShifts` is the five
  new values. Commit: `chore(api): contract for the new time-filter presets`.

### Task 4 (frontend-engineer): labels, name and dialog

**Files:**
- Modify: `frontend/src/app/core/shift-scheduling/shift-scheduling-gateway.ts`, `.spec.ts`
- Modify: `frontend/src/app/ui/time-filter-dialog/time-filter.ts`, `time-filter.spec.ts`
- Modify: `frontend/src/app/ui/time-filter-dialog/time-filter-dialog.ts`, `time-filter-dialog.spec.ts`
- Modify: `frontend/src/app/features/audit-log/audit-log-page.spec.ts` (button name «بازه زمانی»)
- Modify: `frontend/a11y/accessibility.spec.ts` (the dialog's `reachState`: names and stubs of `recent-shifts`)
- Modify, only if `shift-time-filter-boms` is already on `main`: the specs and acceptance page objects of `/boms` and the
  BOM dashboard that find «زمان» by name or strip «زمان: »

**Interfaces:**
- Consumes: the regenerated client (Task 3).
- Produces: `AppShiftPreset = 'current' | 'previous' | 'previous-day' | 'previous-week' | 'previous-month'`;
  `TIME_FILTER_FIELD = { key: 'time', label: 'بازه زمانی' }`.

- [ ] **Step 1:** Read `frontend/CLAUDE.md`, `core/CLAUDE.md`, `ui/CLAUDE.md`, `features/audit-log/CLAUDE.md` if present;
  invoke `cablan-design-system`.
- [ ] **Step 2: Failing tests:**
  - `time-filter.spec.ts`: `timeFilterChipLabel({kind:'shifts', preset:'previous-day', shifts:[…]})` →
    `'بازه زمانی: روز قبلی'`; `previous-week` → `'بازه زمانی: هفته قبلی'`; `previous-month` → `'بازه زمانی: ماه قبلی'`;
    `previous` with one shift `شب 1405/10/16` → `'بازه زمانی: شیفت قبلی (شب ۱۴۰۵/۱۰/۱۶)'`; a hand-picked set →
    `'بازه زمانی: …'`.
  - `time-filter-dialog.spec.ts`: heading «فیلتر بازه زمانی»; the preset group holds exactly «شیفت جاری», «شیفت قبلی»,
    «روز قبلی», «هفته قبلی», «ماه قبلی» in that order; pressing «روز قبلی» calls `loadPreset('previous-day')` and closes
    with `preset: 'previous-day'`; the mode toggle's aria-label «نوع فیلتر بازه زمانی».
  - `shift-scheduling-gateway.spec.ts`: `recentShifts('previous-week')` asks `preset=previous-week`.
  - `audit-log-page.spec.ts`: the filter button is named «بازه زمانی», aria-label «فیلتر بازه زمانی»; no «زمان» button.
- [ ] **Step 3:** Run `make run-unit-tests` in `frontend/`. Expected: FAIL on those.
- [ ] **Step 4:** Implement: `AppShiftPreset`, `SHIFT_PRESET_LABELS` (five keys only), `TIME_FILTER_FIELD.label`,
  `valueLabel` (`current`/`previous` keep «<label> (<shifts>)», the three spans the label alone), `PRESETS` (icons
  `clock`, `history`, `calendar`, `calendar`, `calendar`), heading and toggle aria-label. Update the doc comments that
  say «زمان».
- [ ] **Step 5:** Run. Expected: PASS.
- [ ] **Step 6:** Look at the audit log and the dialog at 375px and 1280px, both colour schemes; the five preset buttons
  wrap without overflow at 360px.
- [ ] **Step 7:** `make lint`, `make lint-styles`, `make format`, `make run-unit-tests`, `make lint-accessibility` in
  `frontend/`. Expected: clean. Commit: `feat(time-filter): «بازه زمانی» with previous day, week and month`.

### Task 5 (main session): done

- [ ] **Step 1:** `grep -rn "last-7-days\|last-30-days\|'today'\|شیفت قبل'" backend/src frontend/src acceptance-tests`
  limited to the shift-scheduling, time-filter and audit-log code. Expected: no hit about presets.
- [ ] **Step 2:** Whole-branch review, `make run-guardrails`, and the acceptance suite (full, or scoped to the floor of
  `make acceptance-scope` plus `audit-logging` and `shift-scheduling`, and `bom-reporting`/`bom-analyzing` if the BOM
  task is already on `main`). Expected: green, the three rules of this task passing.
- [ ] **Step 3:** The run record as the root `CLAUDE.md` says.
