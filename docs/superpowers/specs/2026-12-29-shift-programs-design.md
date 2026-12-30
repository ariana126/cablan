# Factory shift programs: define, edit, cancel and correct («برنامه شیفت»)

- **Task:** `shift-programs`
- **Date:** 2026-12-29
- **Plan:** [the implementation plan](../plans/2026-12-29-shift-programs.md)
- **Agreed scenarios:** [shift-programs.feature](../../../acceptance-tests/specs/shift-scheduling/shift-programs.feature)
- **Follow-up task (agreed separately, not part of this one):** `audit-log-shifts`, which shows each audit entry's shift
  and filters the audit log by shift. It needs this task first.

## Intent and why

The business wants to know, for **every event that happens in the system**, which factory shift it happened in, so it
can later build reports per shift. Examples: users created, analyses defined, management approvals, QC inspections,
PM executions, and every kind of event added later.
The first step is to let the factory define its shifts in Cablan. This task does that. The follow-up task stamps the
audit log with them.

A **shift** here is only a span of time («شیفت صبح ۶ تا ۱۸»). It has nothing to do with who was at work: no person is
assigned to a shift, now or in this design. The factory's current week is:

| Day | Shifts |
| --- | --- |
| Saturday to Wednesday | morning 06:00–18:00, night 18:00–06:00 next morning |
| Thursday | morning 06:00–14:00, evening 14:00–22:00, night 22:00–06:00 Friday |
| Friday | closed from 06:00 Friday to 06:00 Saturday |

The program changes sometimes, for Nowruz for example. Sometimes the past has to be corrected too: if the power was
cut for six hours, one 12-hour shift becomes a 6-hour shift and 6 hours closed.

Only the **Factory Manager** and the **System Admin** see the page and do everything on it.

## Ubiquitous language

| Term (Persian) | Meaning |
| --- | --- |
| برنامه شیفت (shift program) | A named cycle of N days that starts at a given instant. It is either **one-time** («یک باره») or **repeating** («تکرارشونده»). |
| روز دوره (cycle day) | Day 1…N of a program. Each holds zero or more shifts. |
| شیفت (shift) | A named span inside a day, given by wall-clock times in Tehran: «صبح 06:00 تا 18:00». |
| نام شیفت | One of صبح, عصر, شب, تعطیل, or a custom name («نام دلخواه») such as «شیفت اضافه کاری». |
| روز شیفت (shift day) | A concrete 24-hour day of the calendar as the programs produce it. It starts at the program's start time of day (06:00 for the factory) and is named by the Tehran Jalali date of its start: «روز 1405/10/16». |
| تعطیل (closed) | A span with no shift: either an explicit «تعطیل» shift or a gap the program left. Both read «تعطیل». |
| شیفت در جریان (current shift) | The shift or closed span that contains "now". |
| اصلاح شیفت های روز (day correction) | Replacing the shifts of one shift day, past or future, without touching any program. |

## Goals

- The Factory Manager and the System Admin can define a program: its name, its start, its length, its shifts per
  cycle day, and whether it is one-time or repeating.
- They can see the current shift, the programs with their status, and the shifts of any day.
- They can edit or cancel a program that has not started.
- They can correct the shifts of any day, past or future, except the shift that is running now.
- Every definition, edit, cancellation and correction is an audit entry.
- The calendar can answer "which shift contains instant t?" for any t. The follow-up task needs exactly that.

## Non-goals

- Showing shifts in the audit log, or filtering by them. That is the follow-up task `audit-log-shifts`.
- Any report per shift. Those will be separate tasks.
- People, rosters, attendance, or who worked which shift.
- A home-page shortcut for the new page (not agreed; the menu entry is the way in).

## Anti-goals

- **Rewriting the past by accident.** A new or edited program may only start once the current shift has ended. The
  past changes only through an explicit, audited day correction.
