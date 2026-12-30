# Each audit entry's shift, and a shift filter, in «رویدادهای سیستم»

- **Task:** `audit-log-shifts`
- **Date:** 2026-12-29
- **Plan:** [the implementation plan](../plans/2026-12-29-audit-log-shifts.md)
- **Agreed scenarios:** [audit-log-shifts.feature](../../../acceptance-tests/specs/audit-logging/audit-log-shifts.feature)
- **Must be finished first: #198**, the task `shift-programs` (design
  `docs/superpowers/specs/2026-12-29-shift-programs-design.md`). That task builds the `shift-scheduling` module, its
  `ShiftCalendar`, the shift programs and the day corrections. This task reads them. The Background step that defines
  the weekly program is that task's too.

## Intent and why

The business wants to know, for **every event in the system**, which factory shift it happened in. Examples: a user
created, an analysis defined, a management approval, an inspection, a PM execution, and every kind of event added
later. That is the base for shift reports to be built later.

Every such event is already an entry of the audit log («رویدادهای سیستم»), which the System Admin and the Factory
Manager read. This task does two things there:

- it shows, beside each entry's date and time, the **shift** it fell in, such as «شب 1405/10/16»;
- it adds a **shift filter** that combines with the existing filters.

## Rules (as agreed)

1. **Every entry has the shift of its instant.** It reads «<shift name> <shift day's Jalali date>».
   - A night shift belongs to the day it started in. An entry at 02:00 Thursday reads «شب» and Wednesday's date.
   - An entry exactly on a boundary belongs to the shift that starts there. 18:00 is «شب», 17:59 is «صبح».
