# Shift-based «بازه زمانی» in an equipment's PM history Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An equipment's PM history («سابقه تعمیرات») can be filtered with the shared «بازه زمانی» dialog, by shifts or by
a free range. A job is kept when its performed time falls in a selected shift. A missed due date is kept when one of
the selected shifts is on its due day.

**Architecture:** `POST equipment/:id/maintenance-history/search` replaces the GET. Its body carries `shifts` or a
`from`/`to` pair of instants. The handler turns `shifts` into windows through `ShiftCalendarReader.windowsOf` and into
the set of due dates the shifts' dates name. It then keeps the jobs and the missed occurrences that match.
`PmHistorySection` hosts #203's `TimeFilterDialog`.

**Tech Stack:** NestJS + CQRS, Angular 22 zoneless + Material + Signal Forms, Cucumber + Serenity/JS Screenplay (REST).

**Spec:** [docs/superpowers/specs/2026-12-31-shift-time-filter-pm-history-design.md](../specs/2026-12-31-shift-time-filter-pm-history-design.md)

**Must be finished first: #203, #206** (`shift-time-filter-audit-log`, `shift-time-filter-boms`). Start only once both
are on `main`. This plan uses the following from them:
- `TimeFilterDialog`, `AppTimeFilter`, `timeFilterChip`, `TIME_FILTER_FIELD`;
- `ShiftSchedulingGateway.days` and `.recentShifts`;
- `ShiftCalendarReader.windowsOf`;
- calendar reads open to every role.

## Global Constraints

- The text of `.feature` files is agreed: no agent changes it.
- maintenance reaches the calendar only through `ShiftCalendarReader`. "Today" comes from `PmPlanReader.today()` /
  `Clock`, never `new Date()`.
- `shifts`:
  - absent means unfiltered;
  - `[]` matches nothing;
  - at most 400 items;
  - `date` must match `^\d{4}/\d{2}/\d{2}$`;
  - `name` must be non-empty.
- Windows are half-open `[start, end)`. A free range is inclusive `[from, to]`.
- Roles stay `PM_SCHEDULE_ROLES`.
- The API client is refreshed only by `make sync-api-contract` (main session).
- Persian and RTL, logical CSS only, design tokens, phones at 360–390px, AXE + WCAG AA.

## The contract

- **Replaced:** `GET /api/equipment/:id/maintenance-history?from&to` → **`POST /api/equipment/:id/maintenance-history/search`**.
  - Body: `{ shifts?: {date,name}[]; from?: string; to?: string }`. `from` and `to` are ISO instants: both or neither,
    with `from <= to`.
  - `shifts` together with `from`/`to` → 400 `validation-error`.
  - Answer: unchanged (`MaintenanceHistoryEntry[]`), 200.

## Review Focus

1. **A night shift that crosses midnight** (e.g. «شب 1405/07/08», 18:00–06:00): a job at 1405/07/09 02:00 is in. Due date
   1405/07/08 is in, and due date 1405/07/09 is not.
2. **A shift selection spanning dates with no due dates between them:** this costs no extra missed occurrences. Only the
   chosen dates count, even though the span from the first date to the last is computed.
3. **A deactivated item or a retired equipment:** with a shift filter, it follows the same missed rules as today. Only
   the date filter is new.
4. **«تعطیل» selected:** jobs recorded in the closed time are in. Due dates on that date are in.
5. **The equipment folder after a job is deleted:** the history is read again with the same time filter.

---

### Task 1 (qa-engineer): acceptance automation (red)

**Files:**
- Modify: `acceptance-tests/specs/maintenance-management/recording-maintenance-execution.feature` (remove only
  `@planned @task-shift-time-filter-pm-history` from the rule)
- Delete: `acceptance-tests/step-definitions/maintenance-management/shift-time-filter-pm-history.planned.steps.ts`
- Modify: `acceptance-tests/screenplay/maintenance-management/maintenance-history.ts`, `pm-executions.ts`,
  `pm-execution-deletion.ts`, `acceptance-tests/screenplay/common/maintenance-history-view-context.ts`, and every other
  helper that reads `equipment/:id/maintenance-history` (grep)
- Modify: `acceptance-tests/step-definitions/maintenance-management/recording-maintenance-execution.steps.ts`