- **Changing the shift that is running.** The current shift can't be corrected until it ends.
- **Losing an event's shift because a day has no shifts.** Every instant belongs to exactly one span: a shift or
  «تعطیل». Only the time before the first program has none.

## Business rules (as agreed)

1. **A program** has a name, a start instant, a cycle of N ≥ 1 days, and per cycle day a list of shifts (possibly
   empty). Each shift has a name (صبح, عصر, شب, تعطیل, or a custom name) and a from/to wall-clock time in Tehran.
2. **Days begin at the program's start time.** Every day of a program begins at the start's time of day (06:00 when
   it starts at 06:00) and lasts until the same time the next day. A shift that crosses midnight, such as night
   18:00–06:00, belongs to the day it started in.
3. **Gaps are closed.** Any part of a day that no shift covers reads «تعطیل», from the gap's start to its end.
4. **No overlap.** Two shifts of one day must not overlap. Refusal: «شیفت های "صبح" و "عصر" روز 1 روی هم افتاده اند».
   A shift may not run past its day's end, either.
5. **Repeating programs** start again at day 1 when the cycle ends, and run until a later program takes over.
6. **One-time programs** run once. When one ends, the **last repeating program** runs again. Its days follow the
   calendar, as if it had kept running underneath. If the day after is Thursday, Thursday's shifts run.
7. **The start of a new program** is the end of the current shift, or the end of a later one. "The current program
   runs until that moment." A start at the end of a shift that has already passed is refused: «برنامه جدید نمی تواند
   پیش از پایان شیفت در جریان شروع شود». When no program exists yet, there is no current shift, and any instant not in
   the past may start the first one.
8. **Edit and cancel** are allowed only before the program starts. After it has started, both are refused: «برنامه ای
   که شروع شده قابل ویرایش یا لغو نیست».
9. **Day corrections.** The shifts of any shift day, past or future, can be replaced. The correction may not change
   the current shift: «شیفت در جریان تا پایان آن قابل اصلاح نیست». A correction changes that day only. Programs,
   and the same cycle day in later cycles, are untouched. Past days have no time limit.
10. **Who.** Only the Factory Manager and the System Admin read the page and make every change. Every other role gets
    an access-denied refusal.
11. **Audit.** Defining, editing, cancelling and correcting each write one audit entry of record type «برنامه شیفت».
    Their events read «ثبت برنامه شیفت», «ویرایش برنامه شیفت», «لغو برنامه شیفت» and «اصلاح شیفت های روز».

### Worked example (the background of every scenario)

The weekly program is defined as repeating, 7 days, starting 1405/10/12 06:00 (a Saturday). Days 1–5 have morning
06:00–18:00 and night 18:00–06:00. Day 6 has morning 06:00–14:00, evening 14:00–22:00 and night 22:00–06:00. Day 7 has
no shifts. Then:

- 1405/10/12: صبح 06:00 تا 18:00، شب 18:00 تا 06:00
- 1405/10/17 (Thursday, day 6): صبح 06:00 تا 14:00، عصر 14:00 تا 22:00، شب 22:00 تا 06:00
- 1405/10/18 (Friday, day 7): تعطیل 06:00 تا 06:00
- 1405/10/19: back to day 1.

A one-time 2-day program starts at the end of the night shift of 1405/10/13, that is 1405/10/14 06:00. Its day 1 has
only morning 06:00–14:00. Then 1405/10/14 reads «صبح 06:00 تا 14:00، تعطیل 14:00 تا 06:00» and 1405/10/15 reads «تعطیل
06:00 تا 06:00». On 1405/10/16 the weekly program is back, on its day 5. 1405/10/17 is its day 6, with three shifts.
This is the calendar alignment of rule 6.

## Approaches

