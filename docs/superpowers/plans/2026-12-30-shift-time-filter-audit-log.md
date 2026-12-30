# Shift-based time filter on «رویدادهای سیستم» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the audit log's date band and single-shift button with one «زمان» filter: any set of shifts
(consecutive or apart), presets resolved on the server's clock, or a free date-and-time range.

**Architecture:** shift-scheduling gains a read endpoint that turns a preset into shifts. The framework port
`ShiftCalendarReader.windowsOf` takes many shifts in one calendar load. The audit log's filter `shift` becomes `shifts`.
The frontend gets a reusable gateway-free dialog in `ui/time-filter-dialog/`, which the audit-log page hosts.

**Tech Stack:** NestJS + CQRS + Prisma (backend), Angular 22 zoneless + Material + Signal Forms (frontend),
Cucumber + Serenity/JS Screenplay (acceptance).

**Spec:** [docs/superpowers/specs/2026-12-30-shift-time-filter-audit-log-design.md](../specs/2026-12-30-shift-time-filter-audit-log-design.md)

## Global Constraints

- The text of `.feature` files is agreed: no agent changes it.
- Backend: `Clock` only, never `new Date()`; `audit-logging` reaches the calendar only through the framework port;
  shift-scheduling reads with `ShiftCalendarLoader` inside `unitOfWork.readOnSnapshot`.
- Dates enter shift-scheduling in Gregorian (`2027-01-06`) and leave in Jalali with Latin digits (`1405/10/16`).
- Preset names on the wire: `current`, `previous`, `today`, `last-7-days`, `last-30-days`.
- Shift names on the wire are the Persian words: «صبح», «عصر», «شب», «تعطیل», or a custom name.
- Frontend: Persian and RTL, logical CSS only, design-system tokens, `<form novalidate>` with `[appRevealFormErrors]`,
  phones at 360–390px, AXE + WCAG AA. `ui/` components know no gateway.
- The generated API client is refreshed only by `make sync-api-contract` (the main session runs it).
- Copy (exact): «زمان», «بر اساس شیفت», «بازهٔ دلخواه», «شیفت جاری», «شیفت قبل», «امروز», «۷ روز گذشته»,
  «۳۰ روز گذشته», «همه», «فقط صبح», «فقط عصر», «فقط شب», «از روز», «تا روز», «اعمال», «انصراف»,
  «برای این بازه شیفتی تعریف نشده است.», «<n> شیفت انتخاب شده».

## The contract

- **New:** `GET /api/shift-calendar/recent-shifts?preset=<preset>` — roles `SHIFT_PLANNER_ROLES` (System Admin, Factory
  Manager). `200` → `{ date: string; name: string }[]`, both non-null, in time order, distinct. Missing or unknown
  `preset` → `400` `validation-error`. No new problem type.
- **Changed:** `POST /api/audit-log` → `filters.shifts?: { date: string; name: string }[]` (**new**, optional; absent =
  unfiltered, `[]` = matches nothing; at most 400 items; `date` matches `^\d{4}/\d{2}/\d{2}$`, `name` non-empty).
  `filters.shift` is **removed** (sending it is a 400 as an unknown property). `from`, `to` and the response are
  unchanged.

## Review Focus

1. **A shift day that two programs share one date** (a program starting mid-day): two days, one date. The picker must
   show one chip per name for that date, and the filter must cover both days' segments.
2. **Two segments with one name in a day** (two «تعطیل» gaps): one chip; the filter covers both stretches.
3. **«شیفت قبل» right after closed time**: at 20:00 after a «تعطیل» 14:00–18:00, it is the morning shift, not «تعطیل».
4. **No program at all**: every preset answers `[]`; the dialog shows the notice and doesn't apply; the free range
   still works.
5. **A 31-day «همه» selection** (~100 shifts) goes through in one request and one calendar load; 32 days is refused
   in the dialog.

---

### Task 1 (qa-engineer): acceptance automation for the two new rules (red)

**Files:**
- Modify: `acceptance-tests/specs/audit-logging/audit-log-shifts.feature` (remove only the tags
  `@planned @task-shift-time-filter-audit-log` from the two rules)
