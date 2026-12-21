# In-production inspection: closed equipment cards with the time since the last visit

**Date:** 2026-12-21
**Task:** `collapse-qc-inspection-by-equipment`
**Plan:** [implementation plan](../plans/2026-12-21-collapse-qc-inspection-by-equipment.md)
**Scenarios:** [recording-qc-execution.feature](../../../acceptance-tests/specs/quality-control/recording-qc-execution.feature)

## Intent and the why

`/qc-inspection` («بازرسی حین تولید») shows every in-service equipment with QC activities as an
open box. Each box has a table «فعالیت» | «آخرین انجام», and the last execution is written as a
Jalali date and time. With many machines the inspector can't find one, and can't see which
machine has gone longest without a visit. The inspector plans the next inspections from this
page, so they need to see at a glance how long ago each machine was last visited. The stakeholder
asked for the page to work like «برنامه روزانه PM» (`/pm-schedule/daily`), which since issue #158
is a closed accordion of equipment.

## What the inspector sees

- **At first, every equipment is one closed card on one line:** its name, then a clock icon with
  the time since its last visit, then the expand arrow. An equipment that has never had anything
  recorded says «بدون بازدید». Nothing is open when the page opens.
- **Last visit** = the most recent `lastPerformedAt` among the equipment's assigned activities, i.e.
  the last time *any* of its activities was recorded.
- **Elapsed time is written in its largest whole unit only**, rounded down, in Persian digits:
  - under 1 minute: «همین الان»
  - under 1 hour: «N دقیقه پیش» (e.g. «۲۵ دقیقه پیش»)
  - under 1 day: «N ساعت پیش» (e.g. 2 h 50 min reads «۲ ساعت پیش»)
  - 1 day or more: «N روز پیش» (e.g. «۳ روز پیش»)
- **A click on a card (header or arrow) opens that equipment's activities**, and another click
  closes them. Several may be open at once.
- **Inside, the table keeps «فعالیت» | «آخرین انجام»,** but each last execution is now written the
  same relative way («۲ ساعت پیش»). An activity never recorded keeps «بدون سابقه».
- **While the page is open the times move on by themselves** every minute.
- The order of the equipment (by name, as the API gives it), the sheet's title and count, the
  messages (loading, empty, error, forbidden) and the pinned «اسکن QR تجهیز» button stay as today.
- After a recording through the scan dialogs, the list is re-read as today. An equipment that was
  open stays open, and its times update.

## Goals, non-goals, anti-goals

- **Goals:** a closed, scannable list; the time since each machine's last visit on its card;
  relative times in the open table.
- **Non-goals:** no change to the API, the permissions, the scan-only recording rule, the scan,
  recording and submission dialogs, or the checklist inside the recording dialog. That checklist
  keeps its date and time. No change to «سوابق انجام QC», the equipment's QC folder or the QC
  dashboard, where exact dates and times stay. No sorting by last visit and no warning colours.
  The stakeholder didn't ask for them.
- **Anti-goals:** the header must not wrap the time onto a second line in the normal case. The
  stakeholder rejected a longer label («… از آخرین بازدید») because it ran too long on a phone. Losing
  the exact date in the list is accepted: the exact time is still in the history.

## Constraints

- Every QC time is a Tehran wall-clock instant (`core/qc/qc-time.ts`). Elapsed time is a
  difference of instants, so time zones don't affect it. Day = 24 hours, not calendar days.
- The acceptance suite freezes the system clock («اکنون … ساعت … باشد») and puts the browser's
  `Date` on that instant at login (`SyncBrowserClockWithTheSystem`). After that, browser time
  flows on normally. So elapsed time computed in the browser from `Date.now()` matches the
  scenarios, as long as rounding goes down (a few seconds of scenario time must not tip «۲۵ دقیقه»
  into «۲۶», or «همین الان» into «۱ دقیقه»).
- Frontend code and docs never mention the acceptance-tests project (`frontend/CLAUDE.md`).
- Recording still starts from a scan only. The list has no checkbox and no «ثبت انجام».

## Approaches

1. **Frontend only, from today's data (chosen).** `GET /qc-inspections` already returns each
   equipment's activities with `lastPerformedAt`. The page derives the last visit (the maximum)
   and formats the elapsed time against a ticking `now` signal. No API or contract change, and it
   uses the same pattern as the daily PM accordion. Trade-off: elapsed time depends on the
   browser's clock. That is acceptable for a display that says "about 2 hours ago", and the suite
   already syncs the browser clock.
