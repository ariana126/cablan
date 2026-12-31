# Shift-based «بازه زمانی» in an equipment's PM history

**Status:** agreed with the stakeholder, 2026-12-31.
**Plan:** [the implementation plan](../plans/2026-12-31-shift-time-filter-pm-history.md).
**Scenarios:** [recording-maintenance-execution.feature](../../../acceptance-tests/specs/maintenance-management/recording-maintenance-execution.feature),
the rule tagged `@planned @task-shift-time-filter-pm-history`.
**Must be finished first: #203, #206.** These are `shift-time-filter-audit-log` and `shift-time-filter-boms`.
- #203 provides the time-filter dialog, `GET shift-calendar/recent-shifts` and `ShiftCalendarReader.windowsOf`.
- #206 opens the shift calendar's read endpoints to every role, so the PM history's readers can use the dialog. The
  dialog also keeps selections across day ranges.
- Its presets come from `shift-presets-day-week-month`. If that task lands later, the dialog shows whatever presets
  are on `main`; this task depends on none of them.

## Context

An equipment's PM history («سابقه تعمیرات», the «سابقه PM» table in the equipment folder, issue #114,
`PmHistorySection`) is read through `GET equipment/:id/maintenance-history?from&to` by `PM_SCHEDULE_ROLES`. Its
«از تاریخ» / «تا تاریخ» fields are whole days. A job is placed by its Tehran performed day, and a missed occurrence by
its due date (`CalendarDateRange`, `Occurrences.occurrencesMissedIn(range, today)`).

The technical manager wants to see which jobs were done in one or more chosen shifts, and which due dates were left
undone.

## What was agreed

1. In an equipment's PM history, the «بازه زمانی» button opens the shared dialog and replaces today's day range. The
   dialog offers «بر اساس شیفت» or «بازهٔ دلخواه», with the presets «شیفت جاری», «شیفت قبلی», «روز قبلی», «هفته قبلی»
   and «ماه قبلی».
2. A job done appears when its performed time lies in one of the selected shifts.
3. An undone due date appears when its due day is one of the days that have a selected shift.
4. Assumption on the card: the page opens as today, with no time filter.

## Goals

- The history filters by any set of shifts, or by a free date-and-time range, on the server's calendar.

## Non-goals

- Who may read the history (`PM_SCHEDULE_ROLES`, unchanged). Calendar read access comes from #206.
- What counts as missed, the order of entries, deletion and recording: all unchanged.
- The other PM pages (due dates, dashboard, overview). They stay day-based, as agreed in the first proposal.

## Anti-goals

- **Placing a missed occurrence by a shift's time.** A due date has no time of day. It belongs to a day, so the rule is
  "a shift of that day was chosen".
- **Many shifts in a URL.** A month of shifts, or a selection kept across ranges, can't safely travel in a request line.

## Approaches

1. **`POST equipment/:id/maintenance-history/search` with `{ shifts?, from?, to? }`, replacing the GET (chosen).**
   - maintenance resolves `shifts` with `ShiftCalendarReader.windowsOf`.
   - Jobs are kept by `performedAt` inside a window. Missed occurrences are kept by due date in the set of the refs'
     dates.
   - The free range becomes instants: jobs by `performedAt` in `[from, to]`, missed occurrences by due date from
     `from`'s Tehran day to `to`'s Tehran day.
   - *For:* no URL limit; one endpoint; the same shape as the QC task's reads.
   - *Against:* the GET's callers change: the frontend gateway, and the acceptance helpers that read the history.
2. **Keep the GET and add a POST only for shifts.**
   - *For:* no caller changes.
   - *Against:* two reads of one resource, with two meanings of a range (days vs instants), and the page would only
     use one of them. Rejected.
3. **`shifts` as a query parameter on the GET.**
   - *Against:* too long for a request line (see Anti-goals). Rejected.

Approach 1 is chosen.

## Design

### Backend (maintenance)

- **The selection.** `GetEquipmentMaintenanceHistoryQuery.range` becomes `selection: PmHistorySelection | null`, a new
  value in `application/queries/get-equipment-maintenance-history/pm-history-selection.ts`:
  ```ts
  type PmHistorySelection =
    | { kind: 'windows'; windows: readonly TimeWindow[]; dueDates: readonly CalendarDate[] }
    | { kind: 'range'; from: Date; to: Date; days: CalendarDateRange };
  ```
  - `shifts` → `windows = windowsOf(shifts)`, and `dueDates` = the distinct `CalendarDate`s of the refs' `date`s. These
    are Jalali; convert them the way `CalendarDate` reads a Tehran day.
  - `from`/`to` → `days = CalendarDateRange.between(tehranDay(from), tehranDay(to))`.
  - `null`: every entry, as today.
- **The handler.**
  - Jobs:
    - `windows`: keep a job when `start <= performedAt < end` for one window.
    - `range`: keep it when `from <= performedAt <= to`.
  - Missed occurrences:
    - `windows`: compute `occurrencesMissedIn(CalendarDateRange.between(min(dueDates), max(dueDates)), today)`, then
      keep those whose due date is in `dueDates`. With `dueDates` empty there are none.
    - `range`: `occurrencesMissedIn(days, today)`.
  - The handler gains `ShiftCalendarReader`; it calls it only when `shifts` is given.
  - Order and read model are unchanged.