- Delete: `acceptance-tests/step-definitions/audit-logging/shift-time-filter-audit-log.planned.steps.ts`
- Modify: `acceptance-tests/step-definitions/audit-logging/audit-log-shifts.steps.ts`
- Modify: `acceptance-tests/screenplay/audit-logging/view-audit-log.ts`, `audit-log-shifts.ts`
- Create: `acceptance-tests/screenplay/shift-scheduling/recent-shifts.ts`

**Interfaces:**
- Consumes: the contract above.
- Produces: nothing for later tasks.

- [ ] **Step 1:** Read `acceptance-tests/CLAUDE.md`, `screenplay/audit-logging/CLAUDE.md` and
  `screenplay/shift-scheduling/CLAUDE.md`; invoke `handbook:screenplay-guideline`.
- [ ] **Step 2:** In `view-audit-log.ts`, replace the filter field `shift?: AuditLogShift` by
  `shifts?: AuditLogShift[]`, sent as `filters.shifts`. Grep the suite for every other request use of `shift` as a
  filter and convert it.
- [ ] **Step 3:** Change the existing «{actor} لیست رویدادهای سیستم را با فیلتر شیفت {string} مشاهده می کند» to send
  `shifts: [shiftNamed(shift)]`.
- [ ] **Step 4:** Add `When('{actor} لیست رویدادهای سیستم را با فیلتر شیفت های {string} مشاهده می کند', …)`: split the
  text on «،», trim, map through `shiftNamed`, view via the API with `shifts`.
- [ ] **Step 5:** In `screenplay/shift-scheduling/recent-shifts.ts`, a task `ResolveRecentShifts.viaApi(preset)` that
  sends `GET shift-calendar/recent-shifts?preset=…`, ensures 200, and notes the `AuditLogShift[]`. A map from the
  Gherkin label: «شیفت جاری» → `current`, «شیفت قبل» → `previous`, «امروز» → `today`, «۷ روز گذشته» → `last-7-days`,
  «۳۰ روز گذشته» → `last-30-days`; an unknown label throws.
- [ ] **Step 6:** Add `When('{actor} لیست رویدادهای سیستم را با بازه آماده {string} مشاهده می کند', …)`: resolve as that
  actor, then view the audit log via the API with those shifts.
- [ ] **Step 7:** Delete the planned steps file (write it empty), remove the two rules' tags, run
  `make acceptance-tests/check-steps`. Expected: no undefined or ambiguous step.
- [ ] **Step 8:** `make lint`, `make typecheck` in `acceptance-tests/`. Expected: clean. Against today's stacks the
  new scenarios fail (red): that is expected until Tasks 2–3 land.
- [ ] **Step 9:** Commit: `test(audit-logging): automate the multi-shift filter and shift presets`.

### Task 2 (backend-engineer): the preset endpoint in shift-scheduling

**Files:**
- Create: `backend/src/modules/shift-scheduling/domain/service/recent-shifts.ts` and `recent-shifts.spec.ts`
- Create: `backend/src/modules/shift-scheduling/application/queries/list-recent-shifts/list-recent-shifts.query.ts`,
  `list-recent-shifts.handler.ts`, `list-recent-shifts.handler.spec.ts`; register in the module's queries index
- Modify: `backend/src/modules/shift-scheduling/infrastructure/http/controllers/shift-calendar/shift-calendar.controller.ts`,
  `…/shift-calendar/dto/shift-calendar.dto.ts`, `…/http/shift-scheduling-schemas.ts`,
  `…/controllers/shift-scheduling.http.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export type RecentShiftsPreset = 'current' | 'previous' | 'today' | 'last-7-days' | 'last-30-days';
  export function recentShifts(calendar: ShiftCalendar, preset: RecentShiftsPreset, now: Date): ShiftRef[];
  export class ListRecentShiftsQuery { constructor(public readonly preset: RecentShiftsPreset) {} }
  ```
  `ShiftRef` is framework's (`@framework/application`).

