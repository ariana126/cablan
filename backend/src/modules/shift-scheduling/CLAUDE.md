# Shift scheduling (`src/modules/shift-scheduling/`)

The factory's shift programs («برنامه شیفت»), the corrections of single days, and the calendar that follows from
them. Design: `docs/superpowers/specs/2026-12-29-shift-programs-design.md`. A shift is a span of time; nobody is
assigned to one.

## The calendar

- **No shift is stored.** `ShiftCalendar` works out any day from every program and every correction, on each read, so
  an edit, a cancellation or a correction shows everywhere at once. Don't cache or materialise its answers.
- **Its rules are in the comments of `domain/service/shift-calendar.ts`**: read them before touching a tie, a cut day or
  a correction. Days always follow one another with no hole and no overlap, and two can start on one date.
- **Another module reads it only through framework's `ShiftCalendarReader`**, bound in `infrastructure/`; that is
  why this module is `@Global()`. Inside the module use `ShiftCalendarLoader`.
- **A program's place in `list()` is a rule, not a display order**: of two alike that start together, the one defined
  later wins. `sequence` holds it, and an edit must not move it.
- **A correction belongs to no program.** It covers exactly the day it corrected, and stands when that day's program is
  cancelled.
- **A day later is the same clock time**, never 24 hours: use `domain/tehran-time.ts`.

## Writing

- **Every command runs in `runExclusively(SHIFT_CALENDAR_LOCK)`**, since each checks its change against the whole
  calendar. A new one must too.
- An edit refuses a started program before it looks at the new details, and judges the new start by the calendar
  `without()` the program itself.
- **Stored rows go through the same factories as new ones**, so tightening a rule of `ShiftProgram`, `DayShifts` or
  `ShiftName` makes every read fail on older rows. Migrate them first.
- The current shift may not change, but the rest of its day may: `CorrectShiftDay` compares the running segment before
  and after, not the day.

## HTTP

- **The calendar's reads are for every role (`SHIFT_CALENDAR_READER_ROLES`); correcting a day and the programs are
  for the planners.** A new route on `ShiftCalendarController` names its own `@Roles()`: the class has none.
- **Dates go in Gregorian (`2027-01-06`) and come out Jalali (`1405/10/16`)**, in problems too. A `dayIndex` counts
  from 1.
- `GET shift-calendar/current` writes its response by hand: Nest answers a returned `null` with an empty body, which
  isn't JSON.
- Names are limited by `@IsNameUpTo`, not `@MaxLength`, which counts an emoji as one character and the domain as two.
- An HTTP spec's clock must stand before today, or the guard finds the test's token expired.
