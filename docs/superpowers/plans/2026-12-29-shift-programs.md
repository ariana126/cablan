# Factory shift programs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the Factory Manager and the System Admin define, edit, cancel and correct the factory's shift programs on
a new «برنامه شیفت» page, with every change audited.

**Architecture:** A new standalone backend module `shift-scheduling` stores programs and day corrections. A pure domain
service `ShiftCalendar` resolves any day's shifts, or the shift of any instant, on read. Audit logging subscribes to
the module's four events. The frontend gets a new page under «مدیریت سیستم». The acceptance suite gets a new area
`shift-scheduling`.

**Tech Stack:** NestJS + Prisma + Postgres (DDD + CQRS), `@date-fns/tz` + `date-fns-jalali`; Angular + Material
(signal forms); Cucumber + Serenity/JS (Screenplay).

**Spec:** `docs/superpowers/specs/2026-12-29-shift-programs-design.md`. Read it whole first: the business rules,
the worked example, the routes, the problem types and the Persian messages are pinned there and not repeated here.

## Global Constraints

- Each task belongs to one project, and is implemented by that project's agent (`qa-engineer`, `backend-engineer`,
  `frontend-engineer`), who reads its project's `CLAUDE.md` files first. Order: QA red → backend → `make
  sync-api-contract` (main session) → frontend → QA green.
- The text of `acceptance-tests/specs/shift-scheduling/shift-programs.feature` is agreed: no agent changes it.
- Roles: `system_admin` and `factory_manager` only, for every route and the page. Every other role is refused (403).
- All shift times are Asia/Tehran wall-clock time. "Plus one day" is the same clock time on the next calendar day,
  never `+ 86 400 000 ms`.
- Never `new Date()` for now: inject `Clock`.
- Problem types: `shift-program-starts-too-early` (409), `shifts-overlap` (400, carries `dayIndex` or `date`,
  `first`, `second`), `shift-outside-day` (400), `shift-program-already-started` (409),
  `current-shift-cannot-be-corrected` (409), `shift-day-not-found` (404).
- Audit: record type `ShiftProgram` («برنامه شیفت»); actions `Registered` «ثبت برنامه شیفت», `Edited` «ویرایش برنامه
  شیفت», new `Cancelled` «لغو برنامه شیفت», new `DayCorrected` «اصلاح شیفت های روز».
- Preset shift names, exactly: صبح (`morning`), عصر (`evening`), شب (`night`), تعطیل (`closed`). Anything else is
  `custom`.
- Persian UI copy and RTL; no physical CSS properties; the `cablan-design-system` skill for the page.

## Review Focus

1. **A shift that crosses midnight** (night 18:00–06:00 in a day starting 06:00) must be valid and belong to the day it
   started in. A shift like 02:00–08:00 in a 06:00 day must be refused with `shift-outside-day`, never silently split.
   Pinned in Task 2.
2. **Two programs in effect at once.** A one-time program in the middle of a repeating one must hand back to the
   repeating one on its calendar day (the worked example: 1405/10/17 is day 6). A later repeating program must supersede
   an earlier one completely. Pinned in Task 2.
3. **Correcting a day whose other shift is running** must be accepted when the running segment is unchanged, and refused
   when it changes. That includes a running *closed* gap that a correction would turn into a shift. Pinned in Task 3.
4. **The very first program**, when there is no current shift, must accept any start not in the past. Pinned in Task 3.
5. **Persian digits typed in a custom shift name or program name** («شیفت ۲») must be stored with Latin digits
   (`toAsciiDigits`), like every name in the product. Pinned in Task 2.

---

### Task 1 (qa-engineer): the area, its helpers and the step definitions, red against the planned build

**Files:**
- Create: `acceptance-tests/screenplay/shift-scheduling/CLAUDE.md`, `acceptance-tests/screenplay/shift-scheduling/*.ts`
  (tasks and questions), `acceptance-tests/screenplay/ui/shift-programs-page.ts` (Lean Page Object, locators marked
  `ASSUMPTION` until the page exists)
- Create: `acceptance-tests/step-definitions/shift-scheduling/shift-programs.steps.ts`
- Modify: `acceptance-tests/CLAUDE.md` (one row in the areas table: `shift-scheduling | by the voice; «شیفت های روز …»
  and the attempts of other roles API | [notes](screenplay/shift-scheduling/CLAUDE.md)`)
- Modify: `acceptance-tests/screenplay/audit-logging/*` only where the label lookup needs «برنامه شیفت» and its four
  action labels
- Remove (write empty): `acceptance-tests/step-definitions/shift-scheduling/shift-programs.planned.steps.ts`
- Modify: `acceptance-tests/specs/shift-scheduling/shift-programs.feature`: remove the `@planned @task-shift-programs`
  line above `قابلیت:` **only in Task 6**, not here

**Interfaces:**
- Consumes: the HTTP contract in the spec, section "HTTP" (routes, bodies, problem types). Personas in
  `screenplay/common/personas.ts` (کامرانی is the Factory Manager, یاشار the System Admin, فرهادی the sales
  accountant). `common/observer.ts#performAsTheSystemAdmin`, `common/clock.ts`.
- Produces: real step definitions for every sentence that the planned file defined, with the same texts. That file
  is then emptied. Generalise with `{actor}`, `{actorName}` and `{string}` where a sentence repeats with other
  values: `'{actor} شیفت های روز {string} را در برنامه شیفت مشاهده می کند'`,
  `'شیفت های روز {string} {string} باشد'`, and so on. Keep exactly one definition per text.

- [ ] **Step 1: Read** the area files the steps touch: `screenplay/audit-logging/CLAUDE.md`, `support/system-clock.ts`,
  `common/clock.ts` and `common/observer.ts`.
- [ ] **Step 2: Write the helpers.**
  - `DefineShiftProgram.viaApiUsing(spec)` and `.using(spec)` (the browser).
  - `EditShiftProgram`, `CancelShiftProgram`, `CorrectShiftDay` (each with API and browser routes).
  - The question `ShiftsOfDay(date)`. It reads `GET shift-calendar/days?from=&to=` and renders a day as the
    scenarios write it: `"<name> HH:mm تا HH:mm"` joined by `"، "`, with presets in Persian and gaps as «تعطیل».
  - `endOfShift(name, jalaliDate)`. It resolves through the same endpoint: the end of the segment named `name` on that
    shift day. **If the day has no such segment, it gives the end of the shift day.** The audit outline's first row
    names «شب» on 1405/10/18, a Friday with only «تعطیل», so it resolves to 1405/10/19 06:00 Tehran.

  A cycle-day table's `روز دوره` column may hold a range, `1 تا 5`. A Jalali date with a time is Tehran time
  (`common/clock.ts`'s parser, not `parseJalaliDateTime`).
- [ ] **Step 3: The Background** «برنامه شیفت تکرارشونده 7 روزه … از "1405/10/12" ساعت "06:00" … اجرا شده باشد»
  defines the program over the API as the System Admin. It does so at `scenarioStartInstant` (1404/10/11), when it is
  the first program and its start is in the future. It must not move the clock.
- [ ] **Step 4: The Whens.**
  - Active Whens drive the page. That includes «… تعریف می کند», «… لغو می کند», «… تغییر می دهد», «… اصلاح می کند»,
    «… مشاهده می کند», and «کامرانی تلاش می کند … تعریف کند / ویرایش کند / اصلاح کند», whose refusals the page
    shows.
  - The attempts of roles without access go through the API, and leave the answer to «پیغام خطای عدم دسترسی نشان داده
    شود»: مصطفی, نیکروش, سینا, رضازاده, مسلمی and فرهادی.
  - Refusal Thens («به او گفته شود که …») read the dialog's alert, with the exact Persian messages of the spec's
    frontend table. The Then «… روز 1 روی هم افتاده اند» names the cycle day.
  - «برنامه شیفت "…" تعریف نشده باشد» reads `GET shift-programs` as an observer.
- [ ] **Step 5: The audit outline's preconditions.**
  - «… را که شروع نشده بود ویرایش کرده باشد» and «… لغو کرده باشد» first define the one-time program from the end of
    a later shift, then edit (change day 1 to صبح 06:00–10:00) or cancel it.
  - All of this is done as کامرانی over the API, each request asserting its answer.
  - The existing regex Then reads the entry.
- [ ] **Step 6: Run** `make acceptance-tests/check-steps`. Expected: no undefined or ambiguous step, and the feature
  parses. Then run `make acceptance-tests/lint` and `make acceptance-tests/typecheck`. Expected: clean.
- [ ] **Step 7: Write** `screenplay/shift-scheduling/CLAUDE.md`: the door per step, the Friday fallback of
  `endOfShift`, Tehran time, and the Background defined at `scenarioStartInstant`.
- [ ] **Step 8: Commit** `test(shift-programs): automate the shift-program scenarios (still @planned)`.

### Task 2 (backend-engineer): the domain of `shift-scheduling`

**Files:**
- Create under `backend/src/modules/shift-scheduling/domain/`:
  - `value/shift-name.vo.ts`, `value/wall-clock-time.vo.ts`, `value/shift-spec.vo.ts`, `value/day-shifts.vo.ts`
  - `shift-program.aggregate.ts`, `shift-day-correction.aggregate.ts`
  - `service/shift-calendar.ts` (pure), `service/shift-program.repository.ts`,
    `service/shift-day-correction.repository.ts` (ports)
  - `events/*.ts` (`ShiftProgramDefined`, `ShiftProgramEdited`, `ShiftProgramCancelled`, `ShiftDayCorrected`, with
    plain-data snapshots)
  - `exceptions/*.ts` (`ShiftsOverlap`, `ShiftOutsideDay`, `ShiftProgramAlreadyStarted`)
- Test: a `*.spec.ts` beside each file.

**Interfaces:**
- Produces:
  - `ShiftName.of(text: string): ShiftName`, with `kind: 'morning'|'evening'|'night'|'closed'|'custom'` and
    `customName?: string`. Presets come from the exact words صبح/عصر/شب/تعطیل; custom names are trimmed and go
    through `toAsciiDigits`, 1–50 characters.
  - `WallClockTime.fromString('HH:mm')`.
  - `ShiftSpec.of(name, from, to)`.
  - `DayShifts.of(specs: ShiftSpec[], dayStart: WallClockTime, where: { dayIndex: number } | { date: string })`. It
    throws `ShiftsOverlap` (carrying `where`, `first`, `second`) or `ShiftOutsideDay`.
  - `ShiftProgram.define({ id, name, kind: 'one_time'|'repeating', startsAt: Date, cycleDays: number, days:
    DayShifts[] })`, `edit(changes, now: Date)` and `cancel(now: Date)`. Program names are 1–100 characters, after
    `toAsciiDigits`; `cycleDays` is 1–366.
  - `ShiftDayCorrection.correct({ id, dayStartsAt: Date, date: string, shifts: DayShifts })` and `replace(shifts)`.
  - `new ShiftCalendar(programs: ShiftProgram[], corrections: ShiftDayCorrection[])`, with `programAt(t)`,
    `dayAt(t)`, `segmentsOf(day)`, `segmentAt(t)`, `daysBetween(fromJalaliDate, toJalaliDate)` and
    `segmentEnds(fromInstant, count)`.
  - Its types: `ShiftDay = { date: string /* 1405/10/16 */; startsAt: Date; endsAt: Date; programId: string | null;
    programName: string | null; corrected: boolean }` and `Segment = { name: ShiftName; from: string; to: string;
    startsAt: Date; endsAt: Date }`.

- [ ] **Step 1: Write the failing specs** with the spec's worked example. Build the weekly program from 1405/10/12
  06:00 Tehran (repeating, 7 days; days 1–5 صبح 06:00–18:00 and شب 18:00–06:00; day 6 صبح 06:00–14:00, عصر
  14:00–22:00, شب 22:00–06:00; day 7 empty), then assert:
  - `segmentsOf(dayAt(1405/10/17 08:00))` renders `صبح 06:00 تا 14:00، عصر 14:00 تا 22:00، شب 22:00 تا 06:00`;
  - 1405/10/18 renders `تعطیل 06:00 تا 06:00`; 1405/10/19 is day 1 again;
  - `segmentAt(1405/10/13 02:00)` is the night segment of shift day 1405/10/12;
  - `segmentAt(1405/10/12 18:00)` is night (a boundary belongs to the segment that starts there);
  - with a one-time 2-day program from 1405/10/14 06:00 (day 1 صبح 06:00–14:00): 1405/10/14 renders `صبح 06:00 تا
    14:00، تعطیل 14:00 تا 06:00`, 1405/10/15 renders `تعطیل 06:00 تا 06:00`, and 1405/10/17 is day 6 of the weekly
    program;
  - a later repeating program supersedes the weekly one from its start;
  - a correction of 1405/10/16 (صبح 06:00–12:00, تعطیل 12:00–18:00, شب 18:00–06:00) changes that day only, and
    1405/10/23 is unchanged;
  - `segmentAt` before the first program is `null`.

  In `day-shifts.vo.spec.ts`:
  - 18:00–06:00 in a 06:00 day is valid;
  - 02:00–08:00 throws `ShiftOutsideDay`;
  - صبح 06:00–14:00 with عصر 12:00–22:00 throws `ShiftsOverlap` with `first: صبح`, `second: عصر`, `dayIndex: 1`.

  In `shift-name.vo.spec.ts`: «شیفت ۲» is stored as «شیفت 2»; «تعطیل» is `closed`.

  In `shift-program.aggregate.spec.ts`: `edit` and `cancel` with `now >= startsAt` throw `ShiftProgramAlreadyStarted`;
  `edit` records `ShiftProgramEdited` with only the changed fields, and nothing when nothing changed.
- [ ] **Step 2: Run** `make backend/run-unit-tests`. Expected: FAIL, the modules don't exist.
- [ ] **Step 3: Implement** the files above. Day arithmetic uses `@date-fns/tz`'s `tz('Asia/Tehran')`. Jalali dates
  use `date-fns-jalali`, as `framework/domain/jalali-date-time.ts` does. `programAt(t)` picks, among programs with
  `startsAt <= t` that are repeating or one-time with `t < startsAt + cycleDays days`, the latest `startsAt`. The cycle
  index is whole Tehran days since `startsAt`, `mod cycleDays`. A correction wins inside
  `[dayStartsAt, dayStartsAt + 1 day)`.
- [ ] **Step 4: Run** `make backend/run-unit-tests`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shift-scheduling): shift programs, day corrections and the calendar`.

