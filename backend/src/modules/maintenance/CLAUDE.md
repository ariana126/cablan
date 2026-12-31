# Maintenance (`src/modules/maintenance/`)

Two areas around one aggregate, `Equipment`:

- **Preventive maintenance (PM)**: equipment, the catalog of activities, a calendar plan per piece of equipment, the
  daily list, recording work, history, the technical dashboard, and an import of plans from Excel.
- **Production QC**: QC activities assigned to equipment, recorded by inspectors, and a dashboard. It is here because
  every one of its rules depends on `Equipment` (retired, assigned, deleted, its current name).

Designs in `docs/superpowers/specs/`, each with its HTTP contract in the plan of the same name:
`2026-10-29-maintenance-management`, `2026-11-01-technical-management-dashboard`,
`2026-11-03-activity-specialty-and-operating-hours`, `2026-11-04-system-admin-dependency-exceptions`,
`2026-11-16-production-qc`, `2026-11-19-pm-plan-import`, `2026-11-23-multi-activity-qc-recording`,
`2026-12-06-inspection-monitoring-dashboard`, `2026-12-19-pm-scan-only-recording`.

**Roles**: `maintenance-roles.ts` for PM, `qc-roles.ts` for QC. Only the System Admin and the
Factory Manager reach both. `src/route-roles.spec.ts` pins that: add a new QC controller to its `QC_CONTROLLERS`, or
the PM rule refuses its roles.

## Aggregates

- **`Equipment` owns its plan rows, its service breaks and its QC assignments.** It is retired while its last break is
  open. While retired it refuses every ordinary write (`equipment-retired`).
- **"Inactive" and "deactivated" are the same thing** for a plan row; the column is still `removed_at`. There is no
  reactivation: the activity is added again as a new row. So one activity may have many inactive rows, and at most one
  active.
- **`MaintenanceExecution` is the history, and judges itself**: on time or late comes from its own due date and the
  Tehran date it was done, never from today's schedule. It copies the names of equipment, activity and performer.
- **`QcExecution` copies only the performer's name.** Reads join the current names of equipment and activity, so a
  correction has nothing to carry.
- A plan row's `activityName` is a copy for audit lines. **Reads show the activity's current name and specialty.**
- **No foreign key joins PM aggregates** (ADR 0004). QC has them on purpose, `ON DELETE RESTRICT`: they back up the
  check for dependents. The repositories turn a refusal (P2003) into a 409: `record-has-dependents` for a QC activity,
  `equipment-changed-concurrently` for equipment.

## Dates, schedules and statuses

- **"Today" and "the day it was done" are Tehran dates**, only through `CalendarDate.inTehranOf`. A comparison in UTC
  puts late-evening work on the wrong day.
- **An equipment's PM history takes shifts through framework's `ShiftCalendarReader`**; it is a POST only because a
  month of shifts doesn't fit a URL.
  A due date has no time, so a missed occurrence matches by a chosen shift's date, not by its window.
- **Nothing missed is ever stored.** `PmOccurrences` works out every status from the schedule, the executions and
  today, and every read and the recording rule go through it.
- **Recording is always "done, now, by the signed-in user"**, for the next due date without an execution. So a missed
  occurrence can never be recorded, and early work covers the next one.
- **Changing an interval adds a segment to the schedule**; it never rewrites the earlier ones, or past statuses would
  move. `intervalChangeStart()` picks where it starts, so that no execution is left on a date that no longer exists.
- **A restart segment** (`restartedOn`) is a new first due date given at reactivation. **Trap: one overtaken before its
  first due date must stay**, because it is what stopped the calendar before it. Measure from the day a segment *takes
  over*, not from its first due date.
- **A service gap starts the day after retirement**; the day itself is still in service. A due date in a gap doesn't
  exist, unless work was recorded for it earlier. One before a gap is judged as ever, against the next due date even
  if the gap swallowed that.
- **Two readings of a row, not interchangeable**: `Equipment.occurrencesOf` is its history (stop date and every gap), for
  ranges and dashboards. `occurrencesInForceOf` is for writes and for what comes next.
- **Trap: the calendar finds late work from the executions, not from the schedule.** After an interval change any number
  of due dates may lie between a due date and the day it was done, so no window over the schedule finds it.
- **Bounds keep reads alive.** An interval is at most `MAX_INTERVAL_DAYS`, a first due date is in 2000–2100, and a range
  spans at most `MAX_PM_SCHEDULE_RANGE_DAYS`. Without them one row made every list a 500, or a range made millions of
  rows. Due dates are worked out by arithmetic, not walked.
- **A range read loads only the executions it shows** (`dueIn`, `dueOrPerformedIn`, `dueWithinOwnRanges`), not the
  whole history.
- `from` and `to` of the schedule reads are `@IsOptional` though documented as required: a missing one is the finder's
  `invalid-pm-schedule-range`, not a validation error.
- `daysLate` is `null` when not late, but `daysOverdue` is `0` when not overdue.
- Every list by name sorts with `byPersianName`.

## Specialties and operating hours

- An activity registered before specialties has `null`. The System Admin completes them all at once, naming exactly
  those. **Besides the System Admin's confirmed correction of its name, that is the only change that passes the lock
  of an activity in use**, so it only ever fills in a missing one.
