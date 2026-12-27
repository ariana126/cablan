# Records in use, and copies of a record

The code behind the product rule that a record another one directly references can be neither edited nor
deleted (root `CLAUDE.md`), and behind its approved exceptions
(`docs/record-dependency-exceptions.md` at the repo root, who may do what). Each port's file says how to
implement it; this file says which one you need and what goes wrong.

**Why ports.** The protected records live upstream of what references them (`boms` →
`manufacturing-instructions` → `products`), so an owner can't ask its consumers without reversing those
arrows. Each consumer registers a provider here instead.

## Which one a module needs

| Your module | Implements |
| --- | --- |
| references another record | `DependentsProbe` |
| copies its name, code, standard length or product | `CorrectionPropagator` |
| copies an MI's composition | `CompositionOrderPropagator` and `CompositionChangePropagator` |
| holds what waits for an MI's next standard BOM | `StandardBomPinPropagator`; only `boms`, and exactly one |

Registration and its traps are in "Ports here, bindings in a module" in `src/framework/CLAUDE.md`.
**A missing one fails nothing**: without the probe a record in use is edited or deleted, and without the
propagator a correction leaves that copy stale. Only `StandardBomPinPropagator` throws when there isn't
exactly one.

- **A probe** answers from its own module's tables only, one entry per referencing record, direct references
  only, and `[]` for types it doesn't hold. A record with no name a person would know has the name `null`:
  it is counted, not listed.
- **A propagator writes the copied columns directly on `txHost.tx`**, never through an aggregate, with no
  event and no audit entry: a correction is not an edit of the related record. Weights, reviews and dates stay
  as they are, `updated_at` included, so a row with an `@updatedAt` field is written in raw SQL: Prisma's
  client would move it.
- A copy found by the record's name rather than its id (a daily BOM holds its order's number) uses the
  `before` it is given.

## Guarding an edit or delete

Import `RecordDependenciesModule`, and ask right after loading the record, so that an unknown id is still a
404, and before checking the new values:

| The handler | Calls |
| --- | --- |
| deletes, or edits with no exception | `assertNoDependents()` |
| edits a record some of whose fields the System Admin may correct | `editRecordInUse()` |
| edits a record the System Admin may correct without confirming (a standard BOM) | `correctWithoutConfirmation()` |

- **A delete with an approved exception decides that first**: `DeleteOrderHandler` checks for the System Admin's
  role, and calls `assertNoDependents()` only for everyone else.
- **`correctWithoutConfirmation()` lets every edit by the System Admin through**, whatever it changes. For a
  change that is never a correction, call `assertNoDependents()` first, as `EditStandardBomHandler` does when
  the MI or the set of lines changes.
- **Call the last two inside the handler's `UnitOfWork`.** Propagators run after `write`, and one may refuse
  by throwing: only the transaction's rollback then undoes the write.
- **Put the uniqueness checks inside `write`**, so that a refusal carries nothing into the copies.
- The aggregate answers `changesOnlyCorrectableFields`. With a `reorderedComposition` or a
  `compositionChange`, it answers for the rest of the edit, that one set aside.
- **Who passes the lock**: a correction only with `applyToRelatedRecords`, which only the System Admin is
  granted; anyone else who sends it gets the ordinary 409. A pure reordering passes for whoever may edit. Even
  an edit that changes nothing is refused.
- An edit controller turns the flag into the command's `ApplyToRelatedRecords` with
  `ApplyToRelatedRecordsResolver`, which looks the caller's current role up.
- **The check takes no lock of its own.** A reference made between the check and the write gets through, and a
  copy made after the propagator has read is missed. Where that matters, the owner locks the record's row
  `FOR UPDATE` before asking, and whoever references or copies it reads the row `FOR SHARE`: `products` does
  this for products, `manufacturing-instructions` for MIs and their standard BOMs.

## The refusal is a contract

409 `record-has-dependents`, with `recordType` and `dependents: [{ kind, count, names }]`, is what clients
read.

- A new `ReferencedRecordType` must be added **by hand** to the `recordType` enum of
  `RecordHasDependentsSchema` (`src/framework/infrastructure/http/swagger/error-schemas.ts`), or the spec
  leaves it out. `kind` follows `DEPENDENT_KINDS` by itself.
- The order of `DEPENDENT_KINDS` is the order a refusal lists them. Clients have a text per kind, so a new one
  is a change for them too.
- Types take the audit log's names, except `order` and `qc-activity`, whose lower case is pinned.

## Composition changes

- **`planCompositionChange()` decides what each copy does; both propagators apply its plan**, so standard and
  daily BOMs stay laid out alike. Change the plan, not one propagator.
- **A removed line is the holder's to decide**: a copy that mirrors the MI (a standard BOM) deletes it, one
  that is history (a daily BOM) keeps it with its weight, after the lines the MI still has.
- So a daily BOM may still hold a line its MI lost. A replacement onto that line isn't applied to it, or it
  would hold one line twice.
- The added lines' standard weights ride through this port unchecked. `manufacturing-instructions`, which owns
  the standard BOMs, checks them before the write; every other propagator ignores them.

## Late pinning

A daily BOM registered while its MI had no standard BOM is pinned to the next one registered, in that
registration's transaction, through `StandardBomPinPropagator`. A pinned one is never pinned again.
`RecordDependenciesModule` hands out a delegate to the one implementation. **The delegate must not extend the
port**, or discovery would count it as a second implementation.

## In specs

`application/support/` has a stub for each port: `new RecordDependencies([probe], [propagator],
[orderPropagator], [changePropagator])`. A module spec that builds `RecordDependenciesModule` without
`identity` must provide a `UserRoleProvider`.