### Task 3 (backend-engineer): persistence, commands, queries, HTTP and audit

**Files:**
- Create: `backend/prisma/schema/shift-scheduling.prisma` with these tables:
  - `shift_program`: `id`, `name`, `kind`, `starts_at Timestamptz(3)`, `cycle_days int`, `days jsonb`, `sequence`;
  - `shift_day_correction`: `id`, `day_starts_at Timestamptz(3)` with a unique index, `day text` (the Jalali date, `1405/10/16`),
    `shifts jsonb`.

  Plus its migration, through `npx prisma migrate dev --create-only --name shift_scheduling` (read the draft).
- Create: `backend/src/modules/shift-scheduling/application/commands/{define-shift-program,edit-shift-program,cancel-shift-program,correct-shift-day}/`,
  `application/queries/{list-shift-programs,get-shift-days,get-current-shift}/`, `application/exceptions/`
  (`ShiftProgramStartsTooEarly`, `CurrentShiftCannotBeCorrected`, `ShiftDayNotFound`), `application/support/`
  (in-memory repositories)
- Create: `backend/src/modules/shift-scheduling/infrastructure/{shift-scheduling.module.ts,persistence/*,http/controllers/shift-program/*,http/controllers/shift-calendar/*,http/exception.mapper.ts}`
- Create: `backend/src/modules/audit-logging/application/event-handlers/shift-scheduling/*` (four handlers) and their
  entries in the `EventHandlers` list and `event-handlers/index.spec.ts`
