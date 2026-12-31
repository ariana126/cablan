# The shift-based time filter on the daily-BOM list and the daily dashboard

- **Task:** `shift-time-filter-boms`
- **Date:** 2026-12-31
- **Plan:** [the implementation plan](../plans/2026-12-31-shift-time-filter-boms.md)
- **Agreed scenarios:** [reporting-bom.feature](../../../acceptance-tests/specs/bom-reporting/reporting-bom.feature) and
  [bom-dashboard.feature](../../../acceptance-tests/specs/bom-analyzing/bom-dashboard.feature)
- **Must be finished first: #203**, the task `shift-time-filter-audit-log`
  ([its design](2026-12-30-shift-time-filter-audit-log-design.md)). It builds the reusable dialog
  `ui/time-filter-dialog/`, the endpoint `GET shift-calendar/recent-shifts`, the multi-shift port
  `ShiftCalendarReader.windowsOf(shifts[])` and `ShiftSchedulingGateway.recentShifts`. This task uses them.

## Intent and why

The Inspection Manager and colleagues want to see and review the daily BOMs («آنالیز روزانه») of one shift or several
shifts, not those of a midnight-to-midnight day. This task brings the «زمان» filter built for the audit log to the two
pages where daily BOMs are read: the list («فهرست آنالیزهای روزانه», `/boms`) and the daily dashboard
(«داشبورد آنالیز»).

## What was agreed

1. On both pages the date-and-time band above the list goes, and a **«زمان»** button sits beside the other filters.
   Its dialog and behaviour are the audit log's: «بر اساس شیفت» and «بازهٔ دلخواه», and the presets.
2. **A daily BOM belongs to the shift of its registration time.**
3. On the dashboard, opening a product lists its daily BOMs **with the same shifts**. The list's **Excel export** uses
   the same filter.
4. Every other filter and default stays: the dashboard still opens on «در انتظار تایید», the list unfiltered.
5. «بازهٔ دلخواه» works with date and time, as the band does today.

Examples: the morning shift of 1 Mordad (1403/05/01) lists ORD-2003 (09:15) and ORD-2004 (16:45); the mornings of
1 Tir and 1 Mordad together add ORD-2001 (1403/04/01 08:30) and leave out ORD-2002 (1403/04/05); on the dashboard the
morning of 1403/06/14 shows the two products with daily BOMs then.

## Goals

- `shifts` on the report, the export and both dashboard reads, ANDed with every other filter.
- Both pages host `TimeFilterDialog` unchanged in look, one chip each, the band gone.
- The users of these pages can read the shift calendar (decided by the technical person, below).

## Non-goals

- The QC and PM pages (their own tasks).
- A shift column in the list: its nine columns are pinned (`frontend/src/app/features/boms/CLAUDE.md`).
- A shift column in the export.

## Anti-goals

- **Opening shift writes to more roles.** Only the three calendar reads widen.
- **A product panel with other shifts than the product list.** Both dashboard requests carry the same filter.

## Approaches

1. **`shifts` on the boms DTOs, resolved to windows in the boms handlers through the framework port (chosen).**
   The boms handlers ask `ShiftCalendarReader.windowsOf(shifts)` once per request, and the read ports get
   `registeredInWindows`, which `toWhereInput` turns into an `OR` of `createdAt` ranges.
   - *For:* the audit log's proven shape; boms imports no module; the calendar's rules stay in shift-scheduling.
   - *Against:* one calendar load per filtered request.
2. **The page turns shifts into `registeredAtFrom`/`registeredAtTo` itself.**
   - *Against:* shifts apart from each other aren't one range, and the page would need the calendar's windows.
3. **Store the shift on each daily BOM.**
   - *Against:* a day correction would rewrite stored rows, and old rows would need a backfill; #203's audit-log design
     rejected the same for the same reasons.

Approach 1 is chosen.

## Design

### shift-scheduling: reading for everyone (decided by the technical person)

In `ShiftCalendarController`, the class-level `@Roles(...SHIFT_PLANNER_ROLES)` moves to the methods:

