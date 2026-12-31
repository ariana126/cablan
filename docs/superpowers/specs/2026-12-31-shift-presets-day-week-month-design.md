# Presets «روز قبلی», «هفته قبلی», «ماه قبلی» and the name «بازه زمانی»

**Status:** agreed with the stakeholder, 2026-12-31.
**Plan:** [the implementation plan](../plans/2026-12-31-shift-presets-day-week-month.md).
**Scenarios:** [audit-log-shifts.feature](../../../acceptance-tests/specs/audit-logging/audit-log-shifts.feature)
(the three blocks tagged `@planned @task-shift-presets-day-week-month`).
**Must be finished first: #203** (`shift-time-filter-audit-log`). It built the time-filter dialog, `GET
shift-calendar/recent-shifts` and the audit log's shift filter that this task changes.

## Context

#203 gave the audit log («رویدادهای سیستم») one «زمان» filter, a reusable dialog (`frontend/src/app/ui/time-filter-dialog/`),
with five presets resolved by the server: «شیفت جاری», «شیفت قبل», «امروز», «۷ روز گذشته», «۳۰ روز گذشته». The last
three hold the shift day in progress, so they mix finished work with work still under way. The stakeholder wants
managers to look at finished shifts: the previous shift, or one day, one week or one month of shifts before the current
one. They also find «زمان» unclear as the button's name and want «بازه زمانی».

These rules hold for every page that has, or will get, the shift time filter. Today that is only the audit log; the BOM
pages (`shift-time-filter-boms`), the QC pages (`shift-time-filter-qc`) and PM history (`shift-time-filter-pm-history`)
are planned and reuse the same dialog, so they inherit this task with no change of their own.

## What was agreed

1. **The name.** The filter's button and the chip under the filter row read «بازه زمانی», e.g. «بازه زمانی: روز قبلی».
2. **The presets** are «شیفت جاری», «شیفت قبلی», «روز قبلی», «هفته قبلی», «ماه قبلی». «امروز», «۷ روز گذشته» and
   «۳۰ روز گذشته» go.
3. **«شیفت جاری»** is unchanged: the shift in progress, from its start until now.
4. **«شیفت قبلی»** (renamed from «شیفت قبل», same meaning): the last working shift that ended before the current one.
   Closed time is skipped.
5. **«روز قبلی»**: the working shifts right before the current shift that together make one day (24 hours). Closed time
   is skipped: the calendar is walked back until one full day of work is found. It moves on by one shift whenever a
   shift starts. Example (two shifts 06–18, 18–06): at 20:00 it is last night's night shift and today's morning shift;
   on the morning after a closed day it is the last working day's shifts, not the closed day.
6. **«هفته قبلی» / «ماه قبلی»**: every shift of the 7 or 30 days before the start of the current shift, by the shift
   calendar. Closed time inside that span stays in. So the span may differ a little from 7 or 30 calendar days.
7. The audit log still opens with no time filter.

## Goals

- One set of presets, resolved by shift-scheduling on the server's clock, for every page that hosts the dialog.
- The button, the chip and the dialog say «بازه زمانی».

## Non-goals

- Who may read the shift calendar (the BOM task widens it; the audit log's readers are already planners).
- Any page other than the audit log being built here; each planned page task hosts the dialog itself.
- The free range («بازهٔ دلخواه») and the shift chips mode: unchanged.
- What a page opens with (the QC task makes the QC dashboard open with «روز قبلی»; that is not this task).

## Anti-goals

- **Presets resolved in the browser.** They would disagree with the server's calendar and could not be tested over
  HTTP, the audit log's door (same reason as #203).
- **Keeping the removed presets "just in case".** The stakeholder removed them; leaving them in the API invites a page to
  show them again.

## Approaches

1. **Replace the preset values in `recentShifts` and the endpoint (chosen).** `RecentShiftsPreset` becomes
   `'current' | 'previous' | 'previous-day' | 'previous-week' | 'previous-month'`. The domain function gets the three new
   cases; the three old ones are deleted. The frontend's `AppShiftPreset`, labels and the dialog's button list follow
   after `make sync-api-contract`.
   - *For:* one place for every calendar rule; the endpoint, the acceptance test and the dialog stay in step; nothing
     dead left behind.
   - *Against:* a breaking change to `GET shift-calendar/recent-shifts?preset=`. Its only caller is our own frontend,
     regenerated in the same task, so this is acceptable.
2. **Keep the old values and add the new ones alongside.**
   - *For:* no breaking change.
   - *Against:* dead code and dead API values that a later page could pick up and show again, against what was agreed.
3. **Resolve «روز/هفته/ماه قبلی» in the dialog** from `GET shift-calendar/days`.
   - *Against:* the "skip closed time until 24 hours of work" walk would live in the browser, on the browser's clock,
     untestable over HTTP. Rejected for the same reasons as in #203.

Approach 1 is chosen.

## Design

### shift-scheduling: `recentShifts`

In `backend/src/modules/shift-scheduling/domain/service/recent-shifts.ts`:

- `RECENT_SHIFTS_PRESETS = ['current', 'previous', 'previous-day', 'previous-week', 'previous-month']`.
- `current` and `previous`: unchanged.
- Let `running` be `calendar.segmentAt(now)` and `today` be `calendar.dayAt(now)` (as today; `[]` when either is
  `null`). The **cut** is `running.startsAt`. Everything a new preset returns ends at or before the cut.
- **`previous-day`**: walk the segments of `calendar.daysThrough(today, 31)` backwards from the cut. Keep each segment
  that is **not closed** (`name.kind !== 'closed'`, which covers both an explicit «تعطیل» and a gap) and whose
  `endsAt <= cut`, adding its duration, and stop once the total reaches 24 hours. The segment that reaches or crosses 24
  hours is kept whole. Return the kept segments as distinct `{ date, name }` refs in time order. If 31 shift days back
  hold less than 24 hours of work (a long shutdown, or a program that started recently), return what was found.
- **`previous-week` / `previous-month`**: `windowStart = plusTehranDays(cut, -7)` (or `-30`): the same clock time 7 or
  30 Tehran days earlier, from `domain/tehran-time.ts`. Take the days of `calendar.daysBetween(<date one day before
  windowStart's Tehran date>, today.date)` (one day earlier so that a shift day that started the evening before
  `windowStart` is looked at), and keep every segment, **closed time included**, with `startsAt >= windowStart` and
  `endsAt <= cut`. Return distinct `{ date, name }` refs in time order.