**Interfaces:**
- Produces:
  - `MaintenanceHistoryView = { from: string; to: string } | { shifts: { date: string; name: string }[] } | undefined`,
    noted by `lookedAtTheMaintenanceHistoryFor(view)`;
  - `parseShiftRefs(text)`: splits on «،», trims, reads «<name> <date>».

- [ ] **Step 1:** Read `acceptance-tests/CLAUDE.md` and the maintenance-management screenplay `CLAUDE.md` if any. Invoke
  `handbook:screenplay-guideline`.
- [ ] **Step 2:** Change the history read to `PostRequest.to('equipment/<id>/maintenance-history/search').with(body)`:
  - a day range «1405/07/05» … «1405/07/10» → `from` = Tehran 1405/07/05 00:00:00.000, `to` = Tehran 1405/07/10
    23:59:59.999;
  - `shifts` → the parsed refs;
  - nothing → `{}`.

  The System Admin's follow-up reads use the noted view.
- [ ] **Step 3:** Add these steps:
  - `When('{actor} سابقه تعمیرات {equipmentName} را با فیلتر شیفت های {string} مشاهده می کند', …)`;
  - `Given('تخصص فعالیت {string} {string} باشد', …)`, which shares the function of
    `اینکه تخصص فعالیت {string} {string} باشد`.
- [ ] **Step 4:** Delete the planned steps file. Remove the tags. Run `make acceptance-tests/check-steps`. Expected: no
  undefined or ambiguous step. Run `make lint` and `make typecheck` in `acceptance-tests/`. Expected: clean.
- [ ] **Step 5:** Commit: `test(maintenance): automate the shift filter on the PM history`.

### Task 2 (backend-engineer): selection, handler and HTTP

**Files:**
- Create: `backend/src/modules/maintenance/application/queries/get-equipment-maintenance-history/pm-history-selection.ts`
- Modify: `get-equipment-maintenance-history.query.ts`, `.handler.ts`, `.handler.spec.ts` (same folder)
- Modify: `backend/src/modules/maintenance/infrastructure/http/controllers/equipment/equipment.controller.ts`
- Replace: `…/equipment/dto/maintenance-history-query.dto.ts` with `maintenance-history-search.dto.ts`, and update
  `maintenance-dtos.spec.ts`
- Create or reuse: a shift filter DTO in `maintenance/infrastructure/http/`. Reuse the QC task's DTO if it is on `main`.
- Modify: the maintenance HTTP spec for equipment, and `backend/src/modules/maintenance/CLAUDE.md` (one line: the PM
  history takes shifts through the port)

**Interfaces:**
- Consumes: `ShiftCalendarReader.windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]>`.
- Produces:
  ```ts
  export type PmHistorySelection =
    | { readonly kind: 'windows'; readonly windows: readonly TimeWindow[]; readonly dueDates: readonly CalendarDate[] }
    | { readonly kind: 'range'; readonly from: Date; readonly to: Date; readonly days: CalendarDateRange };
  // GetEquipmentMaintenanceHistoryQuery(equipmentId: Identity, shifts: ShiftRef[] | null, range: { from: Date; to: Date } | null)
  ```

- [ ] **Step 1: Failing handler tests.** Use in-memory repositories and a stub `ShiftCalendarReader` with
  `صبح 1405/07/06` = [06:00, 18:00) and `شب 1405/07/06` = [18:00, 07/07 06:00), `شب 1405/07/08` likewise. Set up a
  weekly item from 1405/07/01, the 07/01 due date done at 1405/07/06 10:00, and today 1405/07/16.
  - `shifts: [صبح 07/06, شب 07/08]` → the job and the missed 07/08 entry.
  - `shifts: [شب 07/06]` → `[]`.
  - `shifts: []` → `[]`, and `windowsOf` is not called with anything that yields windows.
  - A job at 1405/07/09 02:00 with `shifts: [شب 07/08]` → in; due date 07/09 → not in.
  - `range` 07/05 00:00 – 07/10 23:59:59.999 (Tehran) → today's result for that range.
  - No selection → every entry, as today.
- [ ] **Step 2:** Run (`make sh`, then `npx jest …/get-equipment-maintenance-history`). Expected: FAIL.
- [ ] **Step 3:** Implement as the spec's Design says. Missed occurrences for `windows` come from
  `occurrencesMissedIn(CalendarDateRange.between(min, max), today)`, narrowed to `dueDates`. Run. Expected: PASS.
