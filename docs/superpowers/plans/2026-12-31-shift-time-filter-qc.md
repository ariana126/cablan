# Shift-based «بازه زمانی» on the inspection dashboard and the QC records Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The QC dashboard and the QC records filter by shifts, a shift preset or a free range through the shared
«بازه زمانی» dialog. The dashboard opens on «روز قبلی», and it measures gaps only inside stretches of consecutive
selected shifts.

**Architecture:** The framework port `ShiftCalendarReader` gains `recentShifts(preset)`. maintenance turns shifts or a
preset into windows, merges touching windows into stretches (`QcSelection`), filters records by the windows, and has
`qcDashboardOf` measure intervals per stretch. The two reads become POSTs with `shifts` (and, on the dashboard,
`preset`). The pages host #203's `TimeFilterDialog`.

**Tech Stack:** NestJS + CQRS + Prisma (raw SQL reader), Angular 22 zoneless + Material + Signal Forms, Cucumber +
Serenity/JS Screenplay (REST).

**Spec:** [docs/superpowers/specs/2026-12-31-shift-time-filter-qc-design.md](../specs/2026-12-31-shift-time-filter-qc-design.md)

**Must be finished first: #203, #206, #207.** These are `shift-time-filter-audit-log`, `shift-time-filter-boms` and
`shift-presets-day-week-month`. Start only once all three are on `main`. This plan uses:
- `TimeFilterDialog`, `AppTimeFilter`, `timeFilterChip`, `timeFilterChipLabel` and `TIME_FILTER_FIELD` (whose label is
  «بازه زمانی»);
- `ShiftSchedulingGateway.days` and `.recentShifts`;
- `ShiftCalendarReader.windowsOf`;
- the preset values `current | previous | previous-day | previous-week | previous-month`;
- calendar reads open to every role;
- the dialog keeping selections across day ranges.

## Global Constraints

- The text of `.feature` files is agreed: no agent changes it.
- maintenance reaches the calendar only through `ShiftCalendarReader`. "Now" comes only from `Clock`, never from
  `new Date()`.
- Filters: an absent filter means unfiltered; `shifts: []` matches nothing; at most 400 shifts; `date` matches
  `^\d{4}/\d{2}/\d{2}$`; `name` is a non-empty string.
- Stretches are half-open `[start, end)`. Windows that touch (one's `end` equals the next one's `start`) merge into one
  stretch.
- Roles stay `QC_MANAGER_ROLES`.
- Copy (exact): the notice «فاصلهٔ بین شیفت‌های جدا از هم حساب نشده است.»; the button «بازه زمانی».
- The API client is refreshed only by `make sync-api-contract` (main session).
- Persian and RTL, logical CSS only, design tokens, phones at 360–390px, AXE + WCAG AA.

## The contract

- **Replaced:** `GET /api/qc-executions/dashboard` → **`POST /api/qc-executions/dashboard`**.
  - Body: `{ preset?, shifts?, from?, to?, equipmentId?, activityId?, performedById?, trackingNumber? }`.
  - At most one of `preset`, `shifts` or the `from`+`to` pair. With none of them, the default is `preset: 'previous-day'`.
  - If the default resolves to `[]`, the read falls back to the last 24 hours, with `preset` and `shifts` set to `null`.
  - The answer adds `preset: string | null`, `shifts: {date,name}[] | null`, `separateShifts: boolean` and
    `endsNow: boolean`.
  - `period` is removed.
- **Replaced:** `GET /api/qc-executions` → **`POST /api/qc-executions/search`**.
  - Body: today's query fields plus `shifts?`. Sending `shifts` together with `from`/`to` is a 400.
  - The answer is unchanged.
- Errors: a 400 `validation-error` names the field at fault.

## Review Focus

1. **Morning and night of one day, with an explicit «تعطیل» between them:** they form two stretches, so
   `separateShifts` is true and no gap across the closed time is counted.
2. **A running shift that is selected by hand (not via a preset):** the stretch is clipped to now, and `endsNow` is true.
3. **No shift program, dashboard opened:** the last 24 hours are shown, not an empty dashboard.
4. **The equipment's QC folder** (it embeds `QcExecutionHistory`): its fixed equipment filter still applies alongside
   the new time filter.
5. **A free range ending at 23:59:59.999:** a record at 23:59:30 is in, as today (`to + 1 ms`).

---

### Task 1 (qa-engineer): acceptance automation (red)

**Files:**
- Modify: `acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature`,
  `acceptance-tests/specs/quality-control/qc-execution-history.feature`
