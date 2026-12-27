# PM schedule: the daily list and «برنامه PM»

**Read [pm-plans/CLAUDE.md](../pm-plans/CLAUDE.md) first**: the shared maintenance rules. Recording is in
[qc-executions](../qc-executions/CLAUDE.md#recording-after-a-scan).

Designs in `docs/superpowers/specs/`: `2026-11-01-pm-schedule-calendar-design.md`,
`2026-12-17-collapse-daily-pm-by-equipment-design.md`, `2026-12-19-pm-scan-only-recording-design.md`.

- **A scan has no endpoint of its own.** `PmScanDialog` reads today's list again and takes that equipment's rows,
  so retired, unknown and "nothing due" all read alike: no recording dialog, only `NOTHING_DUE` under the header.
- **`?scan=true` starts a scan on arrival**, once, and is then dropped from the address: the PM inspector's home
  shortcut. `/qc-inspection` does the same for the QC inspector.
- **The ids of the open equipment live in the page** (`openEquipment`), not only in the panels: a failed read
  replaces the list with a banner, and after a retry the same ones open again.
- **Operating hours are `type="text"` with `inputmode="decimal"`, never `type="number"`**, which silently drops
  «دوازده», so nobody would be told why. No hours is «ثبت نشده», never 0.
- **`/pm-schedule/overview` keeps the view, filters, range and month in the page**, and only the view on screen
  reads: the other's `rxResource` params are `undefined`. The range and the calendar's month are independent.
- **A late occurrence sits in the calendar on the day it was done** (`calendarDate`, from the API), not on its due
  date. The table goes by due date. The note under the filters says which one applies.
- **A day's list closes with the chosen occurrence, and the calendar then opens its details**: one dialog at a
  time. The focus goes back to «+N مورد دیگر», since the list is gone.

## Markup that must not change

Browser tests outside this project find these by role, name, position or class.

- **Daily list**: one `mat-expansion-panel` per equipment, its header holding `.equipment-tasks__title` (exactly
  the name), `.equipment-tasks__count` and `.equipment-tasks__overdue`. The last is always written, «۰» too.
- The list has no checkbox and no record button, and one «اسکن QR تجهیز» on the page.
- An empty day has no table, only the `<p>` «امروز کار سررسیده یا عقب افتاده‌ای نیست.». `NOTHING_DUE` is written
  without a ZWNJ, as agreed.
- **The answer to a sending** (`PmSubmissionDialog`) is a `role="status"` with one `<li class="result">` per item
  sent. The list of what is being sent stays outside it, or its items would be read as results. QC's sending dialog
  is built the same way.
- **Calendar**: every day of the month is a `role="group"` named by its Jalali date. The padding days have neither
  role nor name, since the groups are counted. The month is the only `h2` in the section «تقویم PM».
- **The occurrence's details** are one `<dl>` of eight pairs, read in order. Its head's «بستن» is the only one: a
  second button of that name would make it ambiguous.