- [ ] **Step 1: Failing domain tests** in `recent-shifts.spec.ts`, on the weekly program of the feature's Background
  (from 1405/10/12 06:00: days 1–5 صبح 06–18 / شب 18–06; day 6 صبح 06–14 / عصر 14–22 / شب 22–06; day 7 closed):
  - `current` at 1405/10/16 20:00 Tehran → `[{ date: '1405/10/16', name: 'شب' }]`
  - `previous` at 1405/10/16 20:00 → `[{ date: '1405/10/16', name: 'صبح' }]`
  - `previous` at 1405/10/17 03:00 after a day corrected to صبح 06–14 / تعطیل 14–18 / شب 18–06 on 1405/10/16 →
    `[{ date: '1405/10/16', name: 'شب' }]`; and at 20:00 on that corrected day → `صبح 1405/10/16` (skips «تعطیل»)
  - `current` at 1405/10/18 10:00 (closed day) → `[{ date: '1405/10/18', name: 'تعطیل' }]`
  - `today` at 1405/10/17 15:00 → صبح, عصر, شب of `1405/10/17`, in that order
  - `last-7-days` at 1405/10/18 10:00 → every name of 1405/10/12 … 1405/10/18, distinct, in time order
  - every preset before 1405/10/12 06:00 → `[]`
  - a program starting mid-day (two days on one date) → one ref per distinct name of that date
- [ ] **Step 2:** `make sh`, `npx jest src/modules/shift-scheduling/domain/service/recent-shifts.spec.ts`. Expected: FAIL
  (module not found).
- [ ] **Step 3:** Implement `recentShifts` with `calendar.dayAt`, `calendar.segmentAt`, `calendar.daysBetween`,
  `calendar.segmentsOf` and `domain/tehran-time.ts` for day arithmetic. "Closed time" is a segment named «تعطیل»,
  whether written or a gap. `previous` searches back from the current segment's start over at most 7 shift days.
- [ ] **Step 4:** Run the spec. Expected: PASS.
- [ ] **Step 5: Handler test then handler.** The handler reads the calendar via `ShiftCalendarLoader` in
  `unitOfWork.readOnSnapshot`, takes `now` from `Clock`, returns `recentShifts(...)`. Test with the module's in-memory
  doubles and a fixed clock.
- [ ] **Step 6: HTTP.** `@Get('recent-shifts')` on `ShiftCalendarController` with a query DTO
  `RecentShiftsQueryDto { @IsIn([...5 presets]) preset: RecentShiftsPreset }`; an `@ApiOkResponse` schema
  `RecentShiftsSchema` (array of `{ date, name }`, both required strings); `@ApiBadRequestResponse` with
  `ValidationErrorSchema`. HTTP spec cases: 200 for the Factory Manager with `preset=current`; 400 for
  `preset=tomorrow` and for no preset; 403 for a Line Inspector.
- [ ] **Step 7:** `make lint`, `make lint-architecture`, `make lint-swagger`, `make run-unit-tests` in `backend/`.
  Expected: clean.
- [ ] **Step 8:** Commit: `feat(shift-scheduling): resolve a preset to the shifts it means`.

### Task 3 (backend-engineer): many shifts in the port and the audit-log filter

**Files:**
- Modify: `backend/src/framework/application/shift-calendar-reader.ts`
- Modify: `backend/src/modules/shift-scheduling/infrastructure/shift-calendar-reader.binding.ts` and its spec
- Modify: `backend/src/modules/audit-logging/application/support/in-memory-shift-calendar-reader.ts`
- Modify: `backend/src/modules/audit-logging/application/queries/list-audit-log/list-audit-log.query.ts`,
  `list-audit-log.handler.ts`, `list-audit-log.handler.spec.ts`
- Modify: `backend/src/modules/audit-logging/infrastructure/http/controllers/audit-log/dto/list-audit-log.dto.ts` and
  its spec, `audit-log.controller.ts` (mapping)
- Modify: `backend/src/modules/audit-logging/CLAUDE.md`, `backend/src/modules/shift-scheduling/CLAUDE.md` if they
  describe `windowsOf(shift)`

**Interfaces:**
- Produces:
  ```ts
  abstract windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]>; // one calendar load; time order; no duplicates
  interface ListAuditLogFilters { /* … */ readonly shifts?: ShiftRef[]; } // `shift` removed
  ```

- [ ] **Step 1: Failing binding tests:** `windowsOf([شب 1405/10/16, شب 1405/10/17])` → two windows
  (16th 18:00–17th 06:00, 17th 22:00–18th 06:00 Tehran); the same ref twice → one window; an invalid date
  (`1405/13/45`) or unknown name adds nothing; `[]` → `[]`; the calendar is loaded once per call (spy on the loader).