- `GET shift-calendar/days`, `GET shift-calendar/current`, `GET shift-calendar/recent-shifts`:
  `@Roles(...SHIFT_CALENDAR_READER_ROLES)`, a new exported list holding **every value of `Role`**
  (`Object.values(Role)`), so a role added later can read too.
- `PUT shift-calendar/days/:date`: `@Roles(...SHIFT_PLANNER_ROLES)`, as before.
- `ShiftProgramController` (define, edit, cancel, list) is untouched: `SHIFT_PLANNER_ROLES`.

The controllers' `@ApiForbiddenResponse` texts follow ("Not a shift planner" only on the writes). shift-scheduling's
acceptance scenarios about refused roles concern writes only, so they stand.

### boms: the filter

- **HTTP.** `BomReportFiltersDto` gains
  `shifts?: { date: string; name: string }[]` — optional, absent = unfiltered, `[]` = matches nothing, at most 400
  items, each item validated like the audit log's `AuditLogShiftFilterDto` (`date` `^\d{4}/\d{2}/\d{2}$`, `name`
  non-empty). The DTO class for an item is declared in boms (`BomShiftFilterDto`): modules don't share DTOs.
  `DashboardProductsDto` and `ProductDailyBomsDto` add `'shifts'` to their `PickType` lists, so all four endpoints
  (`POST boms/report`, `POST boms/report/export`, `POST boms/dashboard`, `POST boms/dashboard/:productId/daily-boms`)
  take the same field with the same validation.
- **Application.** `BomReportFilters` gains `shifts?: ShiftRef[]` (from `@framework/application`) and
  `registeredInWindows?: TimeWindow[]`. `BomDashboardFilters` picks both. The controllers pass `shifts` through.
  A small application service `ShiftWindowsResolver` in `boms/application/service/` turns a filter with `shifts` into
  one with `registeredInWindows` (`shifts === undefined` → untouched, no call; otherwise one
  `windowsOf(shifts)` call). `ReportBomsHandler`, `ExportBomsHandler`, `ListDashboardProductsHandler` and
  `GetProductDailyBomsHandler` call it before their read port.
- **Persistence.** `toWhereInput` adds, when `registeredInWindows` is defined,
  `{ OR: windows.map(w => ({ createdAt: { gte: w.start, lt: w.end } })) }`, and for `[]` a condition that matches
  nothing (`{ id: { in: [] } }`), since Prisma's `OR: []` is not a documented "nothing". The dashboard's `toBomWhere`
  passes `registeredInWindows` on to `toWhereInput`. A window's end is exclusive, as the port says.
- `registeredAtFrom`/`registeredAtTo` and the dashboard's `from`/`to` are unchanged (both bounds inclusive, exact
  instants).

### Frontend

- **Gateways.** `AppBomReportFilters` and the dashboard's filter input gain `shifts?: readonly AppShiftRef[]`, sent as
  `filters.shifts` / `shifts` when defined (`[]` included), on the report, the export and both dashboard reads.
- **`features/boms/boms-page.ts`:** the `filter-bar` band (presets, «از/تا تاریخ ثبت», «اعمال بازه») goes. A «زمان»
  `app-filter-button` joins the sheet's filter row; it opens `TimeFilterDialog` with `loadDays` and `loadPreset` from
  `ShiftSchedulingGateway`. The result maps to `shifts`, or to `registeredAtFrom`/`registeredAtTo` for a range. One
  chip with `timeFilterChipLabel`, removable; «پاک کردن فیلترها» clears it. The export sends the same filters. The
  export's hint («خروجی: … مطابق فیلترها و بازه») stays.
- **`features/bom-dashboard/bom-dashboard-page.ts`:** the `dashboard-filters__range` group goes; a «زمان» button joins
  the filters, with its one chip. The same time filter goes out on both requests. The scope summary's line
  «بازهٔ زمانی» shows `timeFilterChipLabel` without its «زمان: » prefix, or «همهٔ تاریخ‌ها»
  (`dashboard-scope.ts`). The groups «جست‌وجوی شماره» and «فیلتر تایید» and every pinned class stay
  (`frontend/src/app/features/bom-dashboard/CLAUDE.md`).