2. **API adds `lastVisitAt` per equipment.** Cleaner if other clients needed it, but none do. It
   costs a backend change, a regenerated client and a contract test for a value the frontend can
   derive in one line. Rejected.
3. **API returns the elapsed minutes.** This would pin "now" to the server, but the value goes
   stale while the page is open, so the browser would still have to tick. Rejected.

## Technical decisions

- **Accordion like the daily PM list.** `mat-accordion multi` with one `mat-expansion-panel` per
  equipment inside the existing `app-data-sheet`. The header (`mat-expansion-panel-header`, role
  `button`, `aria-expanded`) holds `.qc-equipment__title` (the name, exactly) and
  `.qc-equipment__last-visit` (a `mat-icon appIcon="clock"`, decorative, plus the text). The table
  moves unchanged in shape into `<ng-template matExpansionPanelContent>`, so a closed equipment
  draws no table. Reason: consistent with `/pm-schedule/daily`, keyboard and screen-reader behaviour
  come from Material, and drawing content lazily keeps a long list light.
- **Open equipment kept in a page signal** (`openEquipment: Set<id>`, `setOpen(id, open)`), as on
  the daily PM page. A re-read after a recording, or a failed re-read followed by «تلاش دوباره»,
  then keeps the same equipment open.
- **One line.** The name takes the free space and may wrap if it is very long. The last-visit text
  is `white-space: nowrap` and pinned to the end edge before the arrow. Unlike the daily PM header,
  which drops to two lines on a phone, this header stays one line, as agreed.
- **Pure formatting in `core/qc/qc-time.ts`.** `qcTimeAgo(iso: string | null, nowMs: number): string`
  returns `null`→«بدون سابقه»; elapsed < 60 s (or negative, i.e. clock skew)→«همین الان»;
  < 60 min→«N دقیقه پیش»; < 24 h→«N ساعت پیش»; else «N روز پیش». N is rounded down and written in
  Persian digits. Unreadable text gives `NO_TIME` («—»), as `qcTime` does. `qcLastVisit(activities,
  nowMs)` returns the same wording from the maximum `lastPerformedAt`, but «بدون بازدید» when none
  exists. Reason: pure functions, unit-testable at every boundary, and next to the other QC time
  wording.
- **Ticking clock.** The page holds `now = signal(Date.now())`, refreshed every 60 s by a
  `setInterval` cleared through `DestroyRef`. The relative texts are `computed` from it. Reason:
  zoneless Angular redraws on signal change. A minute is the finest unit shown.
- **`qcLastExecution` stays** for the recording dialog's checklist and anything else that uses it.
  Only the page switches to `qcTimeAgo`.
- **Persian digits** come from `formatPersianNumber` (`core/i18n/persian-numerals.ts`), as in
  `qc-interval.ts`. The acceptance layer reads them back as Latin digits with its existing
  `maintenance-pages.ts#asTheGherkinWritesIt`.
- **Acceptance suite.** The page object moves from `section`/`h3` to the panel structure (as
  `daily-pm-schedule-page.ts` does). `ViewTheQcActivitiesOf` opens the equipment's panel before
  reading its table. The scenarios that today look at an equipment's section (scan-only rule, the
  pinned-button scroll) are adapted to panels.

## Decided by the technical person

None.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/quality-control/recording-qc-execution.feature | rule | "بازرسی حین تولید در نگاه اول فقط تجهیزات را با زمان گذشته از آخرین بازدیدشان نشان می دهد" | new | - | - |
| acceptance-tests/specs/quality-control/recording-qc-execution.feature | rule | "فعالیت های هر تجهیز با انتخاب آن تجهیز در بازرسی حین تولید برای مشاهده باز می شوند" | new | - | - |
| acceptance-tests/specs/quality-control/recording-qc-execution.feature | rule | "زمان گذشته فقط با بزرگ ترین واحدش، دقیقه، ساعت یا روز، گفته می شود" | new | - | - |
| acceptance-tests/specs/quality-control/recording-qc-execution.feature | scenario | "آخرین انجام فعالیت ها به صورت زمان گذشته از آن، وقتی یکی سابقه ندارد" | changed | "آخرین انجام هر فعالیت تجهیز برای زمان بندی بازرسی دیده می شود" | "آخرین انجام فعالیت هایی که یکی از آن ها سابقه ندارد" in rule "آخرین انجام هر فعالیت تجهیز برای زمان بندی بازرسی دیده می شود" |

## Left to the builder

- Exact spacing and token choices in the header, within `cablan-design-system`.
- How the page object names the new locators, and whether the unchanged API-level step «آخرین
  انجام … روی … … باشد» (exact time, read over the API) needs any change. It shouldn't.