- [ ] **Step 2:** Run it. Expected: FAIL (signature).
- [ ] **Step 3:** Change the port and the binding; update the in-memory double.
- [ ] **Step 4: Failing handler tests:** `shifts` of two refs lists exactly the entries inside either window, ANDed with
  `actors`; `shifts: []` lists nothing; absent `shifts` doesn't call `windowsOf`.
- [ ] **Step 5:** Implement: `occurredAtWindows: shifts && (await this.shiftCalendar.windowsOf(shifts))`.
- [ ] **Step 6: DTO.** Replace `shift` by
  `@IsOptional() @IsArray() @ArrayMaxSize(400) @ValidateNested({ each: true }) @Type(() => AuditLogShiftFilterDto) shifts?: AuditLogShiftFilterDto[]`.
  DTO spec: 401 items → error; an item with `date: '1405-10-16'` → error; `shift: {…}` → refused as unknown
  (whitelist).
- [ ] **Step 7:** `make lint`, `make lint-architecture`, `make lint-swagger`, `make run-unit-tests`,
  `make run-integration-tests` in `backend/`. Expected: clean.
- [ ] **Step 8:** Commit: `feat(audit-logging): filter the audit log by any set of shifts`.

### Task 4 (main session): sync the API contract

- [ ] **Step 1:** From the repo root, `make fix-violations`, then `make sync-api-contract`.
- [ ] **Step 2:** Check that `frontend/api/openapi.json` has `/api/shift-calendar/recent-shifts` and
  `AuditLogFiltersDto.shifts`, and no `AuditLogFiltersDto.shift`.
- [ ] **Step 3:** Commit: `chore(api): contract for recent shifts and the multi-shift filter`.

### Task 5 (frontend-engineer): the time-filter dialog and the audit-log page

**Files:**
- Create: `frontend/src/app/ui/time-filter-dialog/time-filter-dialog.ts`, `.scss`, `.spec.ts`,
  `time-filter.ts` (types and the chip-label function)
