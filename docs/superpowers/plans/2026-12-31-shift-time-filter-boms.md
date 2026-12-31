# Shift-based time filter on the daily-BOM list and dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring #203's «زمان» filter to `/boms` and the daily dashboard: filter daily BOMs by any set of shifts of their
registration time, in the list, the export and both dashboard reads.

**Architecture:** boms DTOs take `shifts`; boms handlers resolve them to time windows through framework's
`ShiftCalendarReader.windowsOf`, and `toWhereInput` ORs the windows on `createdAt`. shift-scheduling's calendar reads
open to every role (technical person's decision). The pages host #203's `TimeFilterDialog`, which learns to keep a
selection across day ranges.

**Tech Stack:** NestJS + CQRS + Prisma, Angular 22 zoneless + Material + Signal Forms, Cucumber + Serenity/JS
Screenplay with Playwright.

**Spec:** [docs/superpowers/specs/2026-12-31-shift-time-filter-boms-design.md](../specs/2026-12-31-shift-time-filter-boms-design.md)

**Must be finished first: #203** (`shift-time-filter-audit-log`). Start only once it is on `main`: this plan uses its
`TimeFilterDialog`, `timeFilterChipLabel`, `timeFilterCount`, `AppTimeFilter`, `AppShiftRef`,
`ShiftSchedulingGateway.recentShifts`, `GET shift-calendar/recent-shifts` and `windowsOf(shifts: readonly ShiftRef[])`.

## Global Constraints

- The text of `.feature` files is agreed: no agent changes it.
- boms reaches the calendar only through `ShiftCalendarReader`; `Clock` only, never `new Date()` for "now".
- Absent filter = unfiltered; `[]` = matches nothing (`backend/src/modules/boms/CLAUDE.md`).
- The markup pinned by `frontend/src/app/features/boms/CLAUDE.md` and `frontend/src/app/features/bom-dashboard/CLAUDE.md`
  stays: the nine list columns, «جست‌وجوی شماره», «فیلتر تایید», the `.analysis__*` classes, one «پاک کردن فیلترها».
- Persian and RTL, logical CSS only, design tokens, phones at 360–390px, AXE + WCAG AA.
- The API client is refreshed only by `make sync-api-contract` (main session).
- Copy (exact): «زمان», «انتخاب‌شده در روزهای دیگر:», «همهٔ تاریخ‌ها».

## The contract

- **Changed:** `POST /api/boms/report`, `POST /api/boms/report/export` → `filters.shifts?: { date: string; name: string }[]`
  (**new**, optional; absent = unfiltered; `[]` = matches nothing; ≤ 400 items; `date` `^\d{4}/\d{2}/\d{2}$`; `name`
  non-empty string).
- **Changed:** `POST /api/boms/dashboard`, `POST /api/boms/dashboard/:productId/daily-boms` → body `shifts?` (**new**, same
  shape and rules).
- **Changed roles:** `GET /api/shift-calendar/days`, `/current`, `/recent-shifts` → every role
  (`SHIFT_CALENDAR_READER_ROLES = Object.values(Role)`). `PUT /api/shift-calendar/days/:date` and all of
  `/api/shift-programs` stay `SHIFT_PLANNER_ROLES`.
- No response changes, no new problem types.

## Review Focus

1. **A dashboard product panel opened after a shift filter** must list only that product's daily BOMs of those shifts
   (both requests carry `shifts`).
2. **The export with a shift filter** must contain exactly the rows the list shows.
3. **`shifts: []`** (the visitor removed every chip in a way that leaves an empty list) shows nothing, and doesn't fall
   back to unfiltered.
4. **A Line Inspector or Reporter opening the dialog** gets days and presets, not a 403; and still gets 403 on
   `PUT shift-calendar/days/:date`.
5. **Selections 32+ days apart** survive a change of the dialog's day range and are all sent.

---

### Task 1 (qa-engineer): acceptance automation (red)

**Files:**
- Modify: `acceptance-tests/specs/bom-reporting/reporting-bom.feature`, `acceptance-tests/specs/bom-analyzing/bom-dashboard.feature`
  (remove only `@planned @task-shift-time-filter-boms` from the two rules)
- Delete: `acceptance-tests/step-definitions/bom-reporting/shift-time-filter-boms.planned.steps.ts`
- Create: `acceptance-tests/screenplay/ui/time-filter-dialog.ts` (Lean Page Object), `acceptance-tests/screenplay/common/time-filter.ts` (tasks)
- Modify: `acceptance-tests/step-definitions/bom-reporting/reporting-bom.steps.ts`, `acceptance-tests/step-definitions/bom-analyzing/bom-dashboard.steps.ts`
- Modify: the tasks behind the existing range steps of both pages (`screenplay/bom-reporting/`, `screenplay/bom-analyzing/`, `screenplay/ui/boms-page.ts`, `bom-dashboard-page.ts`, `bom-reports-page.ts`)

**Interfaces:**
- Produces (for the QC and PM tasks later):
  ```ts
  FilterByShifts.using(labels: string[])        // «<name> <date>» each; opens «زمان», ticks, applies
  FilterByFreeRange.using(from: string | null, to: string | null) // Jalali «YYYY/MM/DD HH:mm», via «بازهٔ دلخواه»
  parseShiftList(text: string): string[]        // splits on «،», trims
  ```

- [ ] **Step 1:** Read `acceptance-tests/CLAUDE.md`, `screenplay/bom-reporting/CLAUDE.md`, `screenplay/bom-analyzing/CLAUDE.md`;
  invoke `handbook:screenplay-guideline`.
- [ ] **Step 2:** Page object `TimeFilterDialog`: the «زمان» button (by name, on the page), the dialog, the mode toggle
  «بر اساس شیفت» / «بازهٔ دلخواه», «از روز», «تا روز», the chip listbox of a date (labelled by the date in Persian
  digits), «اعمال». Mark locators `ASSUMPTION` until run against the page.
- [ ] **Step 3:** Tasks `FilterByShifts` (for each label: set both day fields to its date, wait for its row, tick the
  chip named by the shift; then «اعمال», wait for the dialog to vanish and the list to settle) and `FilterByFreeRange`.
- [ ] **Step 4:** Steps
  `When('{actor} لیست آنالیز های روزانه را با فیلتر شیفت های {string} مشاهده می کند', …)` (bom-reporting, UI, set
  `daily-bom-list-context` as the background does) and
  `When('{actor} داشبورد آنالیز های روزانه را با فیلتر شیفت های {string} مشاهده می کند', …)` (bom-dashboard, UI).
- [ ] **Step 5:** Re-route every existing range step of both pages through `FilterByFreeRange` instead of the removed band,
  including «… از … تا اکنون» (only `from`) and «… با بازه زمانی امروز …».
- [ ] **Step 6:** Delete the planned steps file, remove the tags, `make acceptance-tests/check-steps`. Expected: no undefined
  or ambiguous step.
- [ ] **Step 7:** `make lint`, `make typecheck` in `acceptance-tests/`. Expected: clean. Commit:
  `test(boms): automate the shift filter on the list and the dashboard`.

### Task 2 (backend-engineer): calendar reads for every role

**Files:**
- Modify: `backend/src/modules/shift-scheduling/infrastructure/http/controllers/shift-calendar/shift-calendar.controller.ts`
- Modify: where `SHIFT_PLANNER_ROLES` is declared (add `SHIFT_CALENDAR_READER_ROLES` beside it)
- Modify: `backend/src/modules/shift-scheduling/infrastructure/http/controllers/shift-scheduling.http.spec.ts`
- Modify: `backend/src/modules/shift-scheduling/CLAUDE.md` (one line: reads are for every role, writes for planners)

**Interfaces:**
- Produces: `export const SHIFT_CALENDAR_READER_ROLES: readonly Role[] = Object.values(Role);`

- [ ] **Step 1: Failing HTTP tests:** a `QcInspector` and a Reporter role get 200 on `GET shift-calendar/days?from=…&to=…`,
  `GET shift-calendar/current` and `GET shift-calendar/recent-shifts?preset=current`; the same roles get 403 on
  `PUT shift-calendar/days/:date` and on `POST shift-programs`.
- [ ] **Step 2:** Run (`make sh`, `npx jest …/shift-scheduling.http.spec.ts`). Expected: FAIL on the 200s.
- [ ] **Step 3:** Move `@Roles` from the class to the methods: the three reads `SHIFT_CALENDAR_READER_ROLES`, `correct`
  `SHIFT_PLANNER_ROLES`. Forbidden-response descriptions only on the write.
- [ ] **Step 4:** Run. Expected: PASS. `make lint`, `make lint-architecture`, `make lint-swagger`, `make run-unit-tests`.
- [ ] **Step 5:** Commit: `feat(shift-scheduling): every role may read the shift calendar`.

### Task 3 (backend-engineer): `shifts` on the report, export and dashboard

**Files:**
- Modify: `backend/src/modules/boms/infrastructure/http/controllers/bom/dto/report-boms.dto.ts` (add `BomShiftFilterDto`, `shifts`)
- Modify: `…/bom-dashboard/dto/dashboard-products.dto.ts`, `…/bom-dashboard/dto/product-daily-boms.dto.ts` (`PickType` + `'shifts'`)
- Modify: `…/bom/bom.controller.ts` (`toReportFilters`), `…/bom-dashboard/bom-dashboard.controller.ts` (`toDashboardFilters`)
- Modify: `backend/src/modules/boms/application/service/bom-report.repository.ts`, `bom-dashboard.repository.ts` (filter types)
- Create: `backend/src/modules/boms/application/service/shift-windows-resolver.ts` and spec
- Modify: the handlers of `ReportBomsQuery`, `ExportBomsQuery`, `ListDashboardProductsQuery`, `GetProductDailyBomsQuery` and their specs
- Modify: `backend/src/modules/boms/infrastructure/persistence/bom-report.repository.ts` (`toWhereInput`), `bom-dashboard.repository.ts` (`toBomWhere`) and the `toWhereInput` spec
- Modify: `backend/src/modules/boms/CLAUDE.md` ("Reads": shifts resolve through the port)

**Interfaces:**
- Consumes: `ShiftCalendarReader.windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]>` (#203).
- Produces:
  ```ts
  // BomReportFilters
  readonly shifts?: ShiftRef[];
  readonly registeredInWindows?: TimeWindow[];
  // BomDashboardFilters extends Pick<BomReportFilters, 'approvalStatuses' | 'reviewers' | 'shifts' | 'registeredInWindows'>
  @Injectable() export class ShiftWindowsResolver {
    resolve<F extends { shifts?: ShiftRef[]; registeredInWindows?: TimeWindow[] }>(filters: F): Promise<F>;
  }
  ```

- [ ] **Step 1: Failing `toWhereInput` tests:** `registeredInWindows` of two windows → an `AND` entry
  `{ OR: [{ createdAt: { gte: s1, lt: e1 } }, { createdAt: { gte: s2, lt: e2 } }] }`; `[]` → `{ id: { in: [] } }`;
  undefined → no entry. `toBomWhere` passes the windows on.
- [ ] **Step 2:** Run. Expected: FAIL. Implement. Run. Expected: PASS.
- [ ] **Step 3: Failing resolver tests:** `shifts` undefined → same object, `windowsOf` not called; `[]` →
  `registeredInWindows: []`; two refs → one `windowsOf` call with both, its answer as `registeredInWindows`.
- [ ] **Step 4:** Implement; provide it in `BomsModule`. Run. Expected: PASS.
- [ ] **Step 5: Failing handler tests** (in-memory read ports and a stub `ShiftCalendarReader`): each of the four handlers
  passes the resolved windows to its port. The dashboard pair passes the same windows for the same filter.
- [ ] **Step 6:** Implement in the four handlers. Run. Expected: PASS.
- [ ] **Step 7: DTO.** `BomShiftFilterDto` (`@Matches(/^\d{4}\/\d{2}\/\d{2}$/) date`, `@IsString() @IsNotEmpty() name`);
  `shifts` with `@IsOptional() @IsArray() @ArrayMaxSize(400) @ValidateNested({ each: true }) @Type(() => BomShiftFilterDto)`.
  DTO spec: 401 items → error; `date: '1403-05-01'` → error. Controllers pass `shifts` through unchanged.
- [ ] **Step 8:** `make lint`, `make lint-architecture`, `make lint-swagger`, `make run-unit-tests`, `make run-integration-tests`
  in `backend/`. Expected: clean. Commit: `feat(boms): filter daily BOMs by the shifts of their registration`.

### Task 4 (main session): sync the API contract

- [ ] **Step 1:** `make fix-violations`, then `make sync-api-contract` from the root.
- [ ] **Step 2:** Check `frontend/api/openapi.json` has `shifts` on `BomReportFiltersDto`, `DashboardProductsDto`,
  `ProductDailyBomsDto`. Commit: `chore(api): contract for the daily-BOM shift filter`.

### Task 5 (frontend-engineer): the dialog keeps selections; both pages host it

**Files:**
- Modify: `frontend/src/app/ui/time-filter-dialog/time-filter-dialog.ts`, `.scss`, `.spec.ts`
- Modify: `frontend/src/app/core/boms/bom-report-gateway.ts` and spec; `frontend/src/app/core/bom-dashboard/bom-dashboard-gateway.ts` and spec
- Modify: `frontend/src/app/features/boms/boms-page.ts`, `.scss`, `.spec.ts`
- Modify: `frontend/src/app/features/bom-dashboard/bom-dashboard-page.ts`, `.html`, `.scss`, `.spec.ts`, `dashboard-scope.ts`, `dashboard-scope.spec.ts`
- Delete if unused afterwards: `frontend/src/app/ui/date-range-presets/` (grep first)
- Modify: `frontend/a11y/accessibility.spec.ts` (stub `GET /api/shift-calendar/days` and `/recent-shifts` if a `reachState` opens the dialog)

**Interfaces:**
- Consumes: #203's `TimeFilterDialog`, `TimeFilterDialogData`, `AppTimeFilter`, `timeFilterChipLabel`, `timeFilterCount`,
  `ShiftSchedulingGateway.days` and `.recentShifts`; the regenerated client.
- Produces: `AppBomReportFilters.shifts?: readonly AppShiftRef[]`; the dashboard gateway's filter input
  `shifts?: readonly AppShiftRef[]`.

- [ ] **Step 1:** Read `frontend/CLAUDE.md`, `core/CLAUDE.md`, `ui/CLAUDE.md`, `features/boms/CLAUDE.md`,
  `features/bom-dashboard/CLAUDE.md`; invoke `cablan-design-system`.
- [ ] **Step 2: Failing dialog tests:** select «صبح» of 1403/04/01, change the range to 1403/05/01–1403/05/01, select
  «صبح» there, «اعمال» → closes with both refs; while the second range shows, a line «انتخاب‌شده در روزهای دیگر:»
  lists «صبح ۱۴۰۳/۰۴/۰۱» as a removable chip, and removing it drops it; «فقط صبح» on the shown range leaves the
  other-day selection in place.
- [ ] **Step 3:** Implement (replace #203's "drop outside the range" with keep-and-list). Run. Expected: PASS, and #203's
  other dialog specs still pass.
- [ ] **Step 4:** Gateways send `filters.shifts` (report, export) and `shifts` (both dashboard reads) when defined, `[]`
  included; specs through `HttpTestingController`.
- [ ] **Step 5: Failing `/boms` page tests:** no band, no «اعمال بازه»; a «زمان» button; a two-shift result lists and exports
  with `shifts` of those two; one chip; removing it lifts it; a range result sends `registeredAtFrom`/`registeredAtTo`;
  the nine columns unchanged.
- [ ] **Step 6:** Implement. Run. Expected: PASS.
- [ ] **Step 7: Failing dashboard tests:** no range group; a «زمان» button; the products request and a product's
  daily-BOMs request carry the same `shifts`; «در انتظار تایید» still the default; the scope line «بازهٔ زمانی» reads
  `timeFilterChipLabel` without «زمان: », or «همهٔ تاریخ‌ها»; «پاک کردن فیلترها» once.
- [ ] **Step 8:** Implement. Run. Expected: PASS.
- [ ] **Step 9:** Look at both pages and the dialog at 375px and 1280px, both colour schemes; focus into the dialog and back
  to «زمان».
- [ ] **Step 10:** `make lint`, `make lint-styles`, `make format`, `make run-unit-tests`, `make lint-accessibility` in
  `frontend/`. Expected: clean. Commit: `feat(boms): the «زمان» filter on the daily-BOM list and dashboard`.

### Task 6 (main session): done

- [ ] **Step 1:** Whole-branch review, `make run-guardrails`, and the acceptance suite (full, or scoped to the floor of
  `make acceptance-scope` plus `bom-reporting`, `bom-analyzing`, `shift-scheduling` and `audit-logging`, since the shared
  dialog changed).
- [ ] **Step 2:** The run record as the root `CLAUDE.md` says.
