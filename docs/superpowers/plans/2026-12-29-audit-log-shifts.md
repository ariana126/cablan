# Audit-log shifts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show each audit entry's factory shift in «رویدادهای سیستم», and add a shift filter that combines with the
existing ones.

**Architecture:** `audit-logging` reads the shift calendar of `shift-scheduling` through a new framework port,
`ShiftCalendarReader`, which `shift-scheduling` binds. Each listed entry's shift is resolved from its `occurredAt`, and
a shift filter becomes `occurredAt` windows. Nothing is stored.

**Tech Stack:** NestJS + Prisma (DDD + CQRS); Angular + Material; Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-29-audit-log-shifts-design.md`. Read it whole first.

**Must be finished first: #198** (`shift-programs`, plan `docs/superpowers/plans/2026-12-29-shift-programs.md`). This
plan uses its `ShiftCalendar` (`segmentAt`, `daysBetween`, `segmentsOf`), its repositories, its
`GET /api/shift-calendar/days`, its frontend shift-scheduling gateway, and its acceptance helpers in
`screenplay/shift-scheduling/`. Do not start until #198 is on `main`.

## Global Constraints

- Each task belongs to one project, and is implemented by that project's agent (`qa-engineer`, `backend-engineer`,
  `frontend-engineer`), who reads its project's `CLAUDE.md` files first. Order: QA red → backend → `make
  sync-api-contract` (main session) → frontend → QA green.
- The text of `acceptance-tests/specs/audit-logging/audit-log-shifts.feature` is agreed: no agent changes it.
- Shift label: `«<name> <date>»`, for example «شب 1405/10/16» (Persian digits on the page). It is «بدون شیفت» when there
  is no shift. Preset names are the Persian words صبح, عصر, شب and تعطیل.
- New response field: `AuditLogEntryItem.shift: { date: string; name: string } | null`. `date` is the Jalali shift-day
  date `YYYY/MM/DD` in Latin digits.
- New request field: `filters.shift?: { date: string; name: string }`. `date` matches `^\d{4}/\d{2}/\d{2}$` and `name`
  is a non-empty string.
- `audit-logging` imports no module; it uses the port only. Never `new Date()`.
- No stored audit row is changed, and nothing is backfilled.

## Review Focus

1. **A shift filter combined with another filter** (a user, a date range) must AND them, never replace one with the
   other. Pinned in Task 2.
2. **A shift name that occurs twice in one day** (two «تعطیل» gaps) must filter all of that day's closed time. Pinned in
   Tasks 2 and 3.
3. **A shift filter naming a day or a name that doesn't exist** must give an empty list, not a 500 or the unfiltered
   list. Pinned in Task 2.
4. **Finance entries** stay hidden from the Factory Manager when a shift filter is applied, and in the total. Pinned in
   Task 2.
5. **A page whose entries straddle the first program's start** must show «بدون شیفت» for the earlier ones and a shift
   for the later ones. Pinned in Task 3.

---

### Task 1 (qa-engineer): steps, red

**Files:**
- Modify: `acceptance-tests/step-definitions/audit-logging/viewing-audit-log.steps.ts`. «اینکه رویدادهای زیر در سیستم
  ثبت شده باشند:» must branch on the table's header. With `ردیف | کاربر | روز | ساعت`, it stages each row and binds its
  row number. Otherwise it keeps `registerAuditLogFixtures` as it is.
- Create: `acceptance-tests/screenplay/audit-logging/audit-log-shifts.ts`. It holds `StageAuditEntryAt(personaName,
  jalaliDate, time)`, which stages through `POST testing/audit-log/legacy-entries`: `occurredAt` is the Tehran time as
  ISO, `actorUsername` is the persona's real username (log the persona in first), and the entry is `recordType: 'User'`,
  `action: 'Registered'`, a fresh `recordId` and `changes: []`. It also holds the question `TheShiftOfTheEntryBy(personaName)`,
  which reads the list over the API, finds the entry by actor and by the instant staged for that persona, and renders
  `${name} ${date}` or «بدون شیفت».
- Create: `acceptance-tests/step-definitions/audit-logging/audit-log-shifts.steps.ts`, with real definitions for every
  text the planned file has, generalised:
  - `'اینکه رویدادی توسط {actorName} در {string} ساعت {string} ثبت شده باشد'`;
  - `'شیفت رویداد {actorName} {string} باشد'`;
  - `'{actor} لیست رویدادهای سیستم را با فیلتر شیفت {string} مشاهده می کند'`;
  - `'{actorName} شیفت های روز {string} را به صورت زیر اصلاح کرده باشد'`, which corrects over the API as that persona
    with shift-programs' `CorrectShiftDay` helper.

  Check that none of them collides with a step that #198 already defined.
- Extend: the audit-log API task `ViewAuditLog.viaApiUsing(filters)` so that it accepts `shift`. The filter text «شب
  1405/10/16» parses with the last word as the date and the rest as the name.
- Remove (write empty): `acceptance-tests/step-definitions/audit-logging/audit-log-shifts.planned.steps.ts`.
- Modify: `acceptance-tests/screenplay/audit-logging/CLAUDE.md`. Add one line: shift scenarios stage their entries
  through legacy-entries at a Tehran instant, since only the instant matters.

**Interfaces:**
- Consumes: the spec's HTTP section. From #198: the Background step and `screenplay/shift-scheduling/`'s
  `CorrectShiftDay`.
- Produces: nothing other tasks use.

- [ ] **Step 1: Write** the files above.
- [ ] **Step 2: Run** `make acceptance-tests/check-steps`. Expected: no undefined or ambiguous step.
- [ ] **Step 3: Run** `make acceptance-tests/lint` and `make acceptance-tests/typecheck`. Expected: clean.
- [ ] **Step 4: Commit** `test(audit-log-shifts): automate the shift scenarios (still @planned)`.

### Task 2 (backend-engineer): the port, its binding, and the audit-log list

**Files:**
- Create: `backend/src/framework/application/shift-calendar-reader.ts`, exported from `@framework/application`:
  - `interface ShiftRef { date: string; name: string }`;
  - `interface TimeWindow { start: Date; end: Date }`;
  - `abstract class ShiftCalendarReader`, with `shiftsAt(instants: readonly Date[]): Promise<(ShiftRef | null)[]>` and
    `windowsOf(shift: ShiftRef): Promise<TimeWindow[]>`.
- Create: `backend/src/modules/shift-scheduling/infrastructure/shift-calendar-reader.binding.ts`, the class
  `ShiftSchedulingShiftCalendarReader extends ShiftCalendarReader`. It builds `ShiftCalendar` once per call, from all
  programs and corrections. Preset names come out as the Persian words.
- Modify: `shift-scheduling.module.ts`. Make it `@Global()`, provide the binding, and export
  `{ provide: ShiftCalendarReader, useExisting: ShiftSchedulingShiftCalendarReader }`.
- Modify under `backend/src/modules/audit-logging/`:
  - `infrastructure/http/controllers/audit-log/dto/list-audit-log.dto.ts`: a nested `AuditLogShiftFilterDto { date:
    string /* @Matches(/^\d{4}\/\d{2}\/\d{2}$/) */; name: string /* @IsString @IsNotEmpty */ }`;
  - `application/queries/list-audit-log/{list-audit-log.query.ts,list-audit-log.handler.ts,audit-log.read-model.ts}`:
    a new field `shift: { date: string; name: string } | null` on `AuditLogEntryItem`;
  - `application/service/audit-log.repository.ts`, `infrastructure/persistence/audit-log.repository.ts` and
    `application/support/in-memory-audit-log-repository.ts`: the new search filter
    `occurredAtWindows?: TimeWindow[]`, which ORs the windows, ANDs them with every other filter, and matches nothing
    when it is `[]`;
  - the controller's response schema;
  - `backend/src/modules/audit-logging/CLAUDE.md` and `backend/src/modules/shift-scheduling/CLAUDE.md`: one line each
    on the port.
- Test: `list-audit-log.handler.spec.ts` (with an in-memory `ShiftCalendarReader` fake in `application/support/`), the
  DTO spec, and `shift-calendar-reader.binding.spec.ts`.

**Interfaces:**
- Consumes: #198's `ShiftCalendar` and the shift-scheduling repositories.
- Produces: `POST /api/audit-log`, whose items carry `shift` and whose filters accept `shift`.

- [ ] **Step 1: Write the failing binding spec**, with the weekly program of the spec's worked example and the
  power-cut correction of 1405/10/16. Assert:
  - `shiftsAt([1405/10/13 02:00, 1405/10/12 18:00, 1405/10/12 17:59, 1405/10/18 10:00, 1405/10/11 20:00])` returns
    `[{date:'1405/10/12',name:'شب'}, {date:'1405/10/12',name:'شب'}, {date:'1405/10/12',name:'صبح'},
    {date:'1405/10/18',name:'تعطیل'}, null]`;
  - after the correction, 1405/10/16 13:00 is `{date:'1405/10/16',name:'تعطیل'}`;
  - `windowsOf({date:'1405/10/16',name:'شب'})` is `[1405/10/16 18:00, 1405/10/17 06:00)` in Tehran time;
  - a day with two closed gaps gives two windows for «تعطیل»;
  - an unknown name gives `[]`.
- [ ] **Step 2: Write the failing handler and DTO specs.**
  - Items carry the reader's answer in order, and the reader is called **once** per page.
  - A shift filter with a user filter returns only the entries that match both.
  - A shift filter whose windows are `[]` returns an empty page with total 0.
  - With a shift filter, the factory manager still never sees a finance record type, in the items or the total.
  - The DTO refuses `date: '1405-10-16'`, an empty `name` and an unknown property inside `shift`.
- [ ] **Step 3: Run** `make backend/run-unit-tests`. Expected: FAIL.
- [ ] **Step 4: Implement** the port, the binding, the filter and the field.
- [ ] **Step 5: Run** `make backend/run-unit-tests`, then `make backend/run-integration-tests`, `make backend/lint`,
  `make backend/lint-architecture` and `make backend/lint-swagger`. Expected: all pass. `lint-architecture` passes
  because `audit-logging` imports only `@framework/application`.
- [ ] **Step 6: Run** `make fix-violations` from the root.
- [ ] **Step 7: Commit** `feat(audit-logging): each entry's shift and a shift filter`.

