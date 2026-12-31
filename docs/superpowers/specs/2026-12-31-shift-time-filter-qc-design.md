# Shift-based «بازه زمانی» on the inspection dashboard and the QC records

**Status:** agreed with the stakeholder, 2026-12-31.
**Plan:** [the implementation plan](../plans/2026-12-31-shift-time-filter-qc.md).
**Scenarios:** [inspection-monitoring-dashboard.feature](../../../acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature)
and [qc-execution-history.feature](../../../acceptance-tests/specs/quality-control/qc-execution-history.feature), the
blocks tagged `@planned @task-shift-time-filter-qc`.
**Must be finished first: #203, #206, #207**, which are, between them, the tasks `shift-time-filter-audit-log` (#203: the time-filter dialog,
`GET shift-calendar/recent-shifts`, `ShiftCalendarReader.windowsOf`), `shift-time-filter-boms` (the shift calendar's read
endpoints open to every role, so the Inspection Manager can use the dialog; the dialog keeps selections across day
ranges) and `shift-presets-day-week-month` (the presets «شیفت جاری», «شیفت قبلی», «روز قبلی», «هفته قبلی», «ماه قبلی»
and the name «بازه زمانی»).

## Context

`/qc-executions` («پایش بازرسی حین تولید», issue #145) is read by the QC managers (`QC_MANAGER_ROLES`: System Admin,
Inspection Manager, Factory Manager). Today it has its own range band: «۲۴ ساعت اخیر» (the default), «۷ روز اخیر»,
«۳۰ روز اخیر», «بازه دلخواه», sent to `GET qc-executions/dashboard` as `period` or `from`/`to`. Its third tab holds the
QC records («سوابق فعالیت‌های QC», issue #119, component `QcExecutionHistory`, also used in an equipment's QC folder),
with date-only «از تاریخ» / «تا تاریخ» fields sent to `GET qc-executions`.

The Inspection Manager wants to look at the inspectors' visits in one or more chosen shifts, and on opening the
dashboard to see one whole day of work before the current shift.

## What was agreed

1. On the dashboard and in the QC records, a «بازه زمانی» button opening the shared dialog replaces today's date
   filter: «بر اساس شیفت» or «بازهٔ دلخواه», with the presets «شیفت جاری», «شیفت قبلی», «روز قبلی», «هفته قبلی»,
   «ماه قبلی».
2. The dashboard opens with «روز قبلی» instead of «۲۴ ساعت اخیر».
3. Intervals between visits are measured only inside consecutive selected shifts; the gap between two separate shifts
   is not counted. When the selected shifts are not consecutive, the page says that the gap between them was not
   counted.
4. «مدت گذشته از آخرین بازدید» runs to the end of the last selected shift, or to now if that shift is still running.
5. In the QC records a shift filter only narrows which records are shown; each record's interval from its previous one
   stays the real one, as today.
6. Assumption on the card: the QC records open as today (no time filter).

## Goals

- The dashboard and the records filter by any set of shifts, a preset or a free range, on the server's calendar.
- The dashboard's arithmetic measures gaps only inside each stretch of consecutive selected shifts, and says when the
  selection has more than one stretch.

## Non-goals

- Who may read the dashboard or the records: unchanged (`QC_MANAGER_ROLES`). Calendar read access comes from `shift-time-filter-boms`.
- The inspection recording side, the QC catalog, the equipment's assignments.
- Changing how a record's own interval is measured in the QC records (it stays over every record).
- Inspector figures (first/last visit, counts): they only follow which visits are inside the selection.

## Anti-goals

- **Presets on the browser's clock.** «روز قبلی» as the opening view is resolved by the server, so the acceptance test
  over HTTP checks the real rule.
- **A gap across a hole in the selection.** Choosing the morning of two days must never report a 20-hour gap.
- **Many shifts in a URL.** A month of shifts, or a selection kept across ranges (`shift-time-filter-boms`), is far beyond what a request
  line safely carries.

## Approaches

1. **POST bodies with `shifts` and `preset`; the dashboard resolves both through the framework port (chosen).**
   - The two reads become `POST qc-executions/dashboard` and `POST qc-executions/search`, bodies carrying today's
     filters plus `shifts` (and `preset` on the dashboard). maintenance resolves shifts to windows with
     `ShiftCalendarReader.windowsOf` and a preset to shifts with a new port method `recentShifts(preset)`, so the
     dashboard's default «روز قبلی» is a server rule.
   - *For:* no URL limit; the default and every preset tested over HTTP (this area's door); the dashboard can echo the
     shifts it used so the page's chip names them.
   - *Against:* the two GETs are replaced; our frontend gateway and the QC acceptance helpers change with them.
2. **Keep the GETs, `shifts` as a repeated query parameter.**
   - *For:* no method change.
   - *Against:* a month preset is 60–120 refs; with Persian names percent-encoded that is 4–8 KB, at nginx's default
     request-line limit, and the kept selections of `shift-time-filter-boms` go up to 400. Rejected.
3. **The page resolves «روز قبلی» itself and sends shifts; no `preset` on the API.**
   - *Against:* the opening view would be a browser rule the HTTP scenarios can't reach, and «بدون انتخاب بازه» would
     mean nothing to the API. Rejected.

Approach 1 is chosen.

## Design

### framework: the port

`backend/src/framework/application/shift-calendar-reader.ts` gains:

```ts
export type ShiftPreset = 'current' | 'previous' | 'previous-day' | 'previous-week' | 'previous-month';
/** The shifts a preset means now, on the server's clock; `[]` where no program covers now. */
abstract recentShifts(preset: ShiftPreset): Promise<ShiftRef[]>;
```

shift-scheduling's binding implements it with `ShiftCalendarLoader`, `Clock` and the domain's `recentShifts`
(`shift-presets-day-week-month` gives it these five values), exactly as `ListRecentShiftsHandler` does. Every other implementation of the port (the
in-memory ones in tests, e.g. audit-logging's `InMemoryShiftCalendarReader`) gains the method.

### maintenance: the selection

- A new value `QcSelection` (`domain/value/qc-selection.vo.ts`), what a read covers in time:
  - `stretches: readonly { start: Date; end: Date }[]`: half-open, in time order, **touching windows merged** (a window
    whose `start` equals the previous one's `end` joins it). Consecutive shifts make one stretch; a hole makes two.
  - `to: Date`: the end the figures are measured against.
  - `separate: boolean`: more than one stretch.
  - `QcSelection.ofWindows(windows: TimeWindow[], now: Date)`: stretches clipped to `now` (a stretch starting after
    now is dropped); `to = min(last window end, now)`; `endsNow = last window end > now`.
  - `QcSelection.ofRange(from: Date, to: Date)`: one stretch `[from, to + 1 ms)` (today's inclusive `to`), `to = to`,
    `endsNow = false`.
  - `QcSelection.lastHours(24, now)`: the fallback below.
- `QcExecutionFilter` gains `windows: readonly TimeWindow[] | null` beside `from`/`to`: a record is admitted when
  `start <= performedAt < end` for one of them; `[]` admits nothing; `null` is no window filter. Both readers (Prisma:
  an `OR` of `performed_at >= … AND performed_at < …` in the raw SQL conditions; in-memory) apply it. `from`/`to` with
  `windows` is refused by the handler, not the filter.
- `qcDashboardOf(scope, catalog, records)`: `QcDashboardScope` replaces `from`/`to` by `selection: QcSelection`
  (keeping `equipmentId`, `activityId`).
  - A record survives when it lies in one of `selection.stretches`.
  - Intervals (`intervalsBetween`) are measured **per stretch** and pooled: the gaps of each stretch's consecutive
    moments, all stretches' gaps together for the average (rounded once) and the maximum (floored). Fewer than two
    moments in every stretch → `null`. This holds for an equipment's visits and for each activity's records.
  - `QcVisit.minutesSincePreviousVisit` is `null` for the first visit of an equipment in each stretch.
  - `minutesSinceLastVisit` runs to `selection.to`.
- `GetQcDashboardHandler` resolves the request:
  - `shifts` → `windowsOf(shifts)` → `QcSelection.ofWindows(…, now)`; the answer's `shifts` are those sent.
  - `preset` → `recentShifts(preset)` → `windowsOf` → `ofWindows`; the answer echoes `preset` and the resolved `shifts`.
  - `from` and `to` → `QcSelection.ofRange`; `shifts: null`, `preset: null`.
  - nothing → as `preset: 'previous-day'`; **if that resolves to `[]`** (no shift program covers now) →
    `QcSelection.lastHours(24, now)` with `preset: null`, `shifts: null`, so a factory without a calendar keeps today's
    view.
  - More than one of `preset` / `shifts` / a range, or one range bound alone, or `from > to` → `400 validation-error`
    naming the field (reusing `InvalidQcDashboardRange`, its `periodWithRange` renamed for `preset`/`shifts`).
  - It reads the records with `QcExecutionFilter.of({ …, windows: selection's stretches as windows })`.
- `GetQcExecutionHistoryHandler` (the QC records): `shifts` → `windowsOf(shifts)` → `windows` on the filter; `from`/`to`
  as today; both together → `400`. Intervals stay `previousPerformedAt`, over every record (unchanged).
- `QcDashboardRange` and its `period` go (`QC_DASHBOARD_PERIODS`, `'24h' | '7d' | '30d'`).

### maintenance: HTTP

- **`POST /api/qc-executions/dashboard`** (replaces `GET`), `QC_MANAGER_ROLES`, `200`. Body `QcDashboardRequestDto`:
  `preset?` (the five values), `shifts?: { date: string; name: string }[]` (≤ 400, `date` `^\d{4}/\d{2}/\d{2}$`, `name`
  non-empty; `[]` matches nothing), `from?`, `to?` (ISO), `equipmentId?`, `activityId?`, `performedById?`,
  `trackingNumber?` (as today's query). The answer adds:
  - `preset: string | null`, `shifts: { date; name }[] | null`: what the answer covers.
  - `separateShifts: boolean`: the selection has more than one stretch, so gaps between them are not counted.
  - `endsNow: boolean`: `to` is the server's now (a running shift), so «… پیش» rather than «… پیش از پایان بازه».
  - `from`: the first stretch's start; `to`: `selection.to`.
- **`POST /api/qc-executions/search`** (replaces `GET /api/qc-executions`), `QC_MANAGER_ROLES`, `200`, same answer as
  today. Body: today's query fields plus `shifts?` (same rules).
- `GET qc-executions/filter-options` and `DELETE qc-executions/:id` unchanged. The shift DTO is a maintenance
  `QcShiftFilterDto`, like audit-logging's `AuditLogShiftFilterDto`.

### Frontend

- `core/qc/qc-executions-gateway.ts`: `history(filters)` posts to `search`; `AppQcExecutionFilters.shifts?:
  readonly AppShiftRef[]`. `dashboard(query)`: `AppQcDashboardRange` becomes
  `{ preset: AppShiftPreset } | { shifts: readonly AppShiftRef[] } | { from: string; to: string }`; `AppQcDashboard`
  adds `preset`, `shifts`, `separateShifts`, `endsNow`. `AppQcDashboardPeriod` goes.
- `features/qc-executions/qc-executions-page.ts` (the dashboard): the period toggle and the custom-range form go. A
  «بازه زمانی» button (named from `TIME_FILTER_FIELD`, count while set, as on the audit log) opens `TimeFilterDialog`
  with `loadDays`/`loadPreset` from `ShiftSchedulingGateway`. The page first asks `{ preset: 'previous-day' }`; the
  answer's `preset`/`shifts` become the `AppTimeFilter` the dialog opens on and the applied-range line, which reads
  `timeFilterChipLabel(filter)` (e.g. «بازه زمانی: روز قبلی»), or the range for a free range, or `appliedRangeLabel`
  for the 24-hour fallback. A dialog result sends `{ shifts }` or `{ from, to }`. «پاک کردن فیلترها» goes back to
  `{ preset: 'previous-day' }`.
  - When `separateShifts`, a notice under the range line (`role="status"`, `dialog-notice` style, `info` icon): «فاصلهٔ
    بین شیفت‌های جدا از هم حساب نشده است.»
  - `rangeIsPreset` becomes the answer's `endsNow`.
  - `qc-dashboard-range.ts` keeps only what the free range and the fallback label need.
- `features/qc-executions/qc-execution-history.ts` (the QC records, also in the equipment's QC folder): «از تاریخ» /
  «تا تاریخ» go; a «بازه زمانی» button opens the same dialog; a shift result sends `shifts`, a free range `from`/`to`;
  one chip via `timeFilterChip(filter)` among its active-filter chips, removable; it opens with no time filter, as
  today. `qc-history-filters.ts` carries `AppTimeFilter | undefined` instead of the two days.
- The a11y spec stubs `POST qc-executions/dashboard` and `search` and the calendar reads where a state opens these pages.

### Acceptance tests (door: the API, as for the whole area)

- `screenplay/quality-control/qc-dashboard.ts`: `POST qc-executions/dashboard` with a JSON body; `QcDashboardView`
  gains `preset?: string` (a Gherkin label, mapped with `recentShiftsPresetNamed` from
  `screenplay/shift-scheduling/recent-shifts.ts`) and `shifts?: string` («صبح 1405/07/02، شب 1405/07/02», split on «،»,
  each «<name> <date>»); `period` goes. The read model gains `separateShifts`.
- `screenplay/quality-control/qc-api.ts` / `qc-history.ts`: the records' read becomes `POST qc-executions/search` with
  the same fields in the body, plus `shifts`.
- New definitions replace the planned ones (`shift-time-filter-qc.planned.steps.ts`):
  - `مراجعات زیر ثبت شده باشند` (the «و …» form, after the shift program in a rule background; same function as the
    existing `اینکه مراجعات زیر ثبت شده باشند`)
  - `{actor} داشبورد پایش بازرسی را با بازه آماده {string} مشاهده می کند`
  - `{actor} داشبورد پایش بازرسی را با فیلتر شیفت های {string} مشاهده می کند`
  - `روی داشبورد گفته شود که فاصله بین شیفت های جدا از هم حساب نشده است` (`separateShifts` is `true`)
  - `{actor} سوابق فعالیت های QC را با فیلتر شیفت های {string} مشاهده می کند`
- `{actor} داشبورد پایش بازرسی را با بازه {string} مشاهده می کند` served only the removed «24 ساعت اخیر» scenario; it is
  deleted with it.

## Technical decisions

1. **POST bodies for both reads** (Approach 1): the selection can't fit a URL.
2. **A `preset` on the dashboard request, resolved by maintenance through the port**, so the opening «روز قبلی» is a
   server rule and the chip can name the shifts it used.
3. **The port gains `recentShifts`** rather than maintenance calling shift-scheduling: the port exists for modules that
   read the calendar, and the preset rules stay in shift-scheduling.
4. **Touching windows merge into one stretch**; consecutive means "the next starts where the previous ends". Two shifts
   of one day with closed time between them are separate.
5. **Gaps are pooled across stretches** for average and maximum, each stretch contributing its own gaps only.
6. **Per-activity intervals and each visit's "since previous" follow the same stretches**, so no figure on the page
   bridges a hole.
7. **A stretch is clipped to now**, so a running shift ends now, and «مدت گذشته از آخرین بازدید» runs to now.
8. **Fallback to the last 24 hours when «روز قبلی» resolves to nothing** (no shift program), so the dashboard is never
   empty merely because no calendar exists.
9. **A free range keeps its inclusive `to`** (`to + 1 ms` as a half-open stretch).
10. **The QC records keep measuring intervals over every record**; the shift filter is a window filter only.
11. **The `period` presets go entirely**, as the stakeholder replaced them.

## Decided by the technical person

- **Read access to the shift calendar** (asked for the BOM pages, applies here): the read endpoints `GET
  shift-calendar/days`, `GET shift-calendar/current` and `GET shift-calendar/recent-shifts` get
  `SHIFT_CALENDAR_READER_ROLES`, every authenticated role; `PUT shift-calendar/days/:date` and every shift-program
  endpoint keep `SHIFT_PLANNER_ROLES`. Reason: the timetable is operational, non-personal data; writes stay with the
  planners, and one reader list serves the BOM pages and the three follow-up filter tasks. `shift-time-filter-boms` builds it;
  this task relies on it so the Inspection Manager's dialog reads days and presets.

## Testing

- Domain: `QcSelection` (merging, clipping to now, `separate`, `endsNow`); `qcDashboardOf` with two stretches (no
  bridging gap, per activity too, visit "since previous" `null` at each stretch start); `minutesSinceLastVisit` to
  `selection.to`.
- Handlers: each request form resolves as above; nothing asked with no program → 24-hour fallback; invalid
  combinations → 400; the history handler passes windows and leaves intervals over every record.
- Readers: Prisma integration for `windows` (two windows, `[]`, end exclusive).
- HTTP: both POSTs 200 for the Inspection Manager; the old GETs are gone (404).
- Frontend: the button, the dialog, the opening chip «بازه زمانی: روز قبلی», the notice, «پاک کردن فیلترها».
- Acceptance: the blocks below, over HTTP.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature | scenario | "فرستادن دوباره همان ثبت در یک روز مراجعه تازه ای نمی سازد" | changed | "هر بار ثبت با هم یک مراجعه است و هر فعالیت آن جداگانه شمرده می شود" | "فرستادن دوباره همان ثبت مراجعه تازه ای نمی سازد" in rule "هر بار ثبت با هم یک مراجعه است و هر فعالیت آن جداگانه شمرده می شود" |
| acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature | scenario | - | removed | "آخرین بازدید آخرین مراجعه داخل بازه است و مدت گذشته از آن تا پایان بازه حساب می شود" | "در بازه آماده پایان بازه همین لحظه است" in rule "آخرین بازدید آخرین مراجعه داخل بازه است و مدت گذشته از آن تا پایان بازه حساب می شود" |
| acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature | rule | "داشبورد پایش بازرسی با بازه آماده «روز قبلی» باز می شود و مدت گذشته از آخرین بازدید تا پایان آخرین شیفت انتخاب شده یا اگر آن شیفت در جریان است تا اکنون حساب می شود" | new | - | - |
| acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature | rule | "داشبورد پایش بازرسی با یک یا چند شیفت فیلتر می شود و فاصله مراجعات فقط درون شیفت های پشت سرهم انتخاب شده حساب می شود" | new | - | - |
| acceptance-tests/specs/quality-control/qc-execution-history.feature | rule | "سوابق فعالیت های QC با یک یا چند شیفت فیلتر می شوند و فاصله هر سابقه همچنان از انجام قبلی واقعی آن است" | new | - | - |