- Validate operating hours with `IsOperatingHours`, not `@IsNumber({ maxDecimalPlaces })`, which throws on `1e-7`.
- Intervals are in days. `operating_hours` is modelled for later, and refused with a 400.

## Locks and races

| Lock | Held by | Against |
| --- | --- | --- |
| `PM_PLAN_IMPORT_LOCK` | the import | a second import |
| `ACTIVITY_SPECIALTY_LOCK` | editing an activity, completing specialties | one overwriting the other's specialty |
| `PM_SNAPSHOT_NAMES_LOCK` | recording PM work, renaming equipment, editing an activity, the import | a copy keeping a name just corrected |

- **Take `PM_SNAPSHOT_NAMES_LOCK` last**, after either of the others. A new write that copies one of these names takes it.
- The import also locks its equipment's rows (`loadLocked`) and **checks the file again after that**, so what another
  request changed meanwhile is never saved over.
- **Accepted: recording doesn't lock the equipment**, for PM or QC. An execution may commit just after a retirement,
  deactivation or unassignment it raced. It is kept, as true work.
- **Saving `Equipment` deletes only the rows it loaded and no longer holds**, never one another request added. Loaded
  equipment is only ever updated, so a save can't bring back a deleted one.

**Unique indexes back up each check**, and the repositories turn a P2002 into the same 409
(`isUniqueViolationOn`).

- **One active plan row per activity is a partial index, `pm_plan_item_active_activity_key`**, added by hand to the
  migration. The Prisma schema can't show it, and a regenerated migration would lose it.
- **Trap: two adds of the same activity hit the `(equipment_id, position)` index first**, which exists only to number
  the rows. So never map that clash blindly: `conflictOnPosition()` reads the plan again to tell
  `activity-already-in-pm-plan` from `equipment-changed-concurrently`.

## Several records in one submission

PM (`RecordMaintenanceExecutionsHandler`) and QC (`RecordQcExecutionsHandler`) work alike. Each handler's comment gives
its order of checks.

- **Each item is its own transaction, on purpose.** A refusal must not undo the others, and the answer to a duplicate
  needs a fresh transaction, since a unique violation aborts the one it happens in. Don't wrap the loop in a
  `UnitOfWork`.
- **`submissionId` makes a resend safe**: what was recorded is answered again, and only the rest is tried. The same id
  for another equipment, performer or tracking number (QC) is a 409.
- They differ on retired equipment: QC refuses the whole sending, PM refuses item by item.
- The single-record routes stay, though the screens record PM work only after a scan.

## Production QC

- **The QC reads take shifts and presets through framework's `ShiftCalendarReader`**; they are POSTs only because a
  month of shifts doesn't fit a URL.
- **An interval is measured over every record of the pair**, whatever the filters, unassignments included
  (`QcExecutionReader.matching`). **The dashboard is the opposite**: it filters first, then measures between what is left.
  So it reads `visitRecords`, with no window over the whole history. And it never measures across time its
  `QcSelection` leaves out: each gap lies inside one stretch.
- **Its `issues` are filtered record by record, never by visit**, so an activity filter drops an issue of the same visit's
  other activity.
- **A visit is read, never stored**: the records of one submission, or one record without a submission. Only those inside the
  selection count, placed at the earliest of them.
- **Order by `performed_at`, then `sequence`**, since the test clock stands still.
- An activity unassigned but once recorded is still in use.
- QC routes answer an unknown equipment with `equipment-not-found`, the PM routes with `entity-not-found`.
- **Notes stay allowed with the result `ok`, on purpose**: a record as they were made before results (`ok`, with
  notes) must stay creatable through the API. Only an `issue` requires them.

## Importing PM plans

`PmPlanImportCheck` is the whole rule, and pure. The preview stores nothing; confirming sends the same file again and
adds every new row or none. It only adds: a row that differs from an active one is reported as a conflict, never
applied. Rows go through `Equipment.addPlanItem`, so each has its ordinary event and audit entry.

## Records in use

The mechanism is in `src/framework/application/dependents/CLAUDE.md`, and who may do what in
`docs/record-dependency-exceptions.md` (repo root). What is particular here:

- **Any plan row, inactive ones too, locks its equipment and its activity.** An activity's specialty is locked with its
  name. Plan changes and retirement aren't guarded, nor is unassigning a QC activity.
- **A QC assignment or a QC record locks its equipment and its QC activity** too (`qc-dependents.probe.ts`).
- For retired equipment with a plan, `record-has-dependents` comes before `equipment-retired`. The System Admin's
  correction of its name goes through `Equipment.correctName()`, which leaves it retired.
- **Two deletes cascade: an inactive plan row takes its executions, and retired equipment takes everything.** For
  equipment, the handler deletes the executions **by `equipment_id`**, not by the rows it loaded, or one recorded
  meanwhile would be orphaned; then its QC records, one event each; then the equipment. PM executions deleted with a
  row or with equipment record nothing of their own.
- **Deleting an execution changes nothing else**: its occurrence has none again, so it is overdue or missed once more.
- A plan row must be inactive before it is deleted (`pm-plan-item-active`).

## Test-only route

`POST /testing/maintenance/legacy-activities` stores an activity with no specialty, as before they existed, with no
event. `MaintenanceModule` exports `MaintenanceActivityRepository` for it alone.