2. **Closed time** reads «تعطیل» and that shift day's date. This is the same for an explicit «تعطیل» shift and a gap
   the program left (shift-programs' rule 3).
3. **Before the first program** an entry reads «بدون شیفت».
4. **The shift filter** shows only the entries of one shift of one day, such as «شب 1405/10/16». It combines (AND) with
   the user, record type, event type, record id and date-range filters.
5. **A day correction re-labels that day's entries by itself.** After 1405/10/16 is corrected for the power cut
   (صبح 06:00–12:00, تعطیل 12:00–18:00, شب 18:00–06:00), the entry at 08:00 reads «صبح 1405/10/16» and the one at
   13:00 reads «تعطیل 1405/10/16».
6. **All entries** carry a shift, whether their kind exists now or is added later. Logins and page views write no entry,
   so they have no shift.
7. Who sees it is unchanged: the System Admin and the Factory Manager. Finance's entries stay the System Admin's alone.

## Goals

- A shift on every row of the audit-log list, through the API and on the page.
- A shift filter on the API and on the page, combinable with the others.
- No code per event kind, so a new kind of entry gets its shift for free.

## Non-goals

- Shift reports and counts per shift. Those will be separate tasks.
- A «بدون شیفت» filter value. Not agreed; the filter picks a real shift.
- Showing the shift in the changes dialog or in exports.
- Any change to how entries are written.

## Anti-goals

- **Storing a stale shift.** An entry's shift must follow the latest corrections, never what the calendar said when it
  was written.
- **Touching stored audit rows.** History is never rewritten, and old entries are never backfilled
  (`backend/src/modules/audit-logging/CLAUDE.md`).

## Approaches

1. **Resolve on read through a framework port (chosen).** `audit-logging` asks the calendar of `shift-scheduling`
   through a new port in `framework/`, `ShiftCalendarReader`. Each listed entry's shift comes from its `occurredAt`. A
   shift filter becomes the shift's time window(s), which are added to the search as an `occurredAt` condition.
   - *For:* Corrections apply at once (rule 5). Nothing is stored, and no migration or backfill is needed. Every entry
     kind, present and future, is covered (rule 6).
   - *Against:* Each list request also loads the calendar: a few programs and the corrected days, which is small.
   - *Precedent:* `audit-logging` already reads `identity` through the framework port `DisplayNameProvider`.
2. **Stamp the shift on each entry when it is written, and re-stamp on correction.**
   - *For:* Filtering is a plain column match.
   - *Against:* A correction would rewrite stored audit rows, which the module forbids (anti-goal). Entries written
     before the first program would need a backfill. The projector would depend on `shift-scheduling` inside every
     write transaction of every module.
3. **Work it out in the browser.** The page fetches the shift days for the entries it shows, labels them, and turns
   the shift filter into a `from`/`to` range.
   - *Against:* The API's `to` is a whole calendar day, not an instant, so a shift can't be expressed with today's
     filter. The later shift reports need the logic in the backend anyway. The rule would live in the UI.

Approach 1 is chosen.

## Design

### The port (framework) and its binding (shift-scheduling)

In `backend/src/framework/application/shift-calendar-reader.ts`, an abstract class (a port whose binding only a
feature module can supply, as `framework/CLAUDE.md` describes):

```ts
export interface ShiftRef { date: string /* Jalali shift-day date, 1405/10/16 */; name: string /* صبح | عصر | شب | تعطیل | custom */ }
export interface TimeWindow { start: Date; end: Date /* exclusive */ }
export abstract class ShiftCalendarReader {
  /** The shift of each instant, in order; null before the first program. */
  abstract shiftsAt(instants: readonly Date[]): Promise<(ShiftRef | null)[]>;
  /** Every segment of that shift day with that name; [] when the day or the name doesn't exist. */
  abstract windowsOf(shift: ShiftRef): Promise<TimeWindow[]>;
}
```

`shift-scheduling` binds it with `ShiftSchedulingShiftCalendarReader` in `infrastructure/`. The class loads the
programs and corrections, builds `ShiftCalendar` once per call, and answers:

- `shiftsAt` comes from `segmentAt(t)`;
- `windowsOf` comes from `daysBetween(date, date)` and that day's `segmentsOf`.

`ShiftSchedulingModule` becomes `@Global()` and exports the port, as `IdentityModule` does. A preset name is returned
as its Persian word (صبح, عصر, شب, تعطیل), which is how the scenarios and the page read it.

- **Several segments with one name in one day** can happen: two gaps read «تعطیل», or two custom shifts share a name.
  `windowsOf` returns them all, and the filter ORs them.

### audit-logging

- `ListAuditLogQuery`'s filters gain `shift?: ShiftRef`.
- The handler asks `windowsOf(shift)` and passes `occurredAtWindows: TimeWindow[]` to `AuditLogRepository.search`. The
  repository adds `OR` over `occurred_at >= start AND occurred_at < end`, ANDed with every other filter. An empty list
  matches nothing, which follows the reporting rule that `[]` matches nothing.
- After the page of items is read, the handler calls `shiftsAt(items.map(i => i.occurredAt))` once.
  `AuditLogEntryItem` gets a new field `shift: { date: string; name: string } | null`.
- The read is outside any transaction (audit-log search may use `PrismaService`). The binding's repositories use
  `txHost.tx`, which outside a transaction is the plain client.
- Cost: one calendar load per list request, plus one per shift filter. Neither grows with the audit log.

### HTTP

- **Request:** `POST /api/audit-log` → `filters.shift?: { date: string, name: string }`.
  - `date` is the Jalali shift-day date `YYYY/MM/DD` in Latin digits, as the API returns it.
  - `name` is the shift's name as returned.
  - The DTO validates both: `date` must match `^\d{4}/\d{2}/\d{2}$` and `name` must be a non-empty string. An unknown
    property is a 400 as always.
- **Response:** each item gains `shift: { date, name } | null`. It is a new field, nullable.
- The filter-options endpoint is unchanged. The page lists a day's shifts from shift-scheduling's
  `GET /api/shift-calendar/days`, which the same two roles reach.

### Frontend

- The audit-log page:
  - **A new column «شیفت»** after «تاریخ و زمان». It shows `«<name> <date>»` with Persian digits, or «بدون شیفت» when
    `shift` is null. In the phone cards it is labelled like every column.
  - **A new filter button «شیفت»**, in the sheet's filter row. It opens a small dialog: a Jalali day field
    (`app-jalali-datetime-field` with `[withTime]="false"`), then a select of that day's shifts from
    `GET shift-calendar/days`, then «اعمال».
  - The chip reads «شیفت: شب ۱۴۰۵/۱۰/۱۶», and removing it lifts the filter. «پاک کردن فیلترها» clears it too.
- The gateways: `AppAuditLogEntry.shift: AppShiftRef | null` and `AppAuditLogFilters.shift?: AppShiftRef`. The
  shift-scheduling gateway from #198 gives the days.

### Acceptance tests (area audit-logging, HTTP throughout)

- **«رویدادی توسط <persona> در "<date>" ساعت "<time>" ثبت شده باشد»** stages one entry through the existing test-only
  `POST testing/audit-log/legacy-entries`. Its `occurredAt` is that Tehran time and its `actorUsername` the persona's
  (log the persona in first, so their account exists). It is a `User` `Registered` entry with a fresh record id. The
  shift depends on the instant alone, so the entry's kind doesn't matter. This needs no clock move, and it doesn't
  disturb the program defined in the Background.
- **viewing-audit-log's «اینکه رویدادهای زیر در سیستم ثبت شده باشند:»** is reused, since the text is the same. It must
  recognise this feature's table by its header (`ردیف | کاربر | روز | ساعت`). It stages each row the same way and binds
  each row number for «فقط رویدادهای ردیف … نمایش داده شود». The ten-row table of viewing-audit-log keeps its path.
- «شیفت رویداد <persona> "<label>" باشد» reads the list over the API. It finds the entry by actor and by the instant
  staged for that persona. It renders `${name} ${date}`, or «بدون شیفت».
- The shift filter sends `filters.shift` parsed from «شب 1405/10/16»: the last word is the date, the rest is the name.
- «کامرانی شیفت های روز … را به صورت زیر اصلاح کرده باشد» corrects the day over the API, as کامرانی, through
  shift-programs' helper (`screenplay/shift-scheduling/`).

## Technical decisions

1. **Resolved on read through a framework port**, for the reasons under Approaches. The port follows the mechanism that
   `backend/CLAUDE.md` names for reaching another module ("through a port in `framework/`, never by import"). It is the
   same shape as `DisplayNameProvider`, so no new ADR: no new dependency direction or mechanism. `audit-logging` still
   imports no module, and the dependency-cruiser rules stand.
2. **One calendar build per request**, never per entry, so a page of 50 entries costs one load.
3. **The filter names a shift by its day and name**, not by instants. That is how people name a shift («شب
   1405/10/16»), and it stays right after a correction.
4. **Same-name segments are ORed** in the filter, since «تعطیل 1405/10/14» means all the closed time of that day.
5. **Test entries are staged** through the existing legacy-entries endpoint rather than made by real changes. The rules
   depend on the instant alone, and a real change for each persona (a PM execution for مسلمی, a daily BOM for
   نیکروش) would need equipment, plans and orders that the scenarios don't mention.
6. **The response carries the parts, `date` and `name`**, not a rendered label. The page renders Persian digits, and
   the reports later group by the parts.

## Decided by the technical person

None.

## Settled while building

- **`shift` is null wherever no program covers the instant**, so also after a one-time program ends with no repeating one
  under it, not only before the first program.
- **A filter naming a day that doesn't exist** (1405/13/01) gives an empty list, as a missing day does.
- **One date can hold two shift days**, where a program starts mid-day. The filter covers both, and the dialog offers the
  names of both.
- **shift-scheduling's own `ShiftCalendarReader` became `ShiftCalendarLoader`**, since the port has that name.
- **The dialog's day field is labelled «روز»**: a label may not contain another field's («شیفت»).
- **«فقط رویدادهای ردیف …»** also checks, for this feature's table, that the other staged rows are absent.
- **The date and time column stays on the viewer's clock**, as before, while the shift is worked out in Tehran time.

## Constraints

- #198 (`shift-programs`) must be merged first: the port's binding needs its `ShiftCalendar` and repositories.
- `Clock` only, never `new Date()`.
- `audit-logging` may import only other modules' `domain/events/`: it reaches the calendar through the port.
- Persian and RTL; no physical CSS properties.

## What is left to the builder

- The exact layout of the shift filter dialog within the design system.
- Internal names beyond those named here.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/audit-logging/audit-log-shifts.feature | feature | "شیفت رویدادهای سیستم" | new | - | - |