1. **Programs plus day corrections, with the calendar resolved on read (chosen).** Store each program, and each day
   correction, as small records. Work out any day's shifts, or the shift of any instant, with a pure function over
   them.
   - *For:* An edit, a cancellation and a correction show at once wherever shifts are read. Nothing is generated
     ahead, and there is no background job. A repeating program needs no end date. The follow-up task can find the
     shift of an old audit entry by its instant, with no backfill, and a later correction re-labels those entries by
     itself, as the follow-up task's rules require.
   - *Against:* Every read evaluates the timeline. With the handful of programs a factory has, that costs nothing.
2. **Materialise concrete shift rows ahead of time** (generate, say, 60 days ahead each night, and write corrections
   onto the rows).
   - *For:* Queries per shift are plain table reads.
   - *Against:* It needs a scheduler, which Cablan does not have. A repeating program is infinite, so rows run out.
     Editing a future program means deleting and regenerating rows, so there are two sources of truth.
3. **One "factory calendar" aggregate** holding all programs and corrections.
   - *For:* Every invariant is checked in one place.
   - *Against:* It grows with every correction forever. Every write contends on one row, and loading it means loading
     all history. The same consistency comes cheaper from approach 1 with an exclusive unit of work.

Approach 1 is chosen. It follows the domain's own words ("a program", "correct a day") and needs no new
infrastructure. It also gives the follow-up task what it needs without a data migration.

## Design

### Backend: a new module `shift-scheduling`

The concept belongs to no existing module: `maintenance` is equipment, and `boms` is daily BOMs. The new module
stands alone, as `maintenance` and `finance` do. It imports no feature module, and only `audit-logging` imports its
`domain/events/`. It follows the vertical-slice layout and the "new module" checklist in `backend/CLAUDE.md`:

- the path alias in `tsconfig.json` and Jest's `moduleNameMapper`;
- `prisma/schema/shift-scheduling.prisma`;
- an exception mapper registered in `exception.filter.ts`;
- its controllers in `src/route-roles.spec.ts`;
- its name in the audit rule of `.dependency-cruiser.cjs`.

#### Domain

- **`ShiftName`** (value object): `{ kind: 'morning' | 'evening' | 'night' | 'closed' | 'custom', customName?: string }`.
  A custom name is trimmed, goes through `toAsciiDigits`, may not be empty, and is at most 50 characters. It must
  not equal one of the four preset words; those map to their kind. The Persian words are صبح, عصر, شب and تعطیل.
- **`WallClockTime`** (value object): `HH:mm`, 00:00–23:59.
- **`ShiftSpec`** (value object): a name, `from` and `to`. Inside a day that starts at clock time S, a time T sits at
  offset `(T − S) mod 24h`. A `to` equal to S sits at 24h, the day's end. A shift is valid when
  `offset(from) < offset(to)`. So night 18:00–06:00 in a day starting at 06:00 is offsets 12h–24h. A shift that would
  pass the day's end, such as 02:00–08:00 in a 06:00 day, is refused.
- **`DayShifts`** (value object): an ordered list of `ShiftSpec`. Its factory sorts by offset. It refuses an overlap
  with **`ShiftsOverlap`**, a `DomainException` that carries the day index (or the date, for a correction) and both
  names.
- **`ShiftProgram`** (aggregate): id, name (trimmed, `toAsciiDigits`, 1–100 characters), kind (`one_time` |
  `repeating`), `startsAt` (instant), `cycleDays` (1–366), `days: DayShifts[]` of length `cycleDays`. Its methods are
  `define(...)`, `edit(..., now)` and `cancel(now)`. Edit and cancel throw **`ShiftProgramAlreadyStarted`** when
  `now >= startsAt`. They record `ShiftProgramDefined`, `ShiftProgramEdited` (with only what changed; nothing when
  nothing changed) and `ShiftProgramCancelled`. Cancel is a hard delete through the repository's `delete()`: a
  program that never ran is referenced by nothing. Its audit entry is its trace.
- **`ShiftDayCorrection`** (aggregate): id, `dayStartsAt` (instant, unique), `date` (the Tehran Jalali date of
  `dayStartsAt`, kept for reading), `shifts: DayShifts`. A second correction of the same day loads and replaces the
  existing one. It records `ShiftDayCorrected`, with the shifts before and after.