- Modify: `frontend/src/app/core/shift-scheduling/shift-scheduling-gateway.ts` and spec (`recentShifts`)
- Modify: `frontend/src/app/core/audit-log/audit-log-gateway.ts` and spec (`shifts`)
- Modify: `frontend/src/app/features/audit-log/audit-log-page.ts`, `.scss`, `.spec.ts`
- Delete: `frontend/src/app/features/audit-log/shift-filter-dialog.ts`, `.scss`, `.spec.ts`
- Modify: `frontend/a11y/accessibility.spec.ts` (stubs for the dialog's endpoints if a `reachState` opens it)

**Interfaces:**
- Consumes: the contract (Task 4's generated client).
- Produces (for the three follow-up tasks):
  ```ts
  export type AppShiftPreset = 'current' | 'previous' | 'today' | 'last-7-days' | 'last-30-days';
  export type AppTimeFilter =
    | { readonly kind: 'shifts'; readonly shifts: readonly AppShiftRef[]; readonly preset?: AppShiftPreset }
    | { readonly kind: 'range'; readonly from: string | undefined; readonly to: string | undefined };
  export interface TimeFilterDialogData {
    readonly current: AppTimeFilter | undefined;
    readonly loadDays: (from: string, to: string) => Observable<readonly AppShiftDay[]>; // YYYY-MM-DD, both included
    readonly loadPreset: (preset: AppShiftPreset) => Observable<readonly AppShiftRef[]>;
  }
  export class TimeFilterDialog {} // closes with AppTimeFilter | undefined
  export function timeFilterChipLabel(filter: AppTimeFilter): string;
  export function timeFilterCount(filter: AppTimeFilter): number; // shifts.length, or 1 for a range
  // ShiftSchedulingGateway:
  recentShifts(preset: AppShiftPreset): Observable<AppShiftRef[]>;
  ```
  `AppShiftRef` moves from `core/audit-log` to `core/shift-scheduling/shift-scheduling-gateway.ts` (re-export it from
  the audit-log gateway or update imports).

- [ ] **Step 1:** Read `frontend/CLAUDE.md`, `core/CLAUDE.md`, `ui/CLAUDE.md`; invoke `cablan-design-system`.
- [ ] **Step 2: Failing label tests** for `timeFilterChipLabel` (Persian digits):
  - two shifts → «زمان: شب ۱۴۰۵/۱۰/۱۶، شب ۱۴۰۵/۱۰/۱۸»
  - four shifts from 16th to 20th → «زمان: ۴ شیفت از ۱۴۰۵/۱۰/۱۶ تا ۱۴۰۵/۱۰/۲۰»
  - preset `current` resolved to شب 1405/10/16 → «زمان: شیفت جاری (شب ۱۴۰۵/۱۰/۱۶)»; `today` → «زمان: امروز»
  - range with both bounds → «زمان: ۱۴۰۵/۱۰/۱۶ ۰۸:۰۰ تا ۱۴۰۵/۱۰/۱۷ ۲۰:۰۰»; only `from` → «زمان: از …»; only `to` →
    «زمان: تا …»
- [ ] **Step 3:** Implement `time-filter.ts` with `formatJalaliDateTime` and `toPersianDigits` from `core/`. Run
  `make run-unit-tests`. Expected: PASS for these.
- [ ] **Step 4: Failing dialog tests** (`HttpTestingController` is not needed: pass stub functions):
  - opens in «بر اساس شیفت» with both day fields on today, and asks `loadDays` for that range
  - one row per date; a date with two days or a repeated name shows each name once
  - tapping «شب» of two dates and «اعمال» closes with `{ kind: 'shifts', shifts: [two refs] }`
  - «فقط شب» replaces the selection with every «شب»; «فقط عصر» is disabled when no shown day has «عصر»; «همه» selects
    all chips, «تعطیل» included
  - a range of 32 days shows an error under «تا روز» and asks nothing
  - «اعمال» with nothing selected shows an alert and doesn't close
  - «شیفت جاری» calls `loadPreset('current')` and closes with `{ kind: 'shifts', shifts, preset: 'current' }`; an
    empty answer shows «برای این بازه شیفتی تعریف نشده است.» and stays open
  - «بازهٔ دلخواه» applies its two date-and-time bounds as `{ kind: 'range', from, to }` (ISO)
  - opened with a `current` range filter, it starts in «بازهٔ دلخواه» with those bounds
- [ ] **Step 5:** Implement the dialog per the spec's Frontend section (`mat-button-toggle-group` for the mode,
  `matButton` presets in a labelled group, `app-jalali-datetime-field` day fields, one `mat-chip-listbox multiple` per
  date labelled by the date, a polite live line «<n> شیفت انتخاب شده», `dateRangeSchema` for the range). Run the specs.
  Expected: PASS.
- [ ] **Step 6: Gateways.** `recentShifts(preset)` calls the generated client's recent-shifts operation; the audit-log
  gateway sends `filters.shifts` (a copy of each ref) when defined, `[]` included. Specs assert the requests through
  `HttpTestingController`.
- [ ] **Step 7: Failing page tests:** no date band and no «اعمال بازه» on the page; a «زمان» filter button; applying a
  two-shift filter lists with `filters.shifts` of those two and shows one chip with `timeFilterChipLabel`; the button's
  count is 2; the chip's removal lifts it; «پاک کردن همه» clears it with the rest; a range filter lists with
  `from`/`to`; the page opens without a time filter.
- [ ] **Step 8:** Rework `audit-log-page.ts`: remove the band, `dateRangeForm`, `dateRangeModel`, `onPresetSelected`,
  `onApplyDateRange` and the shift dialog; add `timeFilter` and `TIME_FILTER_FIELD` (label «زمان»); open
  `TimeFilterDialog` with `loadDays` from `ShiftSchedulingGateway.days` and `loadPreset` from `recentShifts`. Delete
  the old shift dialog files (and their spec). Run the specs. Expected: PASS.
- [ ] **Step 9:** Look at the page and the dialog in a browser at 375px and at desktop width, in both colour schemes;
  check focus moves into the dialog and back to «زمان».
- [ ] **Step 10:** `make lint`, `make lint-styles`, `make format`, `make run-unit-tests`, `make lint-accessibility` in
  `frontend/`. Expected: clean.
- [ ] **Step 11:** Commit: `feat(audit-log): one «زمان» filter by shifts, presets or a free range`.

### Task 6 (main session): done

- [ ] **Step 1:** Whole-branch review, then `make run-guardrails`, and the acceptance suite (full, or scoped with the
  floor `make acceptance-scope` prints plus `shift-scheduling`, since its endpoints changed).
- [ ] **Step 2:** The run record as the root `CLAUDE.md` says.