- Modify:
  - `backend/src/framework/domain/role.ts`: `SHIFT_PLANNER_ROLES = [Role.SystemAdmin, Role.FactoryManager]`;
  - `src/framework/infrastructure/http/exception.filter.ts`: register the mapper;
  - `src/route-roles.spec.ts`;
  - the audit enums: `ShiftProgram`, `Cancelled`, `DayCorrected`;
  - `app.module.ts`, `tsconfig.json` `paths`, `package.json` Jest `moduleNameMapper`;
  - `.dependency-cruiser.cjs`: the module's name in the audit rule;
  - `backend/src/modules/shift-scheduling/CLAUDE.md`: new.
- Test: specs beside the handlers and the controllers (`signedInTestApp()`), plus
  `test/integration/shift-scheduling.int-spec.ts`.

**Interfaces:**
- Consumes: Task 2's Produces.
- Produces: the routes, bodies and problem types of the spec's "HTTP" section, exactly. Here are the response shapes,
  every field new and none nullable unless marked:
  - `GET /api/shift-programs` → `{ id, name, kind, startsAt, cycleDays, status: 'not_started'|'running'|'ended',
    days: [{ shifts: [{ name, from, to }] }] }[]`. A shift `name` is a Persian preset word or the custom name.
  - `GET /api/shift-calendar/days` → `{ date /* 1405/10/16 */, startsAt, endsAt, programName: string | null,
    corrected, segments: [{ name, from, to, startsAt, endsAt, closedGap: boolean }] }[]`.
  - `GET /api/shift-calendar/current` → `{ date, name, from, to, startsAt, endsAt } | null`.

