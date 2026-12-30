# Audit Logging (`src/modules/audit-logging/`)

The system-wide audit trail («گزارش رویدادهای سیستم») of every change in the other modules. It is a **read-side
projector**: it has no `domain/` layer, no aggregate and no command, only handlers for the events the other
modules already emit. That is also why its repository port sits in `application/service/`.

## Adding an event

Each class in `application/event-handlers/<source module>/` handles one event: it maps the event's fields and
calls `AuditLogProjector.project()`. Nothing else belongs there. A handler may import only
`<module>/domain/events/*.ts` (dependency-cruiser pins it), so what it needs has to travel in the event, as plain
data.

- **An event without a handler leaves no entry, and nothing fails.** Nor does a handler missing from the
  `EventHandlers` list: its own spec calls it directly. Add it to the list and to
  `event-handlers/index.spec.ts`.
- **A new `AuditRecordType` or `AuditAction` needs no migration** (plain `String` columns), **but it needs a
  Persian label on the frontend.** Labels are keyed by these exact strings. Without one the log shows the raw
  value, and no backend check notices.
- **Never remove a value from the two enums.** `ApprovalRevoked`, `Moved` and `ReceiptBroughtBack` are no longer
  written, but older entries carry them, and the list must still read and filter them.
- **Not audited, on purpose:** `UserPasswordChanged`, and the four events of materials touched by an import
  (`MaterialRegisteredByImport`, `MaterialRevisedByImport`, `MaterialWithdrawnByImport`,
  `MaterialRestoredBeforeImport`). An import is one entry, never one per material.
- **Never put a password or its hash in an entry.**

## One change, one entry

- An aggregate's `edit()` computes the diff itself and records one `*Edited` event with only the fields that
  really changed. An edit that changes nothing records no event, so no entry.
- **A correction of a record in use is its own ordinary entry**, the only one. The copies the propagators
  rewrite record none, and earlier entries keep the names they were written with.
- **An edit of a reviewed daily BOM is two entries**: `Edited`, then `ReturnedToPending`.
- An assignment of a QC activity is audited as an edit of its **equipment**.
- What a cascade writes differs, so check the handler of the aggregate that deletes: an order in use deleted by the
  System Admin writes an entry per daily BOM, then the order's; a PM plan row deleted with its executions writes
  none for them; retired equipment deleted writes one per QC record but none per PM execution.

## What an entry's changes contain

Every line is `{ field, previousValue, newValue }`, all strings. `Registered` reads `''` → value for each field,
`Deleted` value → `''`, `Edited` is the diff. Only the switch of temporary products writes no lines: its action
says it all.

- **Use the same field key in all three**, so a field reads alike whichever action it is under.
- **Build the lines through `application/service/audit-snapshot.ts`**, so every record type reads alike. A
  field with no value is left out. Its comments give the format of a composition and of a weight-only edit.
- Don't project internal ids: the name or code beside one is what a reader can use.
- **An entry is never empty by accident.** A composition replaced by one that reads the same (merely reordered,
  say) lists every position before → after.
- **Line order is stored** (`audit_log_entry_change.position`). Change rows have random ids and no timestamp.

**Old entries are never backfilled**, so the reader must cope with them: entries with `changes: []`, lines all at
`position` 0, `brand` and `approvedBy` lines, products' `component` lines, and PM plan rows deactivated before
`Deactivated` existed, logged as `Deleted`.
`POST /testing/audit-log/legacy-entries` stages one on the test stack.

## An entry's subject

A `subject` (`{ field, value }`) is the reference a reader knows the record by, shown beside the lines: a tracking
number that didn't change is not a change. **Give one wherever the lines alone don't say which record it was.**
Today that is a daily BOM's review, a PM plan row's interval, an activity's specialty when its name didn't
change, an equipment's QC assignment, a corrected shift day, a shift program's edit when its name didn't change,
and every finance entry.

## Who did it, and when

- Events carry no actor. The projector reads `ActorContext`, and stores the actor's **name as it is now**: a later
  rename or deletion never rewrites history.
- **With no actor the entry is skipped and the change commits.** That is meant for the admin seeder only; how it
  goes wrong is in `src/framework/CLAUDE.md`, HTTP.
- **Sort by `occurredAt`, then `sequence`.** One command can write two entries at one instant, and the later one
  must list as the newer.

## No change without its entry

An entry is written in the transaction of the change it describes (ADR 0007), so a failure in the projection
fails the command and rolls the change back. **The projector has no `try`/`catch`; don't add one.** We prefer "the
change didn't happen" to "it happened without a record".

- What writes an entry, the lookup of the actor's name included, runs on `txHost.tx`.
- If the actor's row is gone entirely, that failure is a 404 `entity-not-found`, not a 500. A soft-deleted user
  still resolves.

## Who sees what

Only the System Admin and the Factory Manager read the log. **Finance's record types are for the System Admin
alone** (`application/service/audit-visibility.ts`): add a new finance record type to that list. It hides them in
the list, its total, the filter options and an entry's details (a 404). A query built with no role hides them
too.

## The list

- An entry's shift is never stored: it is read from the calendar on every request, through framework's
  `ShiftCalendarReader`, so a correction re-labels old entries. A shift filter becomes `occurredAt` windows.
- It never joins change rows: one entry's lines are a request of their own.
- Filters follow the reporting rule: absent is unfiltered, `[]` matches nothing. `to` includes the whole calendar
  day it names, in UTC (`endOfCalendarDayExclusive`).