- **HTTP.** `POST /api/equipment/:id/maintenance-history/search`, with `PM_SCHEDULE_ROLES` and `@HttpCode(200)`. It
  replaces `GET …/maintenance-history`.
  - The body is `MaintenanceHistorySearchDto`: `shifts?: { date; name }[]` (at most 400; `date` matching
    `^\d{4}/\d{2}/\d{2}$`; `name` non-empty; `[]` matches nothing), and `from?`, `to?` (ISO instants, both or neither,
    `from <= to`).
  - `shifts` together with `from`/`to` is a `400 validation-error`, and so is one bound alone.
  - The answer is unchanged.
  - The shift DTO is maintenance's own; the QC task adds a `QcShiftFilterDto`. If that task is already on `main`, reuse
    one shared `ShiftFilterDto` in `maintenance/infrastructure/http/` instead of a second copy.

### Frontend

- `core/maintenance/equipment-gateway.ts`: `maintenanceHistory(id, filter?: AppTimeFilter)` posts `{ shifts }` for a
  shift filter, `{ from, to }` for a range, or `{}` with no filter. `MaintenanceHistoryRange` goes.
- `features/pm-plans/pm-history-section.ts`:
  - The «از تاریخ» / «تا تاریخ» fields and `rangeForm` go.
  - A «بازه زمانی» button opens `TimeFilterDialog`. The button is named from `TIME_FILTER_FIELD` and shows the count
    while a filter is set. `loadDays` and `loadPreset` come from `ShiftSchedulingGateway`.
  - The filter shows as one chip among its active filters (`timeFilterChip`), removable, and «پاک کردن فیلترها» clears
    it.
  - The section opens with no time filter.
  - `rangeChosen` becomes "a time filter is set". `history-filter.ts#historyRange` goes.
- The a11y spec stubs the POST and the calendar reads wherever a state shows the folder.

### Acceptance tests (door: the API, as for the whole history)

- `screenplay/maintenance-management/maintenance-history.ts` (`ViewMaintenanceHistory`) and every helper that reads
  `equipment/:id/maintenance-history` post to `…/search` instead.
  - Today's day range «با بازه "1405/07/05" تا "1405/07/10"» is sent as the Tehran start of the first day and the end
    (`23:59:59.999`) of the last, which keeps today's scenarios true.
  - `common/maintenance-history-view-context.ts` notes either the range or the shifts. That way the follow-up reads by
    the System Admin use the same selection.
- New definitions replace the pending ones (`shift-time-filter-pm-history.planned.steps.ts`):
  - `{actor} سابقه تعمیرات {equipmentName} را با فیلتر شیفت های {string} مشاهده می کند`: it splits the text on «،» and
    reads each part as «<name> <date>».
  - `تخصص فعالیت {string} {string} باشد`: the «و …» form after the shift program in a rule background. It shares the
    function of the existing `اینکه تخصص فعالیت {string} {string} باشد`.

## Technical decisions

1. **A POST body replaces the GET** (Approach 1).
2. **A missed occurrence matches by its due date being one of the selected shifts' dates.** This is the agreed rule. A
   shift's date is the day its shift day started on, so the night of 1405/07/08 selects due date 1405/07/08.
3. **Jobs match by their exact `performedAt`** against the half-open windows of the shifts.
4. **Missed occurrences for a shift selection are computed over the span from the first to the last date, then
   narrowed to the chosen dates.** This reuses `occurrencesMissedIn` unchanged.
5. **The free range becomes instants for jobs and Tehran days for due dates.** The dialog gives a date and a time; a
   due date has no time.
6. **The window filter is applied in the handler**, as today's day filter is. A history is one equipment's records,
   loaded whole already.

## Decided by the technical person

- **Read access to the shift calendar** (asked for the BOM pages; it applies here). The read endpoints
  `GET shift-calendar/days`, `GET shift-calendar/current` and `GET shift-calendar/recent-shifts` get
  `SHIFT_CALENDAR_READER_ROLES`, which is every authenticated role. `PUT shift-calendar/days/:date` and every
  shift-program endpoint keep `SHIFT_PLANNER_ROLES`.
  - Reason: the timetable is operational, non-personal data. Writes stay with the planners, and one reader list serves
    the BOM pages and the three follow-up filter tasks.
  - #206 builds it. This task relies on it so that a technician among `PM_SCHEDULE_ROLES` can open the dialog.

## Testing

- **Handler:**
  - A job at 1405/07/06 10:00 is in for «صبح 1405/07/06» and out for «شب 1405/07/06».
  - The missed due date 1405/07/08 is in for «شب 1405/07/08».
  - `shifts: []` gives nothing.
  - A free range from 07/05 00:00 to 07/10 23:59:59.999 gives today's result.
- **HTTP:** 200 for a `PM_SCHEDULE_ROLES` user. The GET is gone (404). The invalid bodies above give 400.
- **Frontend:** the button, the dialog, the chip, the POST body, and that the section opens unfiltered.
- **Acceptance:** the rule below, plus today's range scenarios, over HTTP.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/maintenance-management/recording-maintenance-execution.feature | rule | "سابقه تعمیرات با یک یا چند شیفت فیلتر می شود؛ کار انجام شده با زمان انجامش و موعد انجام نشده با روز موعدش انتخاب می شود" | new | - | - |
