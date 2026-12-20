# Framework (`src/framework/`)

Reusable base classes and ports for DDD + CQRS. Import via path aliases:

- `@framework/domain` — `Entity`, `AggregateRoot`, `ValueObject`, `Identity`, `Email`, `DomainEvent`,
  `EntityRepository`, `DomainException`/`EntityNotFound`, `Role` (with `PRODUCTION_ROLES`,
  `PRODUCTION_OVERSIGHT_ROLES`, `FINANCE_ROLES`), `toAsciiDigits`,
  `jalaliDateAndTime`/`formatJalaliDateTime`, and the ports
  `Clock`, `ActorContext`, `UserRoleProvider`, `DisplayNameProvider`, `PostTruncateHook`
- `@framework/application` — `ApplicationException`, `DomainEventDispatcher`, `@DomainEventHandler`
  (+ `DomainEventHandlerOf`), `EmailSender`/`EmailMessage`, `UnitOfWork`, and the dependents port
  `DependentsProbe` with `RecordDependencies`/`RecordHasDependents` and their types, plus issue
  #110's `CorrectionPropagator`, `ApplyToRelatedRecords` and `RecordCorrection`/`CorrectableFields`/
  `EditOfRecordInUse`, issue #122's `CompositionOrderPropagator` with `orderedByComponentIds`/
  `repositionedComponentLines`/`StoredComponentLine`, and issue #136's
  `CompositionChangePropagator` with `CompositionChange` (and its line types) and
  `planCompositionChange`/`StoredSnapshotComponent`
- `@framework/infrastructure` — the global modules (and `RecordDependenciesModule` with
  `ApplyToRelatedRecordsResolver`), the Prisma repository base, the HTTP pipeline
  (filter, mappers, guards, `@Roles`, `@CurrentUser`, `ActorContextMiddleware`), clock and email
  implementations, `TestingModule`, Swagger helpers, and the spreadsheet helpers

One rule the architecture lint enforces here and nowhere else: **a file under
`domain/`, `application/` or `infrastructure/` must not import its own package's `index.ts`.**
Import the sibling module by path. Going through your own barrel creates a load-order cycle that
survives the type-checker and crashes at runtime — `FrameworkExceptionMapper` is the case that
taught us, and `no-own-package-barrel` in `.dependency-cruiser.cjs` is what now catches it.

## Ports here, bindings in a module

Several ports are abstract classes in `@framework/domain` whose only binding is supplied by a
feature module, because only that module knows how: `UserRoleProvider` and `DisplayNameProvider`
are both bound by `identity` (`src/modules/identity/CLAUDE.md`). `PostTruncateHook` is different:
any number of modules implement it, and `TestingModule` discovers them (below). Framework
consumers (`RolesGuard`, `TestingService`) and other modules (`boms`' controller, `audit-logging`'s
projector) inject the port and never import `identity`. Two consequences:

- **The binding module must be `@Global()` and export the port**, or the consumer's constructor
  fails to resolve at boot. `IdentityModule` is global for exactly this reason.
- **Bind with `useExisting` when the concrete class is also used directly** — the same trick as
  `ClockModule` and `EmailModule` — so both tokens resolve to one singleton.

`Clock`, `ActorContext` and `EmailSender` follow the same shape but are bound in framework itself.

---

## Domain Layer

### `ValueObject`

Base for all value objects. Equality is structural (deep JSON comparison of all properties).

The convention every value object follows: **a private constructor and a static factory
that validates**, so an instance cannot exist in an invalid state. `Email.fromString` normalises
then validates; `Identity.fromString` validates non-empty.

Note what they throw on invalid input: a plain `Error`, not a `DomainException`. No
`ExceptionMapper` matches a plain `Error`, so it falls through to `ProblemDetail.forUnknownError()`
and the client sees a **500, not a 400**. Value objects built from already-validated DTO input are
fine; one built straight from untrusted request data needs DTO validation in front of it or a
mapped exception instead.

### `Entity`

Base for domain entities. Equality is identity-based (compares `id` only).
Constructor requires an `Identity`.

### `AggregateRoot` extends `Entity`

- `recordThat(event: DomainEvent)` — appends to the internal event queue.
- `releaseEvents(): DomainEvent[]` — returns all queued events and clears the queue.

Call `recordThat` inside business methods (factory or mutation); the repository base calls `releaseEvents` on save and delete and dispatches them in the write's transaction.

### `DomainEvent`

Marker interface — implement it on any event class. No required fields.

### `Identity`

Core identifier value object wrapping a UUID string.

- `Identity.new()` — generates a new UUID.
- `Identity.fromString(id)` — creates from an existing string (validates non-empty only, so a
  non-UUID string such as an MI code is accepted — `EntityNotFound.withId` relies on that).
- `.asString()` / `.toString()` — returns the raw value.

### `Email`

- `Email.fromString(email)` — trims whitespace, lowercases, validates format; throws on invalid.
- `.asString()` / `.toString()` — returns the normalised email.

### `toAsciiDigits` (`domain/ascii-digits.ts`)

