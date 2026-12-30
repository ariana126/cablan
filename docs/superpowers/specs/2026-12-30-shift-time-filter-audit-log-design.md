# A shift-based time filter, first on «رویدادهای سیستم»

- **Task:** `shift-time-filter-audit-log`
- **Date:** 2026-12-30
- **Plan:** [the implementation plan](../plans/2026-12-30-shift-time-filter-audit-log.md)
- **Agreed scenarios:** [audit-log-shifts.feature](../../../acceptance-tests/specs/audit-logging/audit-log-shifts.feature)
- **Builds on:** [audit-log-shifts](2026-12-29-audit-log-shifts-design.md) (each entry's shift, the single-shift filter,
  the framework port `ShiftCalendarReader`) and [shift-programs](2026-12-29-shift-programs-design.md) (the calendar).
- **Followed by** three tasks that reuse this filter: `shift-time-filter-boms`, `shift-time-filter-qc`,
  `shift-time-filter-pm-history`. They are not part of this task, but the filter is built so they can take it as it is.

## Intent and why

Now that the factory has shift programs, managers mostly want to look at what happened in **one shift or several
shifts**, either consecutive (night of the 16th, then morning of the 17th) or apart (night of the 16th and night of the
18th). Only now and then do they need a free range from a date and time to another date and time.

Today the time filters of the factory pages work midnight to midnight, and a large date-and-time band takes the top of
the page. The stakeholder found the first sketch with everything on the page too busy: the filter must not pull attention
from the list. This task builds the new filter and uses it first on the audit log («رویدادهای سیستم»).

## What was agreed

1. **The band of date and time fields above the list goes.** In its place, a **«زمان»** filter button sits beside
   «کاربر», «نوع رکورد» and «نوع رویداد» in the sheet's filter row. The separate «شیفت» button (one shift of one day)
   is folded into it and goes too.
2. **«زمان» opens a dialog with two modes:**
   - **«بر اساس شیفت»**, the default: the visitor picks a range of days (at most 31), then that range's shifts appear
     as toggle chips, one row per day, «تعطیل» included. Each chip is selected or released with one tap. Quick buttons
     «همه», «فقط صبح», «فقط عصر», «فقط شب» select many at once.
   - **«بازهٔ دلخواه»**: from a date and time to a date and time, as the page's range works today.
3. **Presets**, in the dialog:
   - «شیفت جاری»: from the start of the shift in progress until now.
   - «شیفت قبل»: the shift that ended before the current one.
   - «امروز», «۷ روز گذشته», «۳۰ روز گذشته»: by the factory's shift days, not midnight to midnight. A night shift that
     started yesterday belongs to yesterday.
4. **While the filter is on**, the button is highlighted and shows the number of shifts chosen, and one chip under the
   filter row says what is chosen, such as «زمان: شب ۱۴۰۵/۱۰/۱۶، شب ۱۴۰۵/۱۰/۱۸». The chip's ✕ lifts the filter.
5. The page opens with no time filter, as today. Who may see the page is unchanged.

The scenarios: several shifts, apart or consecutive, select exactly their entries, including an entry at 02:00 that
belongs to the previous night; «شیفت جاری» at 20:00 is the night shift so far; «شیفت قبل» is that day's morning shift.

## Goals

- One reusable time-filter dialog that the three follow-up tasks drop into their pages unchanged.
- A filter on any set of shifts, through the API and on the page, ANDed with the audit log's other filters.
- Presets that resolve on the server's clock, the same clock every other rule of the calendar uses.

## Non-goals

- The other pages (BOM list and dashboard, QC dashboard and history, PM history). Each is its own task.
- Showing the shift on rows elsewhere. The audit log already shows it.
- Changing how a free range's end is read (see Technical decision 6).
- Who may read the shift calendar. The preset endpoint has the calendar's roles (System Admin, Factory Manager), which
  are exactly the audit log's readers. The follow-up tasks settle access for their own pages.

## Anti-goals

- **A busy page.** Nothing of the filter but its button and its one chip stays on the page.
- **Presets on the browser's clock.** A preset resolved in the browser would disagree with the server's calendar and
  could not be tested over HTTP, which is this area's door.
- **One calendar load per shift.** A 31-day selection holds ~100 shifts; the calendar is loaded once per request.

## Approaches