- [ ] **Step 4: Failing HTTP tests:**
  - `POST …/maintenance-history/search` returns 200 for a `PM_SCHEDULE_ROLES` user, with `{}`, with `{ shifts }` and with
    `{ from, to }`.
  - `GET …/maintenance-history` returns 404.
  - `{ shifts, from, to }` returns 400.
  - `{ from }` alone returns 400.
  - 401 shifts returns 400.
  - `date: '1405-07-06'` returns 400.
- [ ] **Step 5:** Implement the DTO and `@Post(':id/maintenance-history/search') @HttpCode(200)`. Run. Expected: PASS.
- [ ] **Step 6:** Run `make lint`, `make lint-architecture`, `make lint-swagger`, `make run-unit-tests` and
  `make run-integration-tests` in `backend/`. Expected: clean. Commit:
  `feat(maintenance): filter the PM history by shifts`.

### Task 3 (main session): sync the API contract

- [ ] **Step 1:** Run `make fix-violations`, then `make sync-api-contract` from the root.
- [ ] **Step 2:** Check `frontend/api/openapi.json`: `POST /equipment/{id}/maintenance-history/search` exists with
  `shifts`, `from` and `to`, and the GET is gone. Commit: `chore(api): contract for the PM history shift filter`.

### Task 4 (frontend-engineer): gateway and history section

**Files:**
- Modify: `frontend/src/app/core/maintenance/equipment-gateway.ts` and its spec
- Modify: `frontend/src/app/features/pm-plans/pm-history-section.ts`, its spec, `history-filter.ts`,
  `history-filter.spec.ts`
- Modify: `frontend/src/app/features/pm-plans/equipment-folder-page.spec.ts` (its history requests)
- Modify: `frontend/a11y/accessibility.spec.ts` (stub the POST and the calendar reads)

**Interfaces:**
- Consumes: #203's `TimeFilterDialog`, `TimeFilterDialogData`, `AppTimeFilter`, `timeFilterChip`, `timeFilterCount` and
  `TIME_FILTER_FIELD`; `ShiftSchedulingGateway.days(from, to)` and `.recentShifts(preset)`; the regenerated client.
- Produces: `EquipmentGateway.maintenanceHistory(id: string, filter?: AppTimeFilter): Observable<AppMaintenanceHistoryEntry[]>`.

- [ ] **Step 1:** Read `frontend/CLAUDE.md`, `core/CLAUDE.md`, `ui/CLAUDE.md`, and `features/pm-plans/CLAUDE.md` if
  any. Invoke `cablan-design-system`.
- [ ] **Step 2: Failing gateway tests** (`HttpTestingController`):
  - no filter → `POST /api/equipment/e1/maintenance-history/search` with `{}`;
  - `{ kind: 'shifts', shifts }` → `{ shifts }`;
  - `{ kind: 'range', from, to }` → `{ from, to }`.
- [ ] **Step 3:** Implement. Run `make run-unit-tests`. Expected: PASS.
- [ ] **Step 4: Failing section tests:**
  - «از تاریخ» and «تا تاریخ» are gone.
  - A «بازه زمانی» button opens `TimeFilterDialog`.
  - A two-shift result asks for the history with those shifts, and shows one chip whose removal reads it again
    unfiltered.
  - The search and specialty filters still narrow the rows on the page.
  - The section opens unfiltered.
  - After a deletion, the history is read again with the same filter.
- [ ] **Step 5:** Implement. Run. Expected: PASS.
- [ ] **Step 6:** Look at the equipment folder's «سابقه PM» at 375px and 1280px, in both colour schemes. Check that focus
  goes into the dialog and back to «بازه زمانی».
- [ ] **Step 7:** Run `make lint`, `make lint-styles`, `make format`, `make run-unit-tests` and
  `make lint-accessibility` in `frontend/`. Expected: clean. Commit:
  `feat(maintenance): «بازه زمانی» on the PM history`.

### Task 5 (main session): done

- [ ] **Step 1:** Review the whole branch and run `make run-guardrails`. Then run the acceptance suite: either all of
  it, or `make acceptance-scope`'s floor plus `maintenance-management` and `shift-scheduling`. Expected: green, with
  the new rule and today's range scenarios passing.
- [ ] **Step 2:** Write the run record as the root `CLAUDE.md` says.