A pure function: every Persian (U+06F0–06F9) and Arabic-Indic (U+0660–0669) digit — what a
Persian keyboard types — becomes its English digit; every other character is left alone. It is
how «۱۲۳۴» and «1234» are one value (issue #62). The rule lives in the domain, not the client:
each module applies it in the `fromString` of the value objects that hold typed identifiers and
names (`OrderNumber`, `TrackingNumber`, `MiCode`, `MaterialCode`, `MaterialName`,
`ProductName`, `ComponentName`, `Username`) and in `Bom.register()`/`edit()` for the description,
so create, edit, uniqueness checks and lookups all see the normalised value. A new field of that
kind should apply it the same way. Rows stored before it were rewritten once by the
`normalise_persian_digits` migration — see the module docs for the rows it left alone.

### `jalaliDateAndTime` / `formatJalaliDateTime` (`domain/jalali-date-time.ts`)

Pure calendar conversion (`date-fns-jalali` + `@date-fns/tz`, no I/O): an instant as the Jalali
date and the zero-padded 24-hour time of day in **Latin digits**, read in the IANA zone the caller
passes — `jalaliDateAndTime(instant, timeZone)` → `{ date: '1403/04/01', time: '08:30' }`, and
`formatJalaliDateTime` → `'1403/04/01 08:30'`. It lives in the domain so a module's domain can
render stored text with it (`boms`' edit heading, always in Asia/Tehran); infrastructure uses it
too (the daily-BOM export's «تاریخ و زمان ثبت» cell, in the reader's zone). It used to sit with the
spreadsheet helpers and moved here for issue #73.

### `EntityRepository<T extends AggregateRoot>` (abstract)

| Method               | Behaviour                                                 |
| -------------------- | --------------------------------------------------------- |
| `find(id: Identity)` | Returns `T \| null`                                       |
| `get(id: Identity)`  | Returns `T` or throws `EntityNotFound`                    |
| `save(entity: T)`    | Persists and dispatches domain events, in one transaction |

### `Role` (`domain/role.ts`)

Nine roles. The four production roles are `SystemAdmin` (`system_admin`), `Management`,
`QcInspector` and `Reporter`. The two maintenance roles, `TechnicalManager` (`technical_manager`)
and `PmInspector` (`pm_inspector`), reach only the `maintenance` module (issue #69). The seventh,
`FactoryManager` (`factory_manager`, issue #130), reaches everything Management, the technical
manager, both inspectors and the reporter do, plus the audit log's three reads — never the users
endpoints, never a route that is `@Roles(Role.SystemAdmin)` alone, and never a System Admin
exception: every such check (`ApplyToRelatedRecords.askedBy`, `DeleteOrderHandler`) compares
against `Role.SystemAdmin` itself, so the factory manager falls on Management's side of it.
The two sales roles, `SalesAccountant` (`sales_accountant`, «حسابدار فروش») and `SalesManager`
(`sales_manager`, «مدیر فروش»), reach only `finance` (ADR 0012); `FINANCE_ROLES` is them and the
system admin, and every finance route names exactly that list. `role.spec.ts` pins their stored
names and that neither is in a production list.
`PRODUCTION_ROLES` (same file, exported from `@framework/domain`) lists the four production roles
and the factory manager. `PRODUCTION_OVERSIGHT_ROLES` is that list without the QC inspector — the
orders list and `GET orders/:id`, the standard-BOM report, export, filter options and detail, and
the daily-BOM dashboard (issue #130); the inspector keeps `GET orders/by-number/:n` and
`GET standard-boms`, which the daily-BOM form reads.
Every production read that used to be `JwtAuthGuard`-only now names one of them in `@Roles()`, so a
new role reaches nothing until a route names it. `src/route-roles.spec.ts` pins this. The enum lives
here, not in `identity`, so every module can name a role in `@Roles()` without importing another
module. Stored as a plain string column; ADR 0009 plans to replace the fixed enum with dynamic
permissions.

### `Clock` (`domain/service/clock.ts`)

The port for "what time is it": `abstract class Clock { abstract now(): Date }`.

**Never call `new Date()` in an aggregate, a handler or a service.** Inject `Clock` and call
`now()`. Time is a dependency like any other, and this is what lets a test pin it.

Implementations live in `infrastructure/clock/` and are wired by `ClockModule`, which is `@Global()`
and chooses on `NODE_ENV === 'test'`:

|            | `SystemClock`           | `TunableClock`                                 |
| ---------- | ----------------------- | ---------------------------------------------- |
| Bound when | every other environment | `NODE_ENV=test`                                |
| `now()`    | the real time           | a held instant, frozen until moved             |
| Starts at  | —                       | `DEFAULT_INSTANT` (`2026-01-01T00:00:00.000Z`) |

In test the module binds `TunableClock` as a provider and `Clock` with `useExisting`, so consumers
inject `Clock` while the testing endpoints inject the concrete `TunableClock` to call `set`,
`advanceBy` and `reset` on the same singleton. A `TunableClock` never advances on its own.

### `ActorContext` (`domain/service/actor-context.ts`)

"Who is making this request": `currentUserId(): Identity | null`. `null` whenever there is no
request in flight, no bearer token, or an undecodable one — callers must handle it. Bound to
`ActorContextMiddleware` (below). Its only reader today is `audit-logging`'s projector.

### `UserRoleProvider` / `DisplayNameProvider` / `PostTruncateHook` (`domain/service/`)

- `UserRoleProvider.getRole(userId): Promise<Role | null>` — the user's **current** role; `null`
  for an unknown or deleted user. Consumed by `RolesGuard`.
- `DisplayNameProvider.getName(userId): Promise<string>` — the user's current display name, for a
  module that clones "who did this" onto its own record (`boms`' `registeredBy`/`reviewedBy`, the
  audit entry's `actorName`).
- `PostTruncateHook.run(): Promise<void>` — awaited by `TestingService.truncateAll()` after the
  tables are wiped, for **every** provider whose class extends it, one at a time
  (`DiscoveredPostTruncateHooks`, a `DiscoveredProviders` like the probes, in `TestingModule`):
  `identity`'s `DefaultAdminSeeder` and `finance`'s `FinanceTestDataReset`. Listing one in a
  module's `providers` is its registration; it must `extend` the class, not `implement` it. It is a port rather than an `EventBus` event because `@nestjs/cqrs`' publisher
  is fire-and-forget: a re-seed dispatched through it could still be running after the 204, and
  the next request would race it.

The first two are bound by `identity` — see [Ports here, bindings in a module](#ports-here-bindings-in-a-module).

### `DomainException`

Abstract base for domain-layer exceptions — an empty `extends Error`, so it imposes no message or
type contract of its own. Extend for invariant violations.

### `EntityNotFound`

Extends `DomainException`.

- `EntityNotFound.withId(id: Identity)` — static factory. It stores the value as `identifier`, but
  `FrameworkExceptionMapper` emits it under the extension member key **`entityId`**; that is the
  name a client sees on the wire.

---

## Application Layer

### `ApplicationException`

Abstract base for use-case exceptions (not domain invariants) — like `DomainException`, an empty
`extends Error`. Extend for business-rule failures surfaced at the application layer (e.g. a
duplicate username, invalid credentials).

### `EmailSender` / `EmailMessage` (`application/service/email-sender.ts`)

The port for "deliver this message", and the message itself (`recipient: Email`, `subject`, `body`).
Nothing here names a transport. See `InMemoryEmailOutbox` below for the only binding.

### `UnitOfWork` (`application/service/unit-of-work.ts`)

The port a command handler uses to group several aggregates' writes in one transaction without
naming Prisma: `run(work)` runs `work` in one transaction (joining one already open), so every
`save()`/`delete()` inside — and the event handlers they dispatch, the audit projection among them
— commits or rolls back together (ADR 0007). `runExclusively(lockKey, work)` additionally waits for,
and then holds until commit, a lock shared by every unit of work with the same key; `products`'
material import uses it to run confirming and reverting one at a time. `readOnSnapshot(work)` is for
a query joining several reads: all see the data as it was at the first. Inside an open unit of work
it joins that one, whose own locks must then see to it. Bound by
`PrismaTransactionsModule` to `PrismaUnitOfWork` (below). Unit specs use a pass-through fake
(`ImmediateUnitOfWork`, `application/support/`).

### `RecordDependencies` / `DependentsProbe` / `RecordHasDependents` (`application/dependents/`)

Issue #94's one rule: a record another record **directly** references can be neither edited (any
change, even a no-op save) nor deleted, System Admin included; deleting never cascades. The
protected records live upstream of their referrers (`boms` → `manufacturing-instructions` →
`products`), so the owner cannot ask its consumers without reversing those arrows. Instead:

- `DependentsProbe` (abstract class, the port) — `dependentsOf({ type, id })` returns one
  `DependentRecord` (`{ kind, name: string | null }`) per record that references it — `null` for a
  record with no name a person knows it by (a QC record, issue #119), counted but not listed.
  **Each module that holds
  references implements one**, reading only its own tables, answering only for the
  `ReferencedRecordType`s it references (`[]` for the rest). A probe that would need data its
  module doesn't own doesn't count it.
- `RecordDependencies` — asks every probe, one at a time (a probe reads on `txHost.tx`), groups by
  kind in `DEPENDENT_KINDS` order (`product`, `product-family` (one using a `ProductAttribute`, issue
  #149), `product-in-use` — a product in use below a `ProductFolder` or altered with its
  classification, by its full name — `manufacturing-instruction` (an MI made of the
  record or of its product, by its MI code, ADR 0011), `standard-bom`, `order`, `daily-bom`,
  `resampled-daily-bom`, `equipment-pm-plan`, then issue #119's `qc-assigned-equipment`,
  `qc-assigned-activity`, `qc-activity-execution`, `qc-equipment-execution`), names sorted
  (`localeCompare(…, 'fa')`), one name per record (two products sharing a name count 2). `count`
  counts every record; `names` lists only the non-null ones, so the two QC-record kinds read
  `names: []`. `assertNoDependents(ref)` throws `RecordHasDependents` (an
  `ApplicationException`, carrying `reference` and `dependents`). Every guarded edit/delete
  handler calls it right after loading the record (so an unknown id is still the 404) and before
  any other check or mutation. Check-then-act, no lock — accepted in the design. (The product
  tree closes it for products itself: whatever alters products locks their rows `FOR UPDATE` before
  asking, and an MI's snapshot read locks the row `FOR SHARE` — see
  `src/modules/products/CLAUDE.md`. `manufacturing-instructions` closes it for standard BOMs the
  same way, on the MI's row. The framework still takes no lock.)
- `FrameworkExceptionMapper` maps it to **409 `record-has-dependents`**, title "Record has
  dependents", an English `detail`, and extension members `recordType` and
  `dependents: [{ kind, count, names }]`. `recordType` is the `ReferencedRecordType`
  (`record-reference.ts`): the audit log's record-type names (`Material`, `StandardBom`, …), all
  but **`order`** (issue #101) and **`qc-activity`** (issue #119), lower-case because their
  contracts pinned them so. The product tree added `ProductFolder` (a folder is referenced through
  the products below it: `products`' `ProductFolderDependentsProbe`), issue #149 `ProductFamily`,
  `ProductAttribute` and `ProductAttributeValue` (`ProductClassificationDependentsProbe`), and ADR 0011
  `ManufacturingInstruction` (referenced by its standard BOMs, the orders assigning it and its
  daily BOMs). That shape is a pinned contract with the frontend and the
  acceptance suite. `RecordHasDependentsSchema` (Swagger helpers) documents it: its `kind` enum is
  `DEPENDENT_KINDS` itself, but its `recordType` enum is written out by hand — a new
  `ReferencedRecordType` must be added there too, or the spec under-documents it.
- `StubDependentsProbe` (`application/support/`) answers what it was `given`, for handler specs:
  `new RecordDependencies([probe])`.

**The System Admin's correction (issue #110).** The one way past the rule, for an edit only:
design `docs/superpowers/specs/2026-11-04-system-admin-dependency-exceptions-design.md`.

- `ApplyToRelatedRecords` (`dependents/apply-to-related-records.ts`) — what an edit route's
  optional `applyToRelatedRecords` boolean amounts to: `askedBy(role, flag)` is granted only to
  `SystemAdmin` asking for it, silently not to anyone else (they get the ordinary 409);
  `notAsked()` is the default every edit command takes.
- `CorrectionPropagator` (`dependents/correction-propagator.ts`, the port) —
  `propagate(reference, { name?, code?, standardLength? }, before)`. **Each module holding
  snapshots of a record type implements one**, rewriting only its own snapshot columns of those
  fields, directly on
  `txHost.tx`, never through an aggregate's edit method and with no domain event (so weights,
  review state, due dates stay as they were, and no audit entry is written for the snapshots).
  `before` is the record's `CorrectableFields` as they stood before the correction (exported from
  `correction-propagator.ts`), for snapshots that find the record by its name rather than its id —
  `boms`' daily BOMs hold their order's number, not its id (issue #101). Most implementations
  ignore it.
- `RecordDependencies.editRecordInUse(reference, edit, write)` — the **one entry point** for the
  confirmed correctable edits (material, component, product, product folder, equipment,
  maintenance activity, QC activity, an order's number — issue #101 — and an MI — ADR 0011), so a
  handler cannot guard without propagating or the other way round. `edit` is
  `{ applyToRelatedRecords, changesOnlyCorrectableFields, before, after }` — the middle one the
  aggregate's own answer (`changesOnlyCorrectableFields(...)`), the last two the
  `CorrectableFields` (`{ name, code?, standardLength? }`) before the edit and as it leaves
  them. A granted
  correction changing only correctable fields skips the dependents check; anything else is
  `assertNoDependents()` and writes nothing. Then `write` runs (the caller's uniqueness checks,
  the edit, the save); a `write` that throws propagates nothing. Then, for a granted correction,
  each propagator gets the fields that actually changed (none asked when nothing did). Call it
  inside the handler's `UnitOfWork`, so the save, the propagators and the audit entry commit or
  roll back together. The guard and the propagation are private.
- **Issue #126's standard length is an MI's now** (ADR 0011). `CorrectableFields`/
  `RecordCorrection` carry `standardLength?` — the MI's (its `name` is its MI code) — and
  `editRecordInUse()` hands each propagator the one that changed, like the code: `boms` rewrites
  its daily BOMs' `standard_length`.
- **Issue #147: an MI's product.** `CorrectableFields`/`RecordCorrection` carry `product?:
  CorrectableProduct` (`{ id, name, code }` — the product's id, full name and full code), handed
  over whole when any of the three changed: an MI moved to another product, `boms` rewriting its
  daily BOMs' and order lines' product snapshots. An MI's code (`name`) is correctable in use
  since the same issue. The MI's correction is confirmed with `applyToRelatedRecords`
  like any other. A propagator not holding an MI's fields ignores the type.
- `RecordDependencies.correctWithoutConfirmation(reference, edit, write)` — the entry point for a
  record **every editable field of which is correctable**: a standard BOM (issue #126's weights,
  description and «فعال»). The System Admin's edit passes whatever references the record, unasked —
  there is nothing to confirm — and anyone else's is held to `assertNoDependents()` and writes
  nothing. `EditStandardBomHandler` calls it with the caller's current role, after its own
  `assertNoDependents()` for what is never a correction (another set of lines, another MI). Call
  it inside the handler's unit of work, as `editRecordInUse()`.
- `StubCorrectionPropagator` (`application/support/`) notes every correction it was handed
  (`propagated`), and the `before` of each (`previousFields`, kept apart so the many
  `propagated` assertions need not spell it out): `new RecordDependencies([probe], [propagator])`.

**A reordering of a composition (issue #122).** Design
`docs/superpowers/specs/2026-11-18-product-component-order-design.md`. The order of an MI's
components (a product's, before ADR 0011) may change while it is in use, for anyone allowed to
edit it, and every snapshot of the composition follows.

- `EditOfRecordInUse.reorderedComposition?: readonly string[]` — the new order of component ids,
  given only when the edit's composition change is a pure reordering;
  `changesOnlyCorrectableFields` then answers for the rest of the edit with the reordering set
  aside. `editRecordInUse()` skips the dependents check for a reordering whose correctable fields
  are unchanged, whoever asks, and for one riding along with a granted correction; anything else is
  `assertNoDependents()` as before (a no-op edit of a record in use included). After `write`, a
  reordering goes to every `CompositionOrderPropagator`, after the correction propagators.
- `CompositionOrderPropagator` (`dependents/composition-order-propagator.ts`, the port) —
  `propagate(reference, orderedComponentIds)`. **Each module holding a snapshot of a record's
  composition implements one** (`manufacturing-instructions`' standard BOMs, `boms`' daily BOMs,
  for `ManufacturingInstruction`), rewriting only its own component `position`s on `txHost.tx`: no aggregate, no
  event, no audit entry, nothing else of the row. The pure helpers beside it
  (`dependents/composition-order.ts`) do the matching: `orderedByComponentIds(lines, ids)` lays
  lines out by component id (occurrence by occurrence for a repeated one; lines not in the order
  keep their relative order after the matched ones), and `repositionedComponentLines(storedLines,
ids)` turns a propagator's stored `{ id, parentId, componentId, position }` rows into the
  `{ id, position }` updates of the lines that move, per snapshot.
- `StubCompositionOrderPropagator` (`application/support/`) notes each order it was handed:
  `new RecordDependencies([probe], [propagator], [orderPropagator])`.

**A correction of a composition (issue #136).** Design
`docs/superpowers/specs/2026-11-28-system-admin-product-composition-correction-design.md`. The
System Admin may add to, and replace in, the composition of an MI in use (a product's, before ADR
0011) — and, since issue #147, remove from it — and every snapshot of it follows.

- `EditOfRecordInUse.compositionChange?: CompositionChange` — what the edit adds, replaces and
  removes; like a reordering, `changesOnlyCorrectableFields` answers for
  the rest of the edit. It passes the lock **only as a granted correction**; otherwise
  `assertNoDependents()`. After `write` it goes to every `CompositionChangePropagator`, after the
  correction and order propagators; a propagator that throws fails the edit — the record is already
  written by then, so the refusal relies on the caller's unit of work rolling the write back.
  Propagators read the snapshots they hold when they run; one created concurrently and committed
  after that read is missed (no lock).
- `CompositionChange` / `CompositionChangePropagator`
  (`dependents/composition-change-propagator.ts`, the port) — `propagate(reference, change)`, the
  change as data: `added` lines (component and material id/name, positions in the changed
  composition, and the editor's `standardWeights: [{ standardBomId, weight }]`),
  `replacedComponents`, `replacedMaterials` (`componentId` after any replacement),
  `removedComponents` (`componentId`) and `removedMaterials` (`componentId` after any replacement,
  `materialId`; a removed component's materials are not listed again) and the `finalComposition`.
  A holder that mirrors the record (a standard BOM) deletes the removed lines; one that is history
  (a daily BOM) keeps them. **Deliberate:** the standard weights ride through the framework port as
  given; `manufacturing-instructions`, which owns both the MI and its standard BOMs, checks them
  before the edit is written (`AddedLineWeights`, 400 `standard-weight-required`), and its
  propagator applies them. Every other propagator ignores them.
- `planCompositionChange(storedRows, change)` (`dependents/composition-change-plan.ts`, pure) —
  what one snapshot must do to follow: rows swapped in place, rows inserted (into the snapshot's
  row of the component, or a new component row), rows moved to the corrected order (rows the change
  does not name kept after, in their stored order); a line already held is not added again. The
  rows of removed lines are named (`removedComponents`, `removedMaterials` — a removed component's
  row alone) and laid out after every row kept; a line removed and added again keeps its row and is
  named in `readdedMaterials` with its added line. A replacement onto a line a snapshot still holds
  after an earlier removal (a daily BOM keeps one) is not applied to that snapshot: its replaced
  row stays as it is, laid out like a removed line, so no snapshot ever holds one line twice. The plan deletes nothing itself: the standard
  BOMs' propagator deletes the removed rows and re-weighs the re-added ones, the daily BOMs'
  applies neither. Both propagators apply it, so standard and daily BOMs lay out alike.
- `StubCompositionChangePropagator` (`application/support/`) notes each change:
  `new RecordDependencies([probe], [propagator], [orderPropagator], [changePropagator])`.

**Late pinning (ADR 0011).** Design
`docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`.

- `StandardBomPinPropagator` (`dependents/standard-bom-pin-propagator.ts`, the port) —
  `pinWaitingDailyBoms({ manufacturingInstructionId, standardBomId })`. The counterpart of a
  `CorrectionPropagator` for a registration: `manufacturing-instructions` registers a standard
  BOM, and the daily BOMs waiting for one (`boms`, downstream) must be pinned to it in the same
  transaction, without the upstream module importing them. It runs on the ambient transaction
  (`txHost.tx`), directly: no aggregate, no event, no audit entry, nothing else of a daily BOM
  changes, and a daily BOM already pinned is never re-pinned.
- **Exactly one implementation**, unlike the other ports: `boms`'
  `PrismaBomsStandardBomPinPropagator`. `RecordDependenciesModule` discovers it
  (`DiscoveredStandardBomPinPropagators`) and provides `DelegatingStandardBomPinPropagator`, which
  modules inject as `StandardBomPinPropagator`. It deliberately does not extend the port, so
  discovery never mistakes it for the implementation. It **fails closed**: with none, or more than
  one, it throws rather than pin nothing.
- `StubStandardBomPinPropagator` (`application/support/`) notes every registration it was handed.

**Registration.** `RecordDependenciesModule` (`infrastructure/dependents/`, not global) provides
`RecordDependencies` over `DiscoveredDependentsProbes`, `DiscoveredCorrectionPropagators`,
`DiscoveredCompositionOrderPropagators` (issue #122) and `DiscoveredCompositionChangePropagators`
(issue #136), all `DiscoveredProviders`
(`discovered-providers.ts`), which on module init uses Nest's
`DiscoveryService` to collect **every provider whose class extends the port** (`DependentsProbe`,
`CorrectionPropagator`, `CompositionOrderPropagator`, `CompositionChangePropagator`) — listing a probe or propagator in its module's `providers` is the whole
registration, so `framework/` never names a module
and no dependency-cruiser carve-out is needed. Each guarding module imports the module (Nest shares
one instance). Each probe class counts once — bound again with `useExisting`, or provided by two
modules; a non-singleton probe makes module init throw, naming it. It fails closed: iterated before
module init, the registry throws rather than answer "no dependents". `RecordDependencies` reads it on
every call, so it sees the probes found after it was constructed. A new feature that references a record adds a probe; nothing else
changes. A new snapshot of a correctable record's name adds a propagator the same way — forget it
and a correction silently leaves that snapshot stale.

The module also provides and exports **`ApplyToRelatedRecordsResolver`**
(`apply-to-related-records.resolver.ts`): an edit controller hands it `@CurrentUser()` and the
body's `applyToRelatedRecords`, and gets the `ApplyToRelatedRecords` for the command. It looks the
caller's **current** role up through `UserRoleProvider` (like `RolesGuard`, never from the token),
and only when the flag is `true`. `UserRoleProvider` resolves from `identity`'s global module, so a
test module building `RecordDependenciesModule` without `identity` must provide one (the
module's spec stubs it).

### `DomainEventDispatcher` (`application/domain-event-dispatcher.ts`) and `@DomainEventHandler` (`application/domain-event-handler.decorator.ts`)

The port that delivers an aggregate's released domain events, and the decorator that subscribes
a provider to one event class: `@DomainEventHandler(MaterialRegistered)` on a class implementing
`DomainEventHandlerOf<MaterialRegistered>` (`handle(event): Promise<void>`). The decorator also
applies `@Injectable()`; the class must still be listed in its module's `providers`. `dispatch()`
takes events in order and awaits each one's handlers one at a time, in registration order. An
event with no handler is a no-op, and the first error propagates. This replaces
`@nestjs/cqrs`' `EventBus` for domain events (ADR 0007).

---

## Infrastructure Layer

### `PrismaEntityRepository<T, PModel>` extends `EntityRepository<T>`

Concrete Prisma implementation. Subclasses must implement:

- `delegate(): ModelDelegate<PModel>` — this aggregate's delegate, built from `this.txHost.tx` on
  **every** call (`return this.txHost.tx.material;`, or a hand-written delegate constructed with
  `this.txHost.tx`). Never cache it.
- `toDomain(record: PModel): T` — maps a Prisma record to the domain aggregate.
- `toPersistence(entity: T): PModel` — maps the aggregate back to a Prisma record.

`save()` is an **upsert** keyed on `id`, so it covers both creating and updating an aggregate —
there is no separate `add`. It runs inside `txHost.withTransaction()`: the upsert, then
`await dispatcher.dispatch(entity.releaseEvents())`, so a failing subscriber (the audit
projection) rolls the upsert back. Nested calls join the outer transaction.

Constructor takes
`(txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>, dispatcher: DomainEventDispatcher)`.
A subclass repeats both parameters, written out in full (a type alias breaks Nest's DI metadata),
and passes them to `super`. Every other query it makes uses `this.txHost.tx.<model>`.
`ModelDelegate<PModel>` is a narrow structural type requiring `findUnique`, `upsert` and
`delete`, which is what keeps the base class from depending on generated Prisma types.

`delete(entity: T)` hard-deletes the row and dispatches the entity's released events in the same
transaction — but it is **not** part of the abstract `EntityRepository` base. A module opts in by
declaring `delete` on its own repository port; every aggregate but `User` (soft-deleted through the
ordinary `save()`) does.

### `PrismaService`

Extends `PrismaClient`. Provided globally by `PrismaModule` — never instantiate directly.

### `PrismaTransactionsModule` (`infrastructure/persistence/prisma-transactions.module.ts`)

Registers `nestjs-cls` globally (`middleware: { mount: true }`) with `ClsPluginTransactional` and
`TransactionalAdapterPrisma({ prismaInjectionToken: PrismaService })`. `txHost.tx` is the
transaction client inside `withTransaction()` and `PrismaService` outside it. `AppModule` and the
backend integration suite both import this one module, so the suite tests exactly this
configuration.

It is `@Global()` and binds `UnitOfWork` to `PrismaUnitOfWork`
(`persistence/prisma-unit-of-work.ts`): `txHost.withTransaction({ timeout: 60 s, maxWait: 10 s })`
— Prisma's 5 s default is too short for a bulk import — and, for `runExclusively`, a
`SELECT pg_advisory_xact_lock(hashtext(lockKey))` on that transaction first, which Postgres releases
at commit or rollback. `material-import.int-spec.ts` proves the lock serialises. `readOnSnapshot` is a
`REPEATABLE READ` transaction, proved by `product-tree.int-spec.ts`.

### `DomainEventsModule` / `DiscoveredDomainEventDispatcher` (`infrastructure/events/`)

Global; binds `DomainEventDispatcher`. On module init the dispatcher uses Nest's
`DiscoveryService` and `Reflector` to map each event class to its `@DomainEventHandler`
singletons. A provider also bound with `useExisting` is not registered twice. A
`@DomainEventHandler` that is not a static singleton (request-scoped, transient, or depending on
such a provider) makes module init throw, naming the provider, rather than being silently skipped.

### `InMemoryEmailOutbox` / `EmailModule` (`infrastructure/email/`)

The only `EmailSender` the app binds. **No email provider has been chosen**, so nothing is
delivered: `send()` appends a `SentEmail` (recipient, subject, body, `sentAt` from the injected
`Clock`) to an in-process array, and `sentTo(recipient)` reads them back **newest first**.

`EmailModule` is `@Global()` and binds `EmailSender` with `useExisting`, so application code
injects the port while the testing endpoints inject the concrete outbox. **Choosing a real
provider later is a single binding change in that module.** `clear()` throws everything away (the
truncate endpoint calls it); being in memory, the outbox is also per-process and lost on restart.

Ordering is by **insertion**, not by `sentAt`: `sentTo` reverses the array rather than sorting on
the timestamp, because under `NODE_ENV=test` the clock is pinned and several messages routinely
share an identical `sentAt`.

### `ProblemDetail`

RFC 9457 problem detail builder.

- `ProblemDetail.forUnknownError()` — 500 fallback, with `about:blank` as its type.
- `ProblemDetail.fromHttpException(ex)` — wraps a NestJS `HttpException`.
- Constructor: `(typeUri, title, status, detail?, instance?, extensionMembers?)`.
- `.asResponseBody()` — serialises to the JSON response shape.

`typeUri` is a **slug, not a URL** — pass `user-already-exists` and `asResponseBody()` prefixes
`TYPE_BASE_URL` (`https://my-api-doc.dev/problems`); `about:blank` passes through untouched.
`extensionMembers` are **spread at the top level** of the body, not nested under a key, which is
how `errors` and `entityId` end up as siblings of `title` and `status`.

That base URL is a separate `const` in `problem-detail.ts` and in `swagger/error-schemas.ts`, and is
copied once more outside this project, with no shared constant. Changing one breaks the others
silently.

### `ExceptionMapper` (interface)

Strategy for mapping exceptions to `ProblemDetail`:

```ts
canMap(exception: unknown): boolean
toProblemDetail(exception: unknown): ProblemDetail
```

### `HttpExceptionFilter`

Global `@Catch()` filter. Walks a chain of `ExceptionMapper`s; the first whose `canMap()` is true
wins, otherwise `ProblemDetail.forUnknownError()`. Sets `Content-Type: application/problem+json`.

**The chain is a hardcoded `const ExceptionMappers` array at the top of `exception.filter.ts`**:
`FrameworkExceptionMapper` first, then `Identity`, `Products`, `ManufacturingInstructions`,
`Boms`, `Maintenance` and `Finance` mappers (`audit-logging` throws nothing of its own). It is not DI: the filter is registered
as `new HttpExceptionFilter()` in `configure-app.ts` and can inject nothing. Adding a module mapper
means editing this framework file — the one place `framework` may name a feature module, and the
one exception `framework-independent-of-modules` whitelists. Forget it and the module's exceptions
become 500s.

`FrameworkExceptionMapper` handles `BadRequestException` (→ 400 `validation-error`, reading the
`ValidationPipe`'s `{ field, message }[]` into `errors`), any other `HttpException` (passed
through, e.g. the guards' 401/403), `EntityNotFound` (→ 404 `entity-not-found` with `entityId`),
and `RecordHasDependents` (→ 409 `record-has-dependents` with `recordType` and `dependents`).

### `JwtAuthGuard`

Validates the `Authorization: Bearer <token>` header and sets `{ sub: userId }` on the request.
Throws `UnauthorizedException` on missing or invalid tokens.

It takes `(jwtService: JwtService, clock: Clock)` and verifies with a `clockTimestamp` taken from
the injected clock rather than from the machine, so under `NODE_ENV=test` **token expiry follows
test-controlled time**. Issuance has to stamp `iat` from the same clock for this to work — see
`identity`'s `JwtTokenService`.

### `@Roles(...roles)` / `ROLES_KEY` / `RolesGuard` (`http/decorators/roles.decorator.ts`, `http/roles.guard.ts`)

`@Roles(Role.SystemAdmin, …)` sets `ROLES_KEY` metadata on a handler or controller. `RolesGuard`
reads it (handler overrides class) and, when present, asks `UserRoleProvider` for the caller's
**current** role on every request — never a token claim, since a role can change or the account be
deleted before the token expires. `null` (unknown or deleted user) or a role not listed is a 403
`ForbiddenException`. No `@Roles()` means the guard lets everyone through.

It must run **after** `JwtAuthGuard`, which populates `request.user`:
`@UseGuards(JwtAuthGuard, RolesGuard)`. A route with `JwtAuthGuard` alone never re-checks the
user, so a soft-deleted user's token keeps working there until it expires. Since issue #69 that is
only identity's `me`. Every other signed-in route names its roles, which `src/route-roles.spec.ts`
enforces.

### `AuthModule` (`http/auth.module.ts`)

`@Global()`, imported once in `AppModule`. Registers `JwtModule` via
`ConfigService.getOrThrow('JWT_SECRET')` (1h expiry) and provides and exports `JwtAuthGuard`,
`RolesGuard` and `JwtModule`. `RolesGuard`'s `UserRoleProvider` is not bound here — it resolves
from `identity`'s global module.

### `AuthenticatedUser` + `@CurrentUser()` decorator

`AuthenticatedUser` holds `id: Identity`. `@CurrentUser()` wraps `request.user.sub` in one; use it
only behind `JwtAuthGuard`.

### `ActorContextMiddleware` / `ActorContextModule` (`http/actor-context.*.ts`)

The `ActorContext` binding. `AppModule.configure()` applies the middleware to every route; it
`decode()`s — never verifies; `JwtAuthGuard` remains the gate — a bearer token's `sub` and runs the
rest of the request inside an `AsyncLocalStorage` holding it. It never rejects a request: no
header, a malformed one, or an empty `sub` all mean "no actor". `ActorContextModule` is `@Global()`
and binds `ActorContext` with `useExisting: ActorContextMiddleware`.

**The `AsyncLocalStorage` lives at module scope in `actor-context.middleware.ts`, not on the
instance, and must stay there.** A class used both as `MiddlewareConsumer.apply()` middleware and
as an injected provider is not guaranteed to be one instance, and in the running app it wasn't:
`use()` wrote to one object's store while the audit projector read another's, so every audit
entry was silently skipped as "no actor" (a `warn`, invisible under the test stack's
`LOG_LEVEL=silent`). The spec's "a second, independently constructed instance sees the actor a
first instance recorded" pins this. Any future class with the same dual role needs the same
module-scope state.

### `FeatureFlags` / `FeaturesModule` / `FeaturesController` (`http/features/`)

The startup toggles (ADR 0012). `FeatureFlags.fromEnvironment(env)` reads `FINANCE_ENABLED`:
`true`, or `false`/empty/unset for off; anything else throws, failing boot. `AppModule` reads it
once at load time and imports a toggled module (`finance`) only when it is on.
`FeaturesModule.register(flags)` mounts `GET /features` → `{ finance: boolean }`, `JwtAuthGuard`
only — any signed-in user, like identity's `me` (`route-roles.spec.ts` pins it). It lives here, not
in the toggled module, so it answers while that module is off.

### `signedInTestApp()` (`http/support/signed-in-test-app.ts`)

Test support for HTTP specs without a database, not wired into any module: builds an app from the
given imports plus the real `AuthModule` and `ClockModule`, a stub `UserRoleProvider` with one
user per `Role`, a stub `DisplayNameProvider` naming each `user <role>` (`testUsernameOf(role)`),
and `configureApp()`; returns it with `bearerFor(role)`. An optional second argument,
`ProviderOverride[]` (`{ token, useValue }`), replaces providers of those imports — finance swaps its
Prisma-backed status repository and the clock that way. Used by the features and finance specs with
`supertest`.

### `HealthModule` / `HealthController` (`http/health/`)

`GET /health` (reached at `/api/health`) returns `200 {"status":"ok"}`. It is the Compose
healthcheck for `app`, and deliberately dependency-free: it reports whether HTTP is answering, not
whether Postgres is (`db` has its own `pg_isready` check). Mounted in every environment.

### `TestingModule` / `TestingController` / `TestingService` (`http/testing/`)

Testing-support endpoints, consumed only by an external black-box test runner — never by
application code. Reached under `/api/testing/*`; the controller is `@SkipThrottle()`. The five
writing ones answer **204 No Content**:

- `POST /testing/migrations` — runs `prisma migrate deploy` via `execFile`.
- `POST /testing/truncate` — `TestingService.truncateAll()`, the clean slate, in three steps:
  truncate every `public` table but `_prisma_migrations` (`RESTART IDENTITY CASCADE`), clear the
  `InMemoryEmailOutbox`, then **await every `PostTruncateHook`'s `run()`** in turn — which
  re-seeds `identity`'s default admin (so the response doesn't return until that account exists
  again) and resets `finance`'s in-memory test data.
- `POST /testing/clock` — pins the clock to the instant in the body (`SetClockDto`).
- `POST /testing/clock/advance` — moves it forward by a duration (`AdvanceClockDto`).
- `POST /testing/clock/reset` — returns it to `DEFAULT_INSTANT`.

The sixth reads, and answers **200** with `SentEmailView[]`:

- `GET /testing/emails?to=<address>` — what the outbox holds for that address, **newest first**,
  as `{to, subject, body, sentAt}` with `sentAt` an ISO string. `ListEmailsDto` puts `@IsEmail()`
  on `to`, so a malformed address is a 400 rather than a 500 out of `Email.fromString`.

`TestingService` takes `(prisma: PrismaService, clock: TunableClock, outbox: InMemoryEmailOutbox,
postTruncateHooks: Iterable<PostTruncateHook>)` (bound to `DiscoveredPostTruncateHooks`) — the concrete clock and outbox, since only this module reads
back what the rest of the app may only write.

`AppModule` imports `TestingModule` only when `process.env.NODE_ENV === 'test'` — an equality, not
`!== 'production'`, so these endpoints are absent from development too and exist only on the
dedicated test stack.

### Swagger Helpers (`infrastructure/http/swagger/`)

Pre-built schemas for `@ApiResponse` decorators (`error-schemas.ts`):

- `ValidationErrorSchema` — 400 validation errors
- `EntityNotFoundSchema` — 404 with entity ID
- `JwtUnauthorizedSchema` — 401 unauthorized
- `RecordHasDependentsSchema` — 409 `record-has-dependents`; where the route already has a 409,
  combine them in one `@ApiConflictResponse` with a `oneOf`, as the guarded controllers do
- `domainErrorSchema(typeUri, title, status, detail?, extensionMembers?)` — generic factory

`xlsxDownloadResponse(fileName)` (`xlsx-download-response.ts`) is the `@ApiOkResponse` for an
`.xlsx` download, a binary body.

### Spreadsheet export (`infrastructure/spreadsheet/`)

What every `.xlsx` download is built from. A feature module shapes its rows into a plain
`SpreadsheetGrid` (`(string | number)[][]`, header row first) and hands it on:

- `renderXlsxWorkbook(grid, options?): Promise<Buffer>` — one sheet, via `write-excel-file`'s Node build.
  Strings stay text (an MI code `1001` is not turned into a number), numbers stay numbers.
  `options` is `XlsxWorkbookOptions`: `{ rightToLeft: true }` writes a right-to-left sheet view
  (column A on the right); left to right by default.
- `layOutXlsxSheet(grid)` (not exported from the barrel) — the pure layout applied first: columns
  fitted to their longest value (header counted bold, wide glyphs double, capped at 60 so long text
  wraps), wrapped rows given the height they need, a thin black border on every cell, and a bold
  header on a `#F2F2F2` fill.
- `xlsxAttachment(buffer, fileName): StreamableFile` — the response: `XLSX_CONTENT_TYPE` and a
  `Content-Disposition: attachment` built by the `content-disposition` package (RFC 5987
  `filename*` for a Persian name). `XLSX_CONTENT_TYPE` is exported so the Swagger helper and any
  other caller share one constant.
- `buildComponentMaterialColumns` — the «جز n»/«مواد اولیه n»/«وزن n» slot triples (one per
  material line, n in Persian digits, as many slots as the longest exported BOM, `-` in a slot a
  BOM lacks, an empty weight cell for a daily-BOM line never weighed — issue #136) both BOM exports use for their one-row-per-BOM layout. A date-time cell is rendered
  with `formatJalaliDateTime` from `@framework/domain` (above), not from here.

These are presentation, so they are infrastructure: a controller calls them on its query's read
model; no handler returns a grid or a buffer.