- [ ] **Step 1: Write the failing handler specs** against the in-memory repositories, with the clock set as each case
  needs.
  - `DefineShiftProgram`:
    - refuses a start at the end of the morning of 1405/10/12 when now is 1405/10/13 10:00
      (`ShiftProgramStartsTooEarly`);
    - accepts the end of the night of 1405/10/13 (1405/10/14 06:00);
    - refuses a start that is not a segment end;
    - accepts any future start when no program exists.
  - `CorrectShiftDay`, with now 1405/10/16 20:00:
    - accepts a change of the morning only;
    - refuses changing the night to 18:00–02:00 (`CurrentShiftCannotBeCorrected`);
    - refuses turning a running closed gap into a shift;
    - with now 1405/10/17 10:00, accepts the power-cut correction of 1405/10/16;
    - answers `ShiftDayNotFound` for a date before the first program.
  - `EditShiftProgram` and `CancelShiftProgram` refuse after the start.
  - `ListShiftPrograms` gives the weekly program `running` and a superseded repeating one `ended`.
- [ ] **Step 2: Write the failing HTTP specs.**
  - Each route admits only `system_admin` and `factory_manager`, and `route-roles.spec.ts` pins it.
  - Each exception maps to its problem type and status.
  - An unknown property is a 400; `days.length !== cycleDays` is a 400; a malformed `HH:mm` is a 400.