- A ref `{ date, name }` stands for all of that date's time under that name, as in #203. On an unusual day where one name
  appears twice with a different shift in between, a preset that takes one of those segments takes both. This is
  accepted: the dialog and every filter already work on refs.

Worked examples (program of the scenarios: a 7-day cycle from 1405/10/12 06:00, days 1–5 صبح 06–18 / شب 18–06, day 6
صبح 06–14 / عصر 14–22 / شب 22–06, day 7 no shifts, so «تعطیل»):

- 1405/10/16 20:00 (day 5, night running since 18:00): `previous-day` = شب 1405/10/15 (12 h) + صبح 1405/10/16 (12 h).
- 1405/10/19 08:00 (day 1, morning running since 06:00): 1405/10/18 06:00–1405/10/19 06:00 is «تعطیل», skipped;
  `previous-day` = صبح, عصر, شب 1405/10/17 (8 h each).
- 1405/11/17 08:00 (day 1, cut 06:00): `previous-week` starts 1405/11/10 06:00 and holds صبح 1405/11/10 … «تعطیل»
  1405/11/16; `previous-month` starts 1405/10/17 06:00 and also holds «تعطیل» 1405/11/09 and صبح 1405/10/17, but not
  شب 1405/10/16, which started before the window.

### shift-scheduling: HTTP

- `GET shift-calendar/recent-shifts?preset=current|previous|previous-day|previous-week|previous-month`. The query DTO in
  `infrastructure/http/controllers/shift-calendar/dto/shift-calendar.dto.ts` and its schema in
  `shift-scheduling-schemas.ts` take the new enum; an old value (`today`, `last-7-days`, `last-30-days`) is now a
  `400 validation-error` like any unknown value. Roles: unchanged in this task.
- `ListRecentShiftsQuery` / handler: unchanged apart from the type.

### Frontend

- `core/shift-scheduling/shift-scheduling-gateway.ts`: `AppShiftPreset` = the five new values (from the regenerated
  client).
- `ui/time-filter-dialog/time-filter.ts`:
  - `TIME_FILTER_FIELD = { key: 'time', label: 'بازه زمانی' }`, so the chip reads «بازه زمانی: …» and its remove label
    «حذف فیلتر بازه زمانی: …».
  - `SHIFT_PRESET_LABELS`: `current` «شیفت جاری», `previous` «شیفت قبلی», `previous-day` «روز قبلی», `previous-week`
    «هفته قبلی», `previous-month` «ماه قبلی».
  - The chip's value: `current` and `previous` keep «<label> (<shifts>)»; the three new ones show the label alone, as
    the old day presets did.