- **`ShiftCalendar`** (pure domain service, no I/O): built from all programs and all corrections. Its methods are:
  - `programAt(t)`: among programs with `startsAt <= t` that are either repeating, or one-time with
    `t < startsAt + cycleDays days`, the one with the **latest `startsAt`**. This gives rules 5–7 and the calendar
    alignment of rule 6: a repeating program's cycle-day index is `floor(daysSince(startsAt, t)) mod cycleDays`, so
    it carries on as if it had run underneath. A later repeating program fully supersedes an earlier one from its
    start.
  - `dayAt(t)`: the shift day containing t. It is that program's day, cut where another program takes over. A
    correction whose window `[dayStartsAt, dayStartsAt + 1 day)` contains t wins over programs inside that window.
  - `segmentsOf(day)`: the day's shifts, with gaps filled as `closed` segments, each as a concrete `[start, end)`
    pair of instants.
  - `segmentAt(t)`: the shift or closed segment containing t, or `null` before the first program.
  - `daysBetween(fromDate, toDate)`: the shift days whose start falls on those Tehran dates, for the page.

  Day arithmetic is done **in Asia/Tehran wall-clock time** with `@date-fns/tz` (already a dependency, used by
  `framework/domain/jalali-date-time.ts`). "Plus one day" means the same clock time on the next calendar day, never
  `+ 86 400 000 ms`. Iran has had no DST since 2022, but the calendar must not depend on that.

#### Application

The commands run under `UnitOfWork.runExclusively('shift-calendar')`, so each one validates against a timeline that
cannot change under it.

- **`DefineShiftProgram`**: builds the calendar from the repositories. If any program exists, `startsAt` must be ≥
  the end of `segmentAt(now)`, and must equal the end of some segment of the calendar (rule 7). Otherwise it throws
  **`ShiftProgramStartsTooEarly`**. With no program at all, `startsAt >= now` is enough. Then it saves.
- **`EditShiftProgram`**: does what `DefineShiftProgram` does for the new start, and calls `edit(..., now)`.
- **`CancelShiftProgram`**: calls `cancel(now)`, then deletes.
- **`CorrectShiftDay(date, shifts)`**: finds the shift day that starts on `date` through `daysBetween`. It answers
  404 `shift-day-not-found` when no program covers that date. It builds the new `DayShifts` against that day's start
  time. Then it checks rule 9: if the day contains now, the segment containing now before the correction must appear
  unchanged (same name, same start and end) after it. Otherwise it throws **`CurrentShiftCannotBeCorrected`**.
- **Queries:** `ListShiftPrograms` returns each program with its status from the clock (`not_started`, `running`,
  `ended`) and its cycle days. A repeating program is `running` until a later repeating program starts, then
  `ended`. A one-time program is `running` inside its window, otherwise `not_started` or `ended`.
  `GetShiftDays(from, to)` returns each shift day with its date, `startsAt`, `corrected: boolean`, the program's name,
  and its segments (name, `from`, `to`, start and end instants). `GetCurrentShift` returns the segment containing now,
  with its day's date, or `null`.

Repositories go through `txHost.tx`, as every query that can run inside a unit of work must. All the reads are small,
since a factory has a handful of programs and one row per corrected day, so a query loads all programs and all
corrections. If corrections ever grow large, they can be read for the requested range and its neighbours only.

#### HTTP

All routes take `@Roles(SystemAdmin, FactoryManager)` through a new `SHIFT_PLANNER_ROLES` list in
`framework/domain/role.ts`.