- [ ] **Step 3: Write the failing integration spec.** A definition and its `Registered` entry (record type
  `ShiftProgram`) commit together. A correction writes `DayCorrected` with `subject { field: 'day', value:
  '1405/10/16' }` and lines before → after. The unique `day_starts_at` holds under two concurrent corrections, which
  `runExclusively('shift-calendar')` serialises.
- [ ] **Step 4: Run** `make backend/run-unit-tests`. Expected: FAIL.
- [ ] **Step 5: Implement.**
  - Every command runs in `UnitOfWork.runExclusively('shift-calendar')`, loads all programs and corrections, and
    builds the `ShiftCalendar`.
  - Repositories stay on `txHost.tx`. The program repository declares `delete()` for cancel.
  - The days query accepts at most 62 days, and returns the shift days whose start falls on those Tehran dates
    (`from` and `to` as Gregorian `YYYY-MM-DD`).
  - The audit handlers project through `audit-snapshot.ts`.
- [ ] **Step 6: Run** `make backend/run-unit-tests`, then `make backend/run-integration-tests`, `make backend/lint`,
  `make backend/lint-architecture` and `make backend/lint-swagger`. Expected: all pass.
- [ ] **Step 7: Run** `make fix-violations` from the root, so the OpenAPI spec and the frontend's copy are regenerated.
- [ ] **Step 8: Commit** `feat(shift-scheduling): shift program API and audit entries`.

### Task 4 (main session): sync the contract

- [ ] **Step 1: Run** `make sync-api-contract`, then `make lint-api-contract`. Expected: clean.
- [ ] **Step 2: Commit** `chore(api): shift-scheduling contract`.

### Task 5 (frontend-engineer): the «برنامه شیفت» page

**Files:**
- Create: `frontend/src/app/core/shift-scheduling/shift-scheduling-gateway.ts` (and spec), mapping to `AppShiftProgram`,
  `AppShiftDay`, `AppShiftSegment` and `AppCurrentShift`, with every field present
- Create: `frontend/src/app/features/shift-programs/` with the page, `shift-program-dialog`, `shift-day-correction-dialog`,
  `server-errors.ts` and their specs