- `ui/time-filter-dialog/time-filter-dialog.ts`: `PRESETS` lists the five in that order (icons: `clock`, `history`,
  then `calendar` for the three spans); the dialog heading «فیلتر بازه زمانی»; the mode toggle's aria-label «نوع فیلتر
  بازه زمانی». Nothing else in the dialog changes.
- `features/audit-log/audit-log-page.ts`: no logic change; its button is named from `TIME_FILTER_FIELD`, so it reads
  «بازه زمانی» and its aria-label «فیلتر بازه زمانی» (with the count while on, as today). Its specs and the a11y spec
  follow the new name.

### Acceptance tests

- `acceptance-tests/screenplay/shift-scheduling/recent-shifts.ts`: `RecentShiftsPreset` and `PRESET_BY_LABEL` hold only
  «شیفت جاری» → `current`, «شیفت قبلی» → `previous`, «روز قبلی» → `previous-day`, «هفته قبلی» → `previous-week`,
  «ماه قبلی» → `previous-month`.
- Every step of the three blocks is already defined (`{actor} لیست رویدادهای سیستم را با بازه آماده {string} مشاهده می
  کند`, the events table, «اکنون … ساعت … باشد», «فقط رویدادهای ردیف … نمایش داده شود»), so there is no planned steps
  file. The door stays HTTP, as for the whole area.
- The old rule «… و «شیفت قبل» شیفتی است که پیش از آن تمام شده» is removed when the changed one goes live; its label
  «شیفت قبل» no longer resolves.

## Interaction with planned tasks

- `shift-time-filter-boms` (Backlog) writes the copy «زمان» into its plan (the button its page object finds by name, the
  chip prefix it strips for the export header). Whichever of the two lands second updates the other's references:
  if this task lands first, the BOM lead finds the button as «بازه زمانی» and strips «بازه زمانی: »; if the BOM task
  lands first, this task's frontend and QA steps also rename it on `/boms` and the dashboard (page object, specs). The
  plan says so.
- `shift-time-filter-qc` relies on `previous-day` for the QC dashboard's opening view.

## Technical decisions

1. **Replace, don't add, the preset values** (Approach 1): only our own frontend calls the endpoint.
2. **English values `previous-day`, `previous-week`, `previous-month`**, mirroring `previous`.
3. **The cut is the start of the running segment**, also when the running segment is closed time: at a closed hour,
   «روز قبلی» is the day of work before that closed stretch began.
4. **«روز قبلی» keeps the segment that reaches 24 hours whole**, so it is never less than a day of work when one exists.
5. **«روز قبلی» looks back at most 31 shift days** and returns what it found, so a long shutdown can't make a read walk the
   whole calendar.
6. **Week and month are measured in Tehran days from the cut** (`plusTehranDays`), the same clock time, as #203's day
   arithmetic; closed time stays in.
7. **A segment belongs to a span only if it lies wholly inside it** (`startsAt >= windowStart`, `endsAt <= cut`), so a
   shift that started before the window is left out rather than cut.
8. **The mode toggle and heading are renamed too**, so a screen reader hears one name for the filter.

## Decided by the technical person

None that concern this task. (The technical person's decision in this chat, opening the shift calendar's read endpoints
to every role, belongs to `shift-time-filter-boms`; the audit log's readers already have access.)

## Testing

- Backend unit (`recent-shifts.spec.ts`): the worked examples above; `previous-day` at a closed hour; with fewer than 24 h
  of work in 31 days; with no program (`[]`); `previous-week` on a day whose current shift started in the evening.
- HTTP (`shift-scheduling.http.spec.ts`): each new value answers 200; `today` answers 400.
- Frontend unit: labels, chip text «بازه زمانی: روز قبلی», the dialog's five buttons and heading, audit-log button name.
- Acceptance: the three blocks below, over HTTP.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/audit-logging/audit-log-shifts.feature | rule | "بازه آماده «شیفت جاری» از شروع شیفت در جریان تا اکنون و «شیفت قبلی» شیفتی است که پیش از آن تمام شده" | changed | - | "بازه آماده «شیفت جاری» از شروع شیفت در جریان تا اکنون و «شیفت قبل» شیفتی است که پیش از آن تمام شده" |
| acceptance-tests/specs/audit-logging/audit-log-shifts.feature | rule | "بازه آماده «روز قبلی» شیفت های کاری درست پیش از شیفت جاری است که روی هم یک روز می شوند و ساعت های تعطیل در آن رد می شوند" | new | - | - |
| acceptance-tests/specs/audit-logging/audit-log-shifts.feature | rule | "بازه های آماده «هفته قبلی» و «ماه قبلی» همه شیفت های 7 یا 30 روز پیش از شروع شیفت جاری هستند و تعطیلی های داخل آن را هم دارند" | new | - | - |