- Delete: `acceptance-tests/step-definitions/quality-control/shift-time-filter-qc.planned.steps.ts`
- Modify: `acceptance-tests/screenplay/quality-control/qc-dashboard.ts`, `qc-api.ts`, `qc-history.ts` (and any helper that
  builds a `GET qc-executions…` URL, e.g. `qc-execution.ts`)
- Modify: `acceptance-tests/step-definitions/quality-control/inspection-monitoring-dashboard.steps.ts`,
  `qc-execution-history.steps.ts`

**Interfaces:**
- Consumes: `recentShiftsPresetNamed(label)` from `screenplay/shift-scheduling/recent-shifts.ts` (#207).
- Produces: `QcDashboardView.preset?: string`, `QcDashboardView.shifts?: string`, the read model's `separateShifts:
  boolean`, and `parseShiftRefs(text: string): { date: string; name: string }[]`. That last function splits the text
  on «،», trims each part, and reads each one as «<name> <date>».

- [ ] **Step 1:** Read `acceptance-tests/CLAUDE.md` and the quality-control screenplay `CLAUDE.md` if there is one.
  Invoke `handbook:screenplay-guideline`.
- [ ] **Step 2:** Edit the feature files:
  - In `inspection-monitoring-dashboard.feature`, delete the scenario «فرستادن دوباره همان ثبت مراجعه تازه ای نمی سازد»,
    which is replaced.
  - In the same file, delete the scenario «در بازه آماده پایان بازه همین لحظه است», which is removed.
  - Remove only the tags `@planned @task-shift-time-filter-qc` from the changed scenario and the three new rules.
  - Change no other text.
- [ ] **Step 3:** Change the dashboard's read to `PostRequest.to('qc-executions/dashboard').with(body)`. Build `body` from
  the view:
  - `preset` comes from `recentShiftsPresetNamed`.
  - `shifts` comes from `parseShiftRefs`.
  - `from`/`to` are as today.
  - Filters are ids, as today.
  - `period` and its map go.
- [ ] **Step 4:** Change the records' read to `POST qc-executions/search` with the same fields in a body, plus `shifts`.
  Every caller that read `GET qc-executions?…` uses it.
- [ ] **Step 5:** Add these steps:
  - `Given('مراجعات زیر ثبت شده باشند', (table: DataTable) => …)`. This is the «و …» form used in a rule background
    after the shift program. It does the same as the existing `اینکه مراجعات زیر ثبت شده باشند`, so share its
    function.
  - `{actor} داشبورد پایش بازرسی را با بازه آماده {string} مشاهده می کند`
  - `{actor} داشبورد پایش بازرسی را با فیلتر شیفت های {string} مشاهده می کند`
  - `Then('روی داشبورد گفته شود که فاصله بین شیفت های جدا از هم حساب نشده است')`, which ensures the noted
    `separateShifts` equals `true`.
  - `{actor} سوابق فعالیت های QC را با فیلتر شیفت های {string} مشاهده می کند`. It sets the same notes as the other
    records reads.

  Then delete `{actor} داشبورد پایش بازرسی را با بازه {string} مشاهده می کند` if nothing uses it any more.
- [ ] **Step 6:** Delete the planned steps file and run `make acceptance-tests/check-steps`. Expected: no undefined or
  ambiguous step. Then run `make lint` and `make typecheck` in `acceptance-tests/`. Expected: clean.
- [ ] **Step 7:** Commit: `test(qc): automate the shift filter on the dashboard and the records`.

### Task 2 (backend-engineer): the port's `recentShifts`

**Files:**
- Modify: `backend/src/framework/application/shift-calendar-reader.ts`
- Modify: `backend/src/modules/shift-scheduling/…/shift-calendar-reader.binding.ts` and its spec
- Modify: every other `extends ShiftCalendarReader`. Find them with grep; one is
  `backend/src/modules/audit-logging/application/support/in-memory-shift-calendar-reader.ts`.

**Interfaces:**
- Produces:
  ```ts
  export type ShiftPreset = 'current' | 'previous' | 'previous-day' | 'previous-week' | 'previous-month';
  abstract recentShifts(preset: ShiftPreset): Promise<ShiftRef[]>;
  ```

- [ ] **Step 1: Failing binding test.** Use a calendar with the 1-day program from 1405/07/01 06:00 (صبح 06–18, شب
  18–06) and a clock at 1405/07/02 20:00. `recentShifts('previous-day')` →
  `[{date:'1405/07/01',name:'شب'},{date:'1405/07/02',name:'صبح'}]`. `recentShifts('current')` →
  `[{date:'1405/07/02',name:'شب'}]`. With no program → `[]`.
- [ ] **Step 2:** Run `make sh`, then `npx jest <binding spec>`. Expected: FAIL.
- [ ] **Step 3:** Implement it in the binding: `ShiftCalendarLoader` inside `unitOfWork.readOnSnapshot`, then `Clock`,
  then the domain's `recentShifts`. Add `recentShifts` to the in-memory readers; they take the refs per preset in their
  constructor and return `[]` by default.
- [ ] **Step 4:** Run the test. Expected: PASS. Then run `make lint`, `make lint-architecture` and
  `make run-unit-tests` in `backend/`. Expected: clean.
- [ ] **Step 5:** Commit: `feat(framework): the shift calendar port resolves presets`.

### Task 3 (backend-engineer): selection, filter and the dashboard's arithmetic

**Files:**
- Create: `backend/src/modules/maintenance/domain/value/qc-selection.vo.ts` and spec
- Modify: `backend/src/modules/maintenance/domain/qc-dashboard.ts` and `qc-dashboard.spec.ts`
- Modify: `backend/src/modules/maintenance/application/service/qc-execution-filter.ts` and spec
- Modify: `backend/src/modules/maintenance/infrastructure/persistence/qc-execution.reader.ts` (and its integration spec),
  `application/support/in-memory-qc-execution-reader.ts`
- Delete: `backend/src/modules/maintenance/domain/value/qc-dashboard-range.vo.ts` and spec. Their exception stays,
  renamed as needed.

**Interfaces:**
- Produces:
  ```ts
  export class QcSelection extends ValueObject {
    readonly stretches: readonly TimeWindow[]; readonly to: Date; readonly separate: boolean; readonly endsNow: boolean;
    static ofWindows(windows: readonly TimeWindow[], now: Date): QcSelection;
    static ofRange(from: Date, to: Date): QcSelection;          // one stretch [from, to + 1 ms), endsNow false
    static lastHours(hours: number, now: Date): QcSelection;    // [now - hours, now], endsNow true
  }
  // QcDashboardScope: { selection: QcSelection; equipmentId: string | null; activityId: string | null }
  // QcExecutionCriteria / QcExecutionFilter: + windows: readonly TimeWindow[] | null
  ```

- [ ] **Step 1: Failing `QcSelection` tests:**
  - Two windows `[06:00,18:00)` and `[18:00,06:00)` → one stretch, `separate` false.
  - Morning windows of two days → two stretches, `separate` true.
  - A window that ends after `now` → clipped to `now`, `to` = now, `endsNow` true.
  - A window starting after `now` → dropped.
  - `ofRange(a, b)` → `[a, b+1ms)`, `to` b.
  - `[]` → no stretches; `to` = now.
- [ ] **Step 2: Failing `qcDashboardOf` tests** (domain, no I/O):
  - Visits at 07/02 08:00, 12:00 and 07/03 08:00, 10:00 with two stretches (the mornings) → visitCount 4, average 180,
    max 240. The visit at 07/03 08:00 has `minutesSincePreviousVisit` null.
  - The per-activity intervals of the same data → average 180, max 240.
  - One stretch `[07/02 06:00, 07/02 18:00)` with a visit at 10:00 → `minutesSinceLastVisit` 480.
  - A record outside every stretch is not counted.
- [ ] **Step 3:** Run `npx jest src/modules/maintenance/domain`. Expected: FAIL.
- [ ] **Step 4:** Implement `QcSelection`. In `qcDashboardOf`, replace the `from`/`to` clip with "inside a stretch". Make
  `intervalsBetween` take moments grouped by stretch and pool the gaps. Reset `lastOfEquipment` at each stretch.
  Measure `minutesSinceLastVisit` to `selection.to`.
- [ ] **Step 5:** Run. Expected: PASS.
- [ ] **Step 6: Failing filter/reader tests.**
  - In-memory reader:
    - `windows` with two windows admits only records inside them, with each end exclusive.
    - `windows: []` admits nothing.
    - `null` admits everything.
  - Prisma integration spec: the same three cases for both `matching` and `visitRecords`.
- [ ] **Step 7:** Implement. In Prisma, add `(o.performed_at >= ${start} AND o.performed_at < ${end}) OR …` as one
  condition, and `FALSE` for `[]`. Run. Expected: PASS.
- [ ] **Step 8:** Run `make lint`, `make lint-architecture`, `make run-unit-tests` and `make run-integration-tests` in
  `backend/`. Commit: `feat(qc): measure the dashboard per stretch of consecutive shifts`.

### Task 4 (backend-engineer): handlers and HTTP

**Files:**
- Modify: `backend/src/modules/maintenance/application/queries/get-qc-dashboard/get-qc-dashboard.query.ts`,
  `.handler.ts`, `.handler.spec.ts`, `qc-dashboard.read-model.ts`
- Modify: `backend/src/modules/maintenance/application/queries/get-qc-execution-history/*.query.ts`, `.handler.ts`,
  `.handler.spec.ts`
- Modify: `backend/src/modules/maintenance/infrastructure/http/controllers/qc-execution/qc-execution.controller.ts`,
  `dto/qc-dashboard-query.dto.ts` (becomes `qc-dashboard-request.dto.ts`), `dto/qc-execution-query.dto.ts` (becomes
  `qc-execution-search.dto.ts`), `dto/qc-dashboard.dto.ts`, `qc-schemas.ts`
- Create: `dto/qc-shift-filter.dto.ts` (`QcShiftFilterDto`)
- Modify: the maintenance HTTP spec for qc-executions, and `backend/src/modules/maintenance/CLAUDE.md` (one line: QC
  reads take shifts through the port)

**Interfaces:**
- Consumes: Task 2's `recentShifts` and `ShiftPreset`; Task 3's `QcSelection` and the filter's `windows`.
- Produces: `QcDashboardCriteria = { preset: ShiftPreset | null; shifts: ShiftRef[] | null; from: Date | null; to: Date | null;
  equipmentId; activityId; performedById; trackingNumber }`. The read model adds `preset`, `shifts`, `separateShifts` and
  `endsNow`. `QcExecutionCriteria` adds `shifts: ShiftRef[] | null`.

- [ ] **Step 1: Failing handler tests** (in-memory readers, stub port, fixed `Clock`):
  - Nothing asked → `recentShifts('previous-day')` is called, and the answer has `preset: 'previous-day'` and the
    resolved `shifts`.
  - Nothing asked and the port answers `[]` → the 24-hour fallback, with `preset: null` and `shifts: null`.
  - `{ preset: 'current' }` → `endsNow` true.
  - `{ shifts: [a, b] }` → one `windowsOf` call with both refs.
  - Two of preset / shifts / range → `InvalidQcDashboardRange` naming the field.
  - History with `shifts` and `from` → refused.
  - History with `shifts` → `windows` set, and a record's `intervalMinutes` is still measured from a record outside the
    selection.
- [ ] **Step 2:** Run. Expected: FAIL. Implement. Run. Expected: PASS.
- [ ] **Step 3: Failing HTTP tests:**
  - The Inspection Manager gets 200 on `POST qc-executions/dashboard` with `{}` and on `POST qc-executions/search` with
    `{ shifts: [...] }`.
  - A Line Inspector gets 403 on both.
  - `GET qc-executions` and `GET qc-executions/dashboard` → 404.
  - 401 shifts → 400 on `shifts`.
  - `preset: 'today'` → 400 on `preset`.
  - `date: '1405-07-02'` → 400.
- [ ] **Step 4:** Implement the DTOs and controller methods. Use `@Post('dashboard')` and `@Post('search')`, both with
  `@HttpCode(200)`. Run. Expected: PASS.
- [ ] **Step 5:** Run `make lint`, `make lint-architecture`, `make lint-swagger`, `make run-unit-tests` and
  `make run-integration-tests` in `backend/`. Expected: clean. Commit:
  `feat(qc): shift and preset selection on the dashboard and records`.

### Task 5 (main session): sync the API contract

- [ ] **Step 1:** Run `make fix-violations`, then `make sync-api-contract` from the root.
- [ ] **Step 2:** Check `frontend/api/openapi.json`:
  - `POST /qc-executions/dashboard` and `POST /qc-executions/search` exist, with `shifts` and (on the dashboard)
    `preset`.
  - The GETs are gone.
  - `QcDashboard` has `preset`, `shifts`, `separateShifts` and `endsNow`.

  Commit: `chore(api): contract for the QC shift filter`.

### Task 6 (frontend-engineer): gateway, dashboard and records

**Files:**
- Modify: `frontend/src/app/core/qc/qc-executions-gateway.ts` and its spec
- Modify: `frontend/src/app/features/qc-executions/qc-executions-page.ts`, `.html`, `.scss`, `.spec.ts`,
  `qc-dashboard-range.ts`, `qc-dashboard-range.spec.ts`, `qc-dashboard-labels.ts`
- Modify: `frontend/src/app/features/qc-executions/qc-execution-history.ts`, `qc-execution-history.spec.ts`,
  `qc-history-filters.ts`, `qc-history-filters.spec.ts`
- Modify: `frontend/src/app/features/qc-equipment/qc-equipment-folder-page.spec.ts` (its embedded records)
- Modify: `frontend/a11y/accessibility.spec.ts` (stub the two POSTs and the calendar reads)
- Modify: `frontend/src/app/features/qc-executions/CLAUDE.md` if present (the range band is gone)

**Interfaces:**
- Consumes:
  - from #203/#207: `TimeFilterDialog`, `TimeFilterDialogData`, `AppTimeFilter`, `timeFilterChip`,
    `timeFilterChipLabel`, `timeFilterCount`, `TIME_FILTER_FIELD`, `AppShiftPreset` and `AppShiftRef`;
  - from `shift-scheduling-gateway.ts`: `ShiftSchedulingGateway.days(from, to)` and `.recentShifts(preset)`;
  - the regenerated client.
- Produces:
  - `AppQcDashboardRange = { preset: AppShiftPreset } | { shifts: readonly AppShiftRef[] } | { from: string; to: string }`;
  - `AppQcDashboard` adds `preset: AppShiftPreset | null`, `shifts: readonly AppShiftRef[] | null`,
    `separateShifts: boolean` and `endsNow: boolean`;
  - `AppQcExecutionFilters.shifts?: readonly AppShiftRef[]`.

- [ ] **Step 1:** Read `frontend/CLAUDE.md`, `core/CLAUDE.md`, `ui/CLAUDE.md` and the qc-executions `CLAUDE.md`. Invoke
  `cablan-design-system`.
- [ ] **Step 2: Failing gateway tests** (`HttpTestingController`):
  - `dashboard({ range: { preset: 'previous-day' }, …blank })` posts `{ preset: 'previous-day' }` to
    `/api/qc-executions/dashboard`.
  - `{ shifts: [...] }` posts `shifts`.
  - `history({ shifts: [...] })` posts to `/api/qc-executions/search`.
  - The answer maps `separateShifts` and `endsNow`.
- [ ] **Step 3:** Implement. Run `make run-unit-tests`. Expected: PASS.
- [ ] **Step 4: Failing dashboard page tests:**
  - The first request is `{ preset: 'previous-day' }`.
  - The period toggle, «بازه دلخواه» and «اعمال بازه» are gone.
  - A «بازه زمانی» button opens `TimeFilterDialog`.
  - The applied-range line reads «بازه زمانی: روز قبلی» after the answer `{ preset: 'previous-day', shifts: […] }`.
  - A dialog result of two shifts sends `{ shifts }`.
  - When the answer has `separateShifts: true`, the status «فاصلهٔ بین شیفت‌های جدا از هم حساب نشده است.» shows, and
    it is absent otherwise.
  - With `endsNow` true, the time since the last visit reads «… پیش»; otherwise it reads «… پیش از پایان بازه».
  - «پاک کردن فیلترها» asks for `{ preset: 'previous-day' }` again.
- [ ] **Step 5:** Implement. Run. Expected: PASS.
- [ ] **Step 6: Failing records tests:**
  - «از تاریخ» and «تا تاریخ» are gone.
  - A «بازه زمانی» button and chip are there.
  - With no time filter, no `shifts`/`from`/`to` are sent.
  - A shift result sends `shifts`.
  - Removing the chip lifts it.
  - In the equipment's QC folder, `equipmentId` is still sent with `shifts`.
- [ ] **Step 7:** Implement. Run. Expected: PASS.
- [ ] **Step 8:** Look at the dashboard, the records tab and the equipment's QC folder at 375px and 1280px, in both
  colour schemes. Check that focus goes into the dialog and back to «بازه زمانی».
- [ ] **Step 9:** Run `make lint`, `make lint-styles`, `make format`, `make run-unit-tests` and
  `make lint-accessibility` in `frontend/`. Expected: clean. Commit:
  `feat(qc): «بازه زمانی» on the inspection dashboard and records`.

### Task 7 (main session): done

- [ ] **Step 1:** Do a whole-branch review and run `make run-guardrails`. Then run the acceptance suite: either the full
  suite, or `make acceptance-scope`'s floor plus `quality-control`, `shift-scheduling` and `audit-logging` (the port
  changed). Expected: green, with this task's blocks passing.
- [ ] **Step 2:** Write the run record as the root `CLAUDE.md` says.