- Modify:
  - `core/identity/navigation.ts`: `SHIFT_PLANNERS = [Role.system_admin, Role.factory_manager]`, and the page
    `shift-programs` «برنامه شیفت» in `SYSTEM_ADMINISTRATION` after `audit-log`;
  - `app.routes.ts`, `ui/navigation-icon/navigation-icon.ts`, `navigation.spec.ts`;
  - the audit label maps in `features/audit-log/` (`RECORD_TYPE_LABELS` `ShiftProgram` «برنامه شیفت», `ACTION_LABELS`,
    `ACTED_LABELS`, `ACTION_KINDS`): `Cancelled` is a `delete` kind, `DayCorrected` an `update` kind. Action labels
    per this record type: «ثبت برنامه شیفت», «ویرایش برنامه شیفت», «لغو برنامه شیفت», «اصلاح شیفت های روز». Field
    labels go in `field-labels.ts` for every field key the handlers write.

**Interfaces:**
- Consumes: Task 3's routes and shapes, through the generated client.
- Produces: the page whose accessible names Task 1's page object uses. These names are the contract:
  - heading «برنامه شیفت»;
  - the button «تعریف برنامه جدید»;
  - per program, «ویرایش» and «لغو», named with the program's name;
  - per day, «اصلاح شیفت‌های این روز», named with the date;
  - the dialog fields «نام برنامه», «شروع: از پایان شیفت», «تعداد روزهای دوره», per row «نام شیفت», «نام دلخواه»,
    «از» and «تا»;
  - the radio «فقط همین یک بار؛ بعد برنامه تکرارشونده قبلی ادامه پیدا کند» / «تکرار شود تا برنامه بعدی»;
  - the submit «ثبت».

- [ ] **Step 1: Write the failing specs.**
  - The page shows the current shift, the programs with status badges and the week's days.
  - A not-started program offers «ویرایش» and «لغو», and a running one offers neither.
  - The dialog maps each problem type to the spec's Persian message in its `role="alert"`.
  - «نام دلخواه» reveals a text field.
  - The start select lists segment ends from `shift-calendar/days`. With no program, it is an
    `app-jalali-datetime-field`.
  - The navigation offers the page to the two roles only.
- [ ] **Step 2: Run** `make frontend/run-unit-tests`. Expected: FAIL.
- [ ] **Step 3: Implement** the page as `ui/CLAUDE.md` describes a list page. Instants show in Tehran time
  (`formatTehranJalaliDateTime`), digits are Persian, and a 403 maps as every dialog's does.
- [ ] **Step 4: Run** `make frontend/run-unit-tests`, `make frontend/lint`, `make frontend/lint-styles` and `make
  frontend/format`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(shift-programs): the shift program page`.

### Task 6 (qa-engineer): green

**Files:**
- Modify: `acceptance-tests/specs/shift-scheduling/shift-programs.feature`: remove only the `@planned
  @task-shift-programs` line above `قابلیت:`. The spec's Scenarios table lists nothing replaced or removed.
- Modify: `acceptance-tests/screenplay/ui/shift-programs-page.ts`: drop the `ASSUMPTION` marks that the run confirms.

- [ ] **Step 1: Run** `make run-acceptance-tests ACCEPTANCE_PATHS="specs/shift-scheduling specs/audit-logging
  specs/home"`. Expected: every scenario of `shift-programs.feature` passes, and the audit-log and home scenarios
  still pass. `specs/home` covers the menu.
- [ ] **Step 2: Run** `make acceptance-tests/check-steps`. Expected: clean.
- [ ] **Step 3: Commit** `test(shift-programs): make the shift-program scenarios live`.

### Task 7 (main session): finish

- [ ] **Step 1:** Review the whole branch. Then run `make run-guardrails`, or a scoped CI run whose areas cover the
  floor `make acceptance-scope` prints, plus `audit-logging` and `home` with their reasons. Follow the Definition of
  done in the root `CLAUDE.md`.
- [ ] **Step 2:** Write the run record (`make run-record PLAN=docs/superpowers/plans/2026-12-29-shift-programs.md
  BRANCH="…"`) as the root `CLAUDE.md` describes. Check the `CLAUDE.md` files of what was touched.