| Route | Does |
| --- | --- |
| `GET /api/shift-programs` | the programs with status |
| `POST /api/shift-programs` | define → `{ id }` (201) |
| `PUT /api/shift-programs/:id` | edit (204) |
| `DELETE /api/shift-programs/:id` | cancel (204) |
| `GET /api/shift-calendar/days?from=YYYY-MM-DD&to=YYYY-MM-DD` | shift days whose start falls on those Tehran calendar dates (Gregorian `YYYY-MM-DD` on the wire, as `core/date/calendar-date.ts` expects); at most 62 days per request |
| `GET /api/shift-calendar/current` | the current segment, or `null` |
| `PUT /api/shift-calendar/days/:date` | correct that shift day (204) |

The request body for a program is
`{ name, kind: 'one_time' | 'repeating', startsAt: ISO instant, cycleDays, days: [{ shifts: [{ name, from, to }] }] }`.
`days` has exactly `cycleDays` items. A shift `name` is free text: the four preset words map to their kinds, and
anything else is a custom name. The correction body is `{ shifts: [{ name, from, to }] }`. DTOs validate the shapes,
`HH:mm` and the lengths, so no invalid value reaches a value-object factory as a 500.

| Problem type | Status | When |
| --- | --- | --- |
| `shift-program-starts-too-early` | 409 | rule 7 |
| `shifts-overlap` | 400 | rule 4, with `dayIndex` or `date`, and `first` and `second` (the two names) |
| `shift-outside-day` | 400 | a shift runs past its day's end |
| `shift-program-already-started` | 409 | rule 8 |
| `current-shift-cannot-be-corrected` | 409 | rule 9 |
| `shift-day-not-found` | 404 | correcting a date no program covers |

#### Audit logging

There is a new `AuditRecordType`, `ShiftProgram`, and two new `AuditAction`s: `Cancelled` and `DayCorrected`.
Defining writes `Registered`, editing writes `Edited` (the diff), cancelling writes `Cancelled`, and correcting writes
`DayCorrected` with the correction's id as `recordId`. Every entry has the record type `ShiftProgram`, because the
agreed scenario shows «اصلاح شیفت های روز» under «برنامه شیفت». A correction's `subject` is the day
(`{ field: 'day', value: '1405/10/16' }`). Its lines are the day's shifts before → after, rendered like
«صبح 06:00 تا 18:00، شب 18:00 تا 06:00». Visible to both readers of the log, since this is not finance. The frontend
labels: record type «برنامه شیفت»; actions «ثبت برنامه شیفت», «ویرایش برنامه شیفت», «لغو برنامه شیفت», «اصلاح شیفت های
روز»; in every label map that `frontend/src/app/core/CLAUDE.md` ("Audit labels") lists.

### Frontend: the «برنامه شیفت» page

- A new feature `features/shift-programs/`, route `shift-programs`. Its entry goes in `SYSTEM_ADMINISTRATION` in
  `core/identity/navigation.ts`, after «رویداد های سیستم», with its own `SHIFT_PLANNERS` list (system_admin,
  factory_manager). It needs an icon in `navigation-icon.ts`. A `core/shift-scheduling/` gateway maps the API.
- The page, a list page as `ui/CLAUDE.md` describes, from top to bottom:
  1. A card «شیفت فعلی» with the current segment, such as «شب 1405/10/16, 18:00 تا 06:00». With no program it reads
     «هنوز برنامه شیفتی تعریف نشده است».
  2. The page action «تعریف برنامه جدید».
  3. A data sheet «برنامه‌ها»: name, start, «N روز، یک باره / تکرارشونده», and a status badge («در حال اجرا», «شروع
     نشده», «تمام شده»). A program that has not started has «ویرایش» and «لغو» (with a confirmation).
  4. A data sheet «شیفت‌های روزها»: one card per shift day for a week, with «هفته قبل» / «هفته بعد». Each card shows
     the day's date and its segments in order, gaps as «تعطیل». A corrected day is marked «(اصلاح‌شده)». The current
     segment is marked «در جریان». Every day has «اصلاح شیفت‌های این روز».