- **The dialog keeps a selection across day ranges** (a change to #203's dialog). The agreed example selects the
  mornings of 1403/04/01 and 1403/05/01, 32 days apart, beyond the dialog's 31-day range. So chips selected on dates
  outside the shown range are kept, and listed in a line «انتخاب‌شده در روزهای دیگر:» as removable chips, instead of
  being dropped. «همه» and «فقط …» still act on the shown days only, and replace the selection on those days alone.
  The audit log gets this for free.
- `ui/date-range-presets` is no longer used by these pages. If nothing else uses it, it is removed with its spec.

### Acceptance tests

- **Doors:** bom-reporting is UI for what the report shows; bom-dashboard's active `When` drives the browser
  (`acceptance-tests/screenplay/bom-reporting/CLAUDE.md`, `acceptance-tests/screenplay/bom-analyzing/CLAUDE.md`).
- New steps:
  - «{actor} لیست آنالیز های روزانه را با فیلتر شیفت های {string} مشاهده می کند»
  - «{actor} داشبورد آنالیز های روزانه را با فیلتر شیفت های {string} مشاهده می کند»

  Both split the text on «،» into «<name> <date>» parts and drive the dialog: open «زمان», keep «بر اساس شیفت», set
  «از روز»/«تا روز» to each part's date, tick its chip, then «اعمال». A shared task in `screenplay/common/` (with a page
  object for the dialog in `screenplay/ui/time-filter-dialog.ts`) serves both, and the QC and PM tasks later.
- **The existing range steps** («… با تاریخ و زمان ثبت بین … و …», «… از … تا اکنون», «… با بازه زمانی امروز …» on both
  pages) now go through the dialog's «بازهٔ دلخواه» instead of the band. Their meaning doesn't change.
- The program's Background step is shift-scheduling's and exists.

## Technical decisions

1. **Resolve shifts in the boms handlers through the framework port**, as the audit log does. boms still imports no
   other module; one calendar load per request.
2. **One `shifts` field on the report's DTO, picked by the dashboard DTOs**, so the four endpoints can't drift — the
   pattern `PickType` already follows for the approval filters.
3. **`[]` windows match nothing explicitly** (`id in []`), keeping the module's absent-versus-empty rule
   (`backend/src/modules/boms/CLAUDE.md`).
4. **The dialog keeps selections across day ranges**, which the agreed example needs. Dropping them was #203's choice,
   not a business rule; keeping them changes nothing on the audit-log card.
5. **The reader list is every `Role` value**, so no future role is locked out of a read the technical person opened to
   all.
6. **No shift column** in the list or the export: the list's columns are pinned, and the card asked for none.

## Decided by the technical person

- **Read and write roles are split on `ShiftCalendarController` (option A).** `GET shift-calendar/days`,
  `GET shift-calendar/current` and `GET shift-calendar/recent-shifts` get a new list `SHIFT_CALENDAR_READER_ROLES`
  with every authenticated role. `PUT shift-calendar/days/:date` and every shift-program endpoint (define, edit, cancel,
  list) keep `SHIFT_PLANNER_ROLES` (System Admin, Factory Manager). Reason: the timetable is operational, non-personal
  data; writes stay locked to the planners, and one reader list serves the BOM pages and the three follow-up filter
  tasks without further permission changes.

## Constraints

- #203 must be merged first.
- `Clock` only; boms reaches the calendar only through `ShiftCalendarReader`.
- The markup the boms and dashboard `CLAUDE.md` files pin stays.
- Persian and RTL, logical CSS, the design-system gate, phones at 360–390px, AXE and WCAG AA.
- The API client is regenerated by `make sync-api-contract`.

## What is left to the builder

- Where exactly «زمان» sits among each page's filters, within the design system.
- Internal names beyond those named here.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/bom-reporting/reporting-bom.feature | rule | "لیست آنالیز های روزانه بر اساس یک یا چند شیفت ثبت فیلتر می شود" | new | - | - |
| acceptance-tests/specs/bom-analyzing/bom-dashboard.feature | rule | "کاربر می تواند لیست محصولات داشبورد را بر اساس یک یا چند شیفت ثبت آنالیز روزانه فیلتر کند" | new | - | - |