1. **Shifts as a list on the API; presets resolved by shift-scheduling; the dialog in `ui/` fed by functions (chosen).**
   - The audit log's filter `shift` becomes `shifts: ShiftRef[]`. The port answers the windows of many shifts in one
     calendar load, and the existing OR over `occurredAt` windows does the rest.
   - A new read endpoint of shift-scheduling, `GET shift-calendar/recent-shifts?preset=…`, turns a preset into the list
     of shifts it means, on the server's clock. The page sends that list to the audit log like any selection.
   - The dialog is a `ui/` component that knows no gateway: the page passes it two functions (read days, resolve a
     preset), so any page can host it.
   - *For:* one rule per place (the calendar's rules stay in shift-scheduling), everything testable over HTTP, a chip
     that can name what a preset resolved to, reuse by the next three tasks with no change.
   - *Against:* a preset costs two requests (resolve, then list).
2. **Presets as a filter value of the audit log** (`filters.preset = 'current'`), resolved inside the list query.
   - *For:* one request.
   - *Against:* every page's list query would carry preset logic, or call shift-scheduling for it; the chip couldn't
     say which shift «شیفت جاری» was without a second request anyway.
3. **Resolve presets and windows in the browser** from `shift-calendar/current` and `/days`, sending `from`/`to`.
   - *Against:* the API's `to` is a whole calendar day, so a shift can't be expressed; non-consecutive shifts need many
     ranges; the area's tests go over HTTP and couldn't reach the rule.

Approach 1 is chosen.

## Design

### shift-scheduling: the preset endpoint

- **Domain:** a side-effect-free function `recentShifts(calendar: ShiftCalendar, preset: RecentShiftsPreset, now: Date):
  ShiftRef[]` in `domain/service/recent-shifts.ts`, with `RecentShiftsPreset = 'current' | 'previous' | 'today' |
  'last-7-days' | 'last-30-days'`. It returns distinct `{ date, name }` pairs in time order; a name is the Persian word
  for a preset name, as `ShiftCalendarReader` gives it.
  - `current`: the segment at `now` (`calendar.segmentAt`) with its day's date (`calendar.dayAt`). Closed time counts:
    at a closed hour it is that day's «تعطیل». `[]` when no program covers `now`.
  - `previous`: the latest segment that **ends at or before the current segment's start and is not closed time**
    (neither an explicit «تعطیل» nor a gap), looking back over at most the 7 shift days before the current one. `[]`
    when there is none.
  - `today`: every segment name of the shift day at `now` (all of its segments, closed time included).
  - `last-7-days` / `last-30-days`: every segment name of every shift day whose date lies from the date of the shift
    day at `now` minus 6 (or 29) calendar days through that date, closed time included. Day arithmetic uses
    `domain/tehran-time.ts` (a day later is the same clock time).
  - With no program covering `now`, every preset is `[]`.
- **Application:** `ListRecentShiftsQuery(preset)` and its handler load the calendar with `ShiftCalendarLoader` inside
  `unitOfWork.readOnSnapshot`, read `now` from `Clock`, and call `recentShifts`.
- **HTTP:** `GET shift-calendar/recent-shifts?preset=current|previous|today|last-7-days|last-30-days` on
  `ShiftCalendarController` (so `SHIFT_PLANNER_ROLES`), answering `200` with `{ date: string; name: string }[]`. A
  missing or unknown `preset` is a `400 validation-error`. A schema goes in `shift-scheduling-schemas.ts`.

### The framework port

`ShiftCalendarReader.windowsOf` changes from one shift to many:

```ts
/** Every stretch of those shifts, in time order; a day or name that doesn't exist adds nothing. */
abstract windowsOf(shifts: readonly ShiftRef[]): Promise<TimeWindow[]>;
```

The binding loads the calendar once and, for each ref with a valid Jalali date, collects the segments of
`daysBetween(date, date)` with that name. Windows of refs that repeat are not duplicated. The audit log is its only
caller; its in-memory double changes with it.

### audit-logging

- `ListAuditLogFilters.shift?: ShiftRef` becomes `shifts?: ShiftRef[]`. Absent means unfiltered; `[]` matches nothing,
  the same absent-versus-empty rule as the other list filters.
- The handler passes `occurredAtWindows: shifts && (await this.shiftCalendar.windowsOf(shifts))`. The repository is
  unchanged: it already ORs the windows and ANDs them with every other filter, and `[]` windows match nothing.
- **HTTP:** `POST /api/audit-log` → `filters.shifts?: { date, name }[]`, validated per item by the existing
  `AuditLogShiftFilterDto`, with `@IsArray()`, `@ArrayMaxSize(400)` and `@ValidateNested({ each: true })`. The field
  `shift` is removed; a request still sending it is a 400, like any unknown property.
- `from` and `to` stay as they are.

### Frontend

- **`ui/time-filter-dialog/`**, a dialog component with no gateway. Its data:
  ```ts
  interface TimeFilterDialogData {
    readonly current: AppTimeFilter | undefined;
    readonly loadDays: (from: string, to: string) => Observable<readonly AppShiftDay[]>; // YYYY-MM-DD
    readonly loadPreset: (preset: AppShiftPreset) => Observable<readonly AppShiftRef[]>;
  }
  type AppTimeFilter =
    | { kind: 'shifts'; shifts: readonly AppShiftRef[]; preset?: AppShiftPreset }
    | { kind: 'range'; from: string | undefined; to: string | undefined }; // ISO instants
  ```
  It closes with an `AppTimeFilter`, or with nothing.
  - A mode switch (`mat-button-toggle-group`, «بر اساس شیفت» | «بازهٔ دلخواه»); shift mode first, or the mode of the
    filter in use.
  - **Presets** as `matButton`s in a labelled group: «شیفت جاری», «شیفت قبل», «امروز», «۷ روز گذشته»,
    «۳۰ روز گذشته». A press resolves through `loadPreset` and closes the dialog with the result. An empty answer stays
    in the dialog with a `.dialog-notice`: «برای این بازه شیفتی تعریف نشده است.»
  - **Shift mode:** two day fields («از روز», «تا روز», `app-jalali-datetime-field` with `[withTime]="false"`),
    defaulting to today, the end not before the start and at most 31 days after it (errors in the form's schema). When
    both are valid, `loadDays` is asked (a new range cancels the old request). One row per date: the date in Persian
    digits, then a `mat-chip-listbox multiple` of the distinct names of that date's segments (two days on one date, or
    two segments with one name, give one chip). Quick buttons «همه», «فقط صبح», «فقط عصر», «فقط شب» **replace** the
    selection with all chips, or all chips of that name; one whose name no shown day has is disabled. A live line counts
    what is selected («۲ شیفت انتخاب شده»). «اعمال» needs at least one chip; otherwise it is refused with an alert.
    Selected chips of dates outside a new range are dropped.
  - **Range mode:** the two date-and-time fields and the range schema the page uses today (`dateRangeSchema`),
    «اعمال» applies them.
  - Loading and error states as the old shift dialog had them (progress bar, `app-error-banner` with retry).
- **`core/shift-scheduling/shift-scheduling-gateway.ts`** gains `recentShifts(preset)`, and `AppShiftPreset`.
  **`core/audit-log/audit-log-gateway.ts`**: `AppAuditLogFilters.shift` becomes `shifts?: readonly AppShiftRef[]`.
- **`features/audit-log/audit-log-page.ts`:**
  - The `filter-bar` band (presets, the two fields, «اعمال بازه», its «پاک کردن فیلترها») is removed, with
    `dateRangeForm`, `dateRangeModel` and `onPresetSelected`. The chips' «پاک کردن همه» and the empty state's action still
    clear everything.
  - `shiftFilter` becomes `timeFilter = signal<AppTimeFilter | undefined>(undefined)`, mapped into the list's filters:
    `shifts` for shift mode, `from`/`to` for range mode.
  - The «شیفت» button becomes «زمان» (`TIME_FILTER_FIELD`), its count the number of shifts, or 1 for a range.
  - **One chip** «زمان: …»:
    - a preset: its label, then what it resolved to for the two single-shift presets, e.g. «زمان: شیفت جاری (شب
      ۱۴۰۵/۱۰/۱۶)», or for the day presets «زمان: امروز»;
    - up to three shifts: «زمان: شب ۱۴۰۵/۱۰/۱۶، شب ۱۴۰۵/۱۰/۱۸»;
    - more: «زمان: ۱۲ شیفت از ۱۴۰۵/۱۰/۱۶ تا ۱۴۰۵/۱۰/۲۰»;
    - a range: «زمان: ۱۴۰۵/۱۰/۱۶ ۰۸:۰۰ تا ۱۴۰۵/۱۰/۱۷ ۲۰:۰۰», or «از …» / «تا …» with one bound.
  - The page passes `loadDays` and `loadPreset` from `ShiftSchedulingGateway`.
  - `features/audit-log/shift-filter-dialog.ts`, its spec and its stylesheet are removed.
- `ui/date-range-presets` stays: the BOM pages still use it until their task.

### Acceptance tests (audit-logging, HTTP throughout)

- «{actor} لیست رویدادهای سیستم را با فیلتر شیفت های {string} مشاهده می کند»: the text splits on «،», each part through
  `shiftNamed`, sent as `filters.shifts`.
- The existing «… با فیلتر شیفت {string} مشاهده می کند» sends `shifts: [shiftNamed(label)]`.
- «{actor} لیست رویدادهای سیستم را با بازه آماده {string} مشاهده می کند»: «شیفت جاری» → `current`, «شیفت قبل» →
  `previous` (others as they are added). The actor asks `GET shift-calendar/recent-shifts`, asserts 200, then lists the
  audit log with those shifts. کامرانی (Factory Manager) may read both.
- `screenplay/audit-logging/view-audit-log.ts`: the filter field `shift` becomes `shifts`, and every use of `shift` as a
  request field is searched out of the suite.
- «اکنون … ساعت … باشد» and «اینکه رویدادهای زیر در سیستم ثبت شده باشند:» exist and are reused.

## Technical decisions

1. **Presets resolve in shift-scheduling, on the server's clock**, through a read endpoint. The calendar's rules stay in
   one module, the area's HTTP tests reach them, and the chip can show what a preset meant.
2. **The filter is a list of `{ date, name }`.** That is how people name a shift, it stays right after a day is
   corrected, and the follow-up pages take the same shape.
3. **The port's `windowsOf` takes many shifts and loads the calendar once**, so a 31-day selection costs one load.
   Changing the signature rather than adding a method: its only caller is the audit log.
4. **«شیفت قبل» skips closed time.** "The shift that ended before" means a worked shift; landing on a «تعطیل» stretch
   would answer nothing useful. It looks back at most 7 shift days.
5. **The day presets include closed time**, since an entry written on a closed hour still happened "today".
6. **A free range keeps today's API meaning**: `to` covers its whole calendar day. viewing-audit-log's agreed scenario
   (`تا 1403/04/06 00:00` includes row 9 at 10:00) depends on it, and the card said the free range works as today.
7. **The dialog lives in `ui/` and is fed functions**, since `ui/` knows no gateway (`frontend/src/app/ui/CLAUDE.md`)
   and the next three pages need it.
8. **Chips are a `mat-chip-listbox multiple`**: unlike the presets (actions), the chips are a selection that persists,
   which is what a listbox models accessibly.
9. **Quick buttons replace the selection** rather than add to it, so «فقط شب» means what it says.
10. **`shift` is removed, not kept beside `shifts`**: the page is its only client, and two fields for one meaning would
    invite both being sent.

## Decided by the technical person

None.

## Constraints

- `Clock` only, never `new Date()`, in the backend.
- `audit-logging` reaches the calendar only through the framework port; shift-scheduling reads with
  `ShiftCalendarLoader` (`backend/src/modules/shift-scheduling/CLAUDE.md`).
- Dates enter shift-scheduling in Gregorian and leave in Jalali (Latin digits).
- Persian and RTL, logical CSS only, the design-system gate, phones at 360–390px, AXE and WCAG AA.
- The API client is regenerated by `make sync-api-contract`, never edited.

## What is left to the builder

- The exact layout of the dialog within the design system, and its look at phone width.
- Internal names beyond those named here.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/audit-logging/audit-log-shifts.feature | rule | "فهرست رویدادهای سیستم با چند شیفت، پشت سرهم یا جدا از هم، فیلتر می شود" | new | - | - |
| acceptance-tests/specs/audit-logging/audit-log-shifts.feature | rule | "بازه آماده «شیفت جاری» از شروع شیفت در جریان تا اکنون و «شیفت قبل» شیفتی است که پیش از آن تمام شده" | new | - | - |