### Task 3 (main session): sync the contract

- [ ] **Step 1: Run** `make sync-api-contract`, then `make lint-api-contract`. Expected: clean.
- [ ] **Step 2: Commit** `chore(api): audit-log shift`.

### Task 4 (frontend-engineer): the column and the filter

**Files:**
- Modify: `frontend/src/app/core/audit-log/audit-log-gateway.ts` (and spec): `AppAuditLogEntry.shift: AppShiftRef |
  null`, `AppAuditLogFilters.shift?: AppShiftRef`, and `AppShiftRef { date: string; name: string }`.
- Modify: `frontend/src/app/features/audit-log/audit-log-page.ts` (and spec), plus its scss if needed:
  - the column `shift`, «شیفت», after `occurredAt`, rendering `toPersianDigits(`${name} ${date}`)` or «بدون شیفت»;
  - the filter button «شیفت» in `sheetFilters`;
  - the chip «شیفت: <label>», which `onRemoveFilter` and `onClearFilters` lift;
  - `hasActiveFilters` counts it.
- Create: `frontend/src/app/features/audit-log/shift-filter-dialog.ts` (and spec). It has a day field
  (`app-jalali-datetime-field`, `[withTime]="false"`, label «روز شیفت»), a select «شیفت» of that day's segment names
  from the shift-scheduling gateway's days (de-duplicated: one «تعطیل» even when the day has two gaps), and «اعمال» /
  «انصراف». It closes with `AppShiftRef`.