- **The program dialog** has these fields:
  - name;
  - the start, a select «شروع: از پایان شیفت» listing the ends of the current and the next segments from
    `shift-calendar/days`. With no program yet, it is a Jalali date-and-time field instead;
  - the number of cycle days;
  - per cycle day, rows of shifts: a name select of صبح, عصر, شب, تعطیل and «نام دلخواه», where «نام دلخواه» reveals a
    text field, plus «از» and «تا». Each day has «افزودن شیفت» and a remove button per row. The Jalali date that each
    cycle day first falls on is shown beside it;
  - a radio «فقط همین یک بار؛ بعد برنامه تکرارشونده قبلی ادامه پیدا کند» / «تکرار شود تا برنامه بعدی».
- **The correction dialog** has the same shift rows for one day, prefilled with the day's current shifts. Explicit
  «تعطیل» rows are kept, and gaps are not turned into rows.
- Refusals show in the dialog's alert, in Persian, from `server-errors.ts`:

  | Problem | Message |
  | --- | --- |
  | `shift-program-starts-too-early` | «برنامه جدید نمی تواند پیش از پایان شیفت در جریان شروع شود.» |
  | `shifts-overlap` | «شیفت های «X» و «Y» روز N روی هم افتاده اند.» |
  | `shift-outside-day` | «شیفت «X» از پایان روز می گذرد.» |
  | `shift-program-already-started` | «برنامه ای که شروع شده قابل ویرایش یا لغو نیست.» |
  | `current-shift-cannot-be-corrected` | «شیفت در جریان تا پایان آن قابل اصلاح نیست.» |

  A 403 maps as every dialog's does.
- Instants show in Tehran time (`formatTehranJalaliDateTime`), since shift times are the factory's clock. Digits are
  Persian per `core/CLAUDE.md`.

### Acceptance tests: a new area `shift-scheduling`

- **Door, by the voice.** An active `When` (define, edit, cancel, correct, view a day) drives the page. A passive
  `Given` and every attempt by a role without access («… تلاش می کند …») go through the API. «شیفت های روز … … باشد» is
  a fact about the system, read over the API (`GET shift-calendar/days`) through an observer, as the root
  `acceptance-tests/CLAUDE.md` asks. A refusal message is read in the dialog's alert when the attempt was made in the
  browser.
- **The Background's program** is defined over the API, as the System Admin through `performAsTheSystemAdmin`. It is
  defined while the clock still stands at `scenarioStartInstant` (2026-01-01, that is 1404/10/11), so its start,
  1405/10/12 06:00, lies in the future, and as the first program it needs no current shift. «اکنون … باشد» then moves
  the clock forward.
- **"از پایان شیفت <name> <date>"** resolves through the calendar: the end of the segment named `<name>` on shift day
  `<date>`. The audit outline's first row names the night shift of 1405/10/18. That day is a Friday in the weekly
  program and has only «تعطیل», so the helper falls back to the end of that shift day (1405/10/19 06:00), which is a
  segment end. The row is about the audit entry only. The agreed text is kept as is.
- A new row in the areas table of `acceptance-tests/CLAUDE.md`, and `screenplay/shift-scheduling/CLAUDE.md` with these
  traps.

## Technical decisions

1. **The calendar is resolved on read** (approach 1), for the reasons above.
2. **A new standalone module `shift-scheduling`**, with no ADR. It follows ADR 0003 and ADR 0009's pattern exactly,
   as `maintenance` was added without one: no new dependency direction and no new mechanism. Only `audit-logging`
   imports its events, which ADR 0009's compliance already allows. How `audit-logging` will *read* the calendar in the
   follow-up task (a port in `framework/`) is that task's decision.
3. **Day arithmetic in Asia/Tehran wall-clock time**, because the business states shift times on the factory's clock.
   The test suite's «اکنون» is Tehran time too.
4. **One-time windows and repeating supersession by latest start**. That is the smallest rule that yields every agreed
   example, rules 5–7 and the calendar alignment included.
5. **Corrections are keyed by the shift day's start instant and win inside their 24-hour window.** A correction is "this
   day was really like this", which no later program should undo.
6. **The start must be the end of a segment**, never an arbitrary instant once a program exists. That is the agreed
   wording («از پایان کدام شیفت»), and it keeps program changes on shift boundaries.
7. **Cancel deletes the program.** It never ran, so nothing refers to it, and the product-wide dependency rule is
   untouched. Its audit entry is the record.
8. **Commands run in `runExclusively('shift-calendar')`**, so two writers can't both validate against the old timeline.
9. **Days and shifts are stored as JSONB** on their aggregate's row (`shift_program.days`,
   `shift_day_correction.shifts`). They are value objects, replaced whole and never queried by their parts.
   `shift_day_correction.day_starts_at` gets a unique index.
10. **The current-shift rule compares segments, not days.** A correction is refused only when the segment containing
    now would change, so the morning of a day whose night shift is running can still be corrected. That is the agreed
    scenario «اصلاح شیفت تمام شده روزی که شیفت دیگرش در جریان است».
11. **Limits that nobody stated, chosen so that no real case reaches them:** a program name of 1–100 characters, a
    custom shift name of 1–50, 1–366 cycle days, and at most 62 days per days request.

## Decided by the technical person

None.

## Settled while building

Where these differ from the text above, these are what was built.

- **Days can be cut.** A program may start in the middle of another's day, and a one-time program may end in the middle of one. The
  interrupted day is then shorter, and what resumes is a shift day of its own, so one date can hold two shift days.
- **A correction covers exactly the day it corrected**: `shift_day_correction` also stores `day_ends_at`, instead of always
  counting 24 hours. A program that later starts strictly inside a corrected day takes over at its start (rule 7), against decision 5.
  A program that starts at or before that day's start does not undo the correction.
- **Which day of a date.** `PUT /api/shift-calendar/days/:date` takes the Gregorian date and an optional `startsAt` that picks one of
  two shift days on it; without it, the first. A first correction that changes nothing stores nothing and writes no entry.
- **A start** may not be in the past, before the current shift's end, or strictly inside a shift or closed span. Before the first
  program begins there is no current shift, so any other future instant will do. An edit is checked against the calendar
  without the edited program, and `GET /api/shift-calendar/days` takes `withoutProgramId` so that the dialog lists the same starts.
  An edit of a started program is refused for that reason first.
- **Two programs with one start:** the one-time one wins, then the one defined later.
- **The page** also has «رفتن به تاریخ», since past days have no limit and weeks alone are not enough. It can't offer an
  ended start, nor an edit of a started program, so the scenarios try those two over the API.
- **Known and left as is:** cancelling or moving a program that is still ahead can lengthen the running shift, when an earlier
  cancellation had left that shift cut at the program's start. Rule 8 allows it.
- **For `audit-log-shifts`:** `ShiftCalendar.daysBetween` throws on a date that doesn't exist (1405/13/01), so its filter must refuse
  or empty such a date itself. That task
  renamed this module's own `ShiftCalendarReader` to `ShiftCalendarLoader`, as the framework port took the name.

## Constraints

- The product-wide rule that records in use can't be edited or deleted does not bite: nothing references a program or
  a correction.
- ADR 0007: every change and its audit entry commit together.
- `Clock` only, never `new Date()`. Under test it is a `TunableClock`.
- Persian, right to left, no physical CSS properties; the `cablan-design-system` skill for the page.

## What is left to the builder

- The exact page layout within the design system, the icon, and the paging of the days sheet (a week at a time is the
  intent).
- Internal names of classes and files beyond those named here.
- How the acceptance helpers map the event labels for «برنامه شیفت» (the existing audit questions take a label and a
  record-type label).

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/shift-scheduling/shift-programs.feature | feature | "برنامه شیفت کارخانه" | new | - | - |