**Interfaces:**
- Consumes: Task 2's response and request fields, through the generated client. The shift-scheduling gateway's days
  method from #198.
- Produces: what the page shows. Task 1 reads the API only.

- [ ] **Step 1: Write the failing specs.**
  - A row with `shift: {date:'1405/10/16',name:'شب'}` shows «شب ۱۴۰۵/۱۰/۱۶»; a row with `null` shows «بدون شیفت».
  - Applying the dialog sends `filters.shift` together with the other active filters.
  - The chip removes it.
  - The dialog lists «تعطیل» once for a day with two gaps.
  - A page whose rows straddle the first program shows both forms.
- [ ] **Step 2: Run** `make frontend/run-unit-tests`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `make frontend/run-unit-tests`, `make frontend/lint`, `make frontend/lint-styles` and `make
  frontend/format`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(audit-log): show and filter by shift`.

### Task 5 (qa-engineer): green

**Files:**
- Modify: `acceptance-tests/specs/audit-logging/audit-log-shifts.feature`: remove only the `@planned
  @task-audit-log-shifts` line above `قابلیت:`. The spec's Scenarios table lists nothing replaced or removed.

- [ ] **Step 1: Run** `make run-acceptance-tests ACCEPTANCE_PATHS="specs/audit-logging specs/shift-scheduling"`.
  Expected: every scenario of `audit-log-shifts.feature` passes, and viewing-audit-log and shift-programs still pass.
- [ ] **Step 2: Run** `make acceptance-tests/check-steps`. Expected: clean.
- [ ] **Step 3: Commit** `test(audit-log-shifts): make the shift scenarios live`.

### Task 6 (main session): finish

- [ ] **Step 1:** Review the whole branch. Then run `make run-guardrails`, or a scoped CI run whose areas cover `make
  acceptance-scope`'s floor plus `shift-scheduling`, because the binding lives there. Follow the root `CLAUDE.md`'s
  Definition of done.
- [ ] **Step 2:** Write the run record (`make run-record PLAN=docs/superpowers/plans/2026-12-29-audit-log-shifts.md
  BRANCH="…"`) as the root `CLAUDE.md` describes. Check the `CLAUDE.md` files of what was touched.
