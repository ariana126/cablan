# Manufacturing Instructions (`src/modules/manufacturing-instructions/`)

Two aggregates, one module (ADR 0011, design
`docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`):

- **`ManufacturingInstruction`** (MI, «روش تولید») owns the **recipe**: an MI code, a standard
  length (cable footage per drum), the product it makes (a snapshot of its full name and code) and
  a composition of components and materials cloned from `products`' catalog.
- **`StandardBom`** («آنالیز استاندارد») **weighs** one MI's recipe: a weight per
  `(component, material)` line of its MI, an active flag and an optional description. It holds no
  MI code, product or standard length of its own; every read takes them through its MI.

A product holds no composition any more: one product may have several MIs, and one MI several
standard BOMs. Nothing is versioned: an edit overwrites the record in place. The vertical-slice
layout is the one in `backend/CLAUDE.md`'s "Architecture" section.

## Endpoints

| Route                                      | Guard                                                                                | Handler                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------ | --------------------------------------------- |
| `GET /manufacturing-instructions`          | `@Roles(...PRODUCTION_ROLES)`; `?productId=` narrows to one product's MIs             | `ListManufacturingInstructionsHandler`        |
| `GET /manufacturing-instructions/:id`      | same                                                                                 | `GetManufacturingInstructionHandler`          |
| `GET /manufacturing-instructions/:id/dependents` | `@Roles(SystemAdmin, Management, FactoryManager)`                              | `GetManufacturingInstructionDependentsHandler` |
| `POST /manufacturing-instructions`         | `@Roles(SystemAdmin, Management, FactoryManager)`                                    | `RegisterManufacturingInstructionHandler`     |
| `PATCH /manufacturing-instructions/:id`    | same                                                                                 | `EditManufacturingInstructionHandler`         |
| `DELETE /manufacturing-instructions/:id`   | same                                                                                 | `DeleteManufacturingInstructionHandler`       |
| `POST /standard-boms`                      | `@Roles(SystemAdmin, Management, FactoryManager)`                                    | `RegisterStandardBomHandler`                  |
| `PATCH /standard-boms/:id`                 | same                                                                                 | `EditStandardBomHandler`                      |
| `DELETE /standard-boms/:id`                | same                                                                                 | `DeleteStandardBomHandler` (hard delete)      |
| `GET /standard-boms`                       | `@Roles(...PRODUCTION_ROLES)` (the four production roles and the factory manager)    | `ListStandardBomsHandler`                     |
| `POST /standard-boms/report`               | `@Roles(...PRODUCTION_OVERSIGHT_ROLES)` (every production role but the QC inspector) | `ReportStandardBomsHandler`                   |
| `POST /standard-boms/report/export`        | same                                                                                 | `ExportStandardBomsHandler`                   |
| `GET /standard-boms/report/filter-options` | same                                                                                 | `StandardBomFilterOptionsHandler`             |
| `GET /standard-boms/report/detail/:id`     | same (by the standard BOM's id, no longer by MI code)                                | `GetStandardBomReportDetailHandler`           |

Two controllers: `ManufacturingInstructionController` (tag `Manufacturing Instructions`) and
`StandardBomController` (tag `Standard BOMs`). The read endpoints are open to the production roles
on purpose: the Reporter role («گزارشگیر»), excluded from every write, is who the report exists
for. The QC inspector keeps the two list reads, which the daily-BOM form reads an MI's composition
from; the report family is closed to it (issue #130). The factory manager writes like Management
and, like Management, is held to issue #94's lock. The maintenance roles are excluded (issue #69).

The MI read model (`ManufacturingInstructionReadModel`) carries `standardBomCount` and
`currentStandardBomId` (`null` while it has none). The standard BOM read model
(`StandardBomReadModel`, also each report row and the detail) carries `manufacturingInstructionId`,
`registeredAt` and `isCurrent`, and reads `miCode`, `productName`, `productCode` and
`standardLength` through its MI. Its composition is its own lines, each with its weight.

## «جاری» is not «فعال»

**Current («جاری», `isCurrent`) is an MI's newest standard BOM still in existence.** The rule
is `StandardBomRegistrationOrder` (`domain/value/standard-bom-registration-order.ts`): by
registration instant (`created_at`, stamped from the `Clock`), then by `registration_sequence` (a
`SERIAL`), so two registered in the same instant still leave exactly one current. Deleting the
current one makes the next newest current. The SQL side (`current-standard-boms.ts`, the read
repositories, the report) applies the same order (`created_at DESC, registration_sequence DESC`).
An index on `(manufacturing_instruction_id, created_at, registration_sequence)` serves it.

**`active` («فعال») is the sales flag and nothing else.** It never means current: no code, read
model or UI copy uses `active`/`isActive` for "current". Registering a daily BOM never checks it,
so a deactivated standard BOM still takes new daily BOMs if it is current.

`RegisterStandardBomCommand.active` is required with no default: a register request that omits it
is a 400, distinct from one that sends `false` (`@IsBoolean()` without `@IsOptional()`). On an
edit it is optional, like every edit field (`undefined` = leave unchanged).

## Cloning, not referencing

**The MI's recipe comes from the catalog.** Registering an MI takes a `productId`, an MI code, a
standard length and `components: [{ componentId, materialIds }]`. `MiCompositionFactory`
(`application/service/mi-composition.factory.ts`) resolves the product through `GetProductQuery`
and the names of every component and material through `GetCompositionCatalogQuery`, both on the
`QueryBus`. It then clones ids and names into the MI's own `MiComponentLine`/`MiMaterialLine`
value objects. This is a real copy (ADR 0004): the MI holds no link back to the catalog rows, so
only a System Admin correction (below) rewrites its names. `.dependency-cruiser.cjs`'s
`mi-composition-factory-reuse-is-narrow` pins the factory to those two queries and their read
models.

- An unknown product is `ManufacturingInstructionProductNotFound`, a 400
  `manufacturing-instruction-product-not-found`.
- An unregistered component or material is a 400 `manufacturing-instruction-component-not-found`
  or `…-material-not-found`. Nothing here, or in `products`, registers a catalog entry on the fly.
- `assertCompositionInvariants` raises `…-must-have-at-least-one-component` and
  `…-component-must-have-at-least-one-material` before any query is dispatched.
- A component twice, or a material twice in one component, is `MiCompositionDuplicateEntry`
  (400 `mi-composition-duplicate-entry`).

**The product snapshot is the full name and code, read under a lock.** The factory dispatches
`GetProductQuery(productId, forSnapshot = true)`, which locks the product's row `FOR SHARE`, and
the MI handlers run in a `UnitOfWork`, so the lock lasts until the MI commits. `products`' edits
lock the row `FOR UPDATE` before asking what references it. A racing registration therefore
either commits first (and is seen: refused, or carried along by a correction) or waits and copies
the edited product. See `products/CLAUDE.md`.

**A standard BOM's lines are its MI's.** `StandardBom.register()` takes the MI's recipe
(`mi.recipe()`) and one weight per line. It refuses a weight missing for a line
(`StandardBomWeightMissing`, 400 `standard-bom-weight-missing`, `missing: [{ componentName,
materialName }]`), a weight for a line its MI lacks (`StandardBomLineNotInMi`, 400
`standard-bom-line-not-in-mi`, `componentId`, `materialId`) and a line weighed twice
(`StandardBomWeightRepeated`, 400 `standard-bom-weight-repeated`). An unknown MI is
`StandardBomManufacturingInstructionNotFound` (400 `standard-bom-manufacturing-instruction-not-found`).
`standard_bom_component`/`standard_bom_material` store the lines with their names and positions,
mirroring the MI's; the MI propagators below keep them in step.

**A standard BOM never moves to another MI.** `UpdateStandardBomDto` accepts
`manufacturingInstructionId`, but only its own: another is
`StandardBomManufacturingInstructionImmutable` (400
`standard-bom-manufacturing-instruction-immutable`). On a standard BOM in use it is the 409 first.

## MI codes

`miCode` is required, non-empty and unique. `MiCode.fromString` applies `toAsciiDigits`
(`@framework/domain`), so Persian and Arabic-Indic digits are stored as English ones: «۱۲۳۴» is a
duplicate of «1234», and every by-MI-code lookup finds MI «0001» from «۰۰۰۱».
`ManufacturingInstructionRepository.findByMiCode` is the handlers' check: a taken code is
`MiCodeAlreadyExists`, a 409 `mi-code-already-exists` carrying `miCode`. On an edit the check
excludes the MI itself. The `mi_code` unique index is the backstop, and
`PrismaManufacturingInstructionRepository.save()` translates its P2002 into the same
`MiCodeAlreadyExists`, so a race past the check is the 409, not a 500.

## Pinning and late pinning

A daily BOM (`boms`) is made by an MI and **pinned** to one standard BOM (`bom.standard_bom_id`),
the one its comparisons read. A pin never moves to a later standard BOM. It is set only by:

- **registration** and **re-sampling**: the MI's current standard BOM, or none;
- **re-pointing** a daily BOM to another MI (an edit of its MI code): the target's current, or
  none;
- **late pinning**: a daily BOM registered while its MI had no standard BOM waits (`null`) and is
  pinned to the **next** standard BOM registered for its MI, whatever its review status.

**Late pinning goes through a framework port.** `RegisterStandardBomHandler` calls
`StandardBomPinPropagator.pinWaitingDailyBoms({ manufacturingInstructionId, standardBomId })`
(`@framework/application`) in the registration's transaction. `boms` implements it
(`PrismaBomsStandardBomPinPropagator`): raw SQL setting the pin where it is still `NULL`, with no
event, no audit entry and `updated_at` untouched. This module never imports `boms`. The framework
delegate fails closed: with no implementation, or more than one, the registration throws rather
than leave daily BOMs waiting. See `src/framework/CLAUDE.md`.

**The locks.** Each write that decides or depends on "current" serialises on the MI's row:

- `RegisterStandardBomHandler` holds the MI `FOR UPDATE` (`getLocked`) before it registers and
  late-pins. Two registrations for one MI therefore run one after the other: one ends up current
  and the waiting daily BOMs are pinned to the first committed.
- `DeleteStandardBomHandler` and `EditStandardBomHandler` hold it `FOR UPDATE` before their
  dependents check and keep it until they commit.
- `boms`' daily-BOM registration, and every order write naming an MI, read the MI `FOR SHARE`
  (`GetManufacturingInstructionByMiCodeQuery(miCode, forShare = true)`) in their own unit of work.

Whichever commits second sees the other. A daily BOM registered during a standard BOM's
registration is pinned either way, and one registered during a delete or an edit is either seen
by its check (a 409) or waits and pins to what the other leaves. There is never a pin to a deleted
standard BOM, and never one to weights that change after it.

## Issue #94: what is locked, and the System Admin's exceptions

The dependents probe (`PrismaManufacturingInstructionsDependentsProbe`) answers for the
references this module holds:

- an MI references its product and every component and material of its composition: kind
  `manufacturing-instruction`, named by its MI code;
- a standard BOM references its MI: kind `standard-bom`, named by its MI's code.

`boms` answers for the rest: an order assigning an MI (`order`), a daily BOM of an MI and one
pinned to a standard BOM (`daily-bom`). Every refusal is the 409 `record-has-dependents`.

**An MI in use** (`recordType: 'ManufacturingInstruction'`) is referenced by a standard BOM, an
order or a daily BOM. `DeleteManufacturingInstructionHandler` holds the MI `FOR UPDATE` and is
refused while it is in use; deleting never cascades. `EditManufacturingInstructionHandler` holds
it `FOR UPDATE` and lets `ManufacturingInstruction.classifyRevision()` say what the edit is. It
then goes through `RecordDependencies.editRecordInUse()` in one transaction:

| Edit of an MI in use                                   | Who                                            | Carried into                                                                 |
| ------------------------------------------------------ | ---------------------------------------------- | ---------------------------------------------------------------------------- |
| Reordering its components (issue #122)                 | every writer, no confirmation                  | its standard BOMs and daily BOMs (`CompositionOrderPropagator`)              |
| Its standard length (issue #126)                       | System Admin, with `applyToRelatedRecords`     | its daily BOMs' `standard_length` (`boms`' `CorrectionPropagator`)           |
| Adding a component or material, or replacing one (#136) | System Admin, with `applyToRelatedRecords`     | its standard BOMs (with weights) and daily BOMs (`CompositionChangePropagator`) |
| Removing a component or material (#147)                | System Admin, with `applyToRelatedRecords`     | deleted from its standard BOMs; its daily BOMs keep it, weight and all       |
| Its MI code (#147)                                     | System Admin, with `applyToRelatedRecords`     | its daily BOMs' and order lines' `mi_code` (`boms`' `CorrectionPropagator`)  |
| Its product (#147)                                     | System Admin, with `applyToRelatedRecords`     | its daily BOMs' `product_name`/`product_code`, its order lines' `product_*`  |

Every row of the System Admin's may combine in one PATCH, one MI `Edited` audit entry. Anyone
else's edit of an MI in use, or his without the flag, that does more than reorder is the 409. An
MI nothing references takes any edit, a new product included (re-snapshotted through the
factory). The System Admin's confirmed edit resolves the new product (`GetProductQuery`
`forSnapshot`) before the guard, so an unknown one is his 400; the guard passes the product to
`RecordDependencies.editRecordInUse()` whole (`RecordCorrection.product`: id, full name, full
code) whenever any of the three changed.

**Removing a line (issue #147).** A removal is a current component no entry keeps or replaces, or
a material of a kept or replaced component none of its entries keeps or replaces; a removed
component's materials go with it. The invariants still hold for him and come first: the
corrected composition needs a component (`ManufacturingInstructionMustHaveAtLeastOneComponent`,
now a domain exception the aggregate raises too) and each component a material. A line replaced
by one the same correction removes is `MiCompositionDuplicateEntry`: the daily BOMs, which keep
the removed line, would hold it twice. The audit entry's composition lines read the removal
(`مغزی: مسی، قلع` → `مغزی: مسی`; a removed component → `''`).

**What uses an MI.** `GET /manufacturing-instructions/:id/dependents` answers `{ dependents }` —
the very entries the 409 carries (`RecordDependencies.dependentsOf()`, the same probes: kinds
`standard-bom`, `order`, `daily-bom`), empty when nothing uses it; 404 for an unknown MI. The
frontend shows it in the correction's confirmation.

**Adding to or replacing in an MI's composition (issue #136).** `UpdateManufacturingInstructionDto`'s
`components` entries may carry `replacesComponentId`/`replacesMaterialId`. A line naming none of
the current lines is `ManufacturingInstructionCompositionEntryNotFound` (400
`manufacturing-instruction-composition-entry-not-found`), and two entries claiming one line is
`MiCompositionEntryClaimedTwice` (400 `mi-composition-entry-claimed-twice`). Each added line needs
`standardWeights: [{ standardBomId, componentId, materialId, weight }]` with a positive weight for
**every** standard BOM of the MI. `AddedLineWeights` checks them before anything is written. A
missing weight or an unknown standard BOM is `StandardWeightRequired`, a 400
`standard-weight-required` with `missing` and, only when there are some, `unknownStandardBomIds`.
The whole edit then rolls back. The System Admin's confirmed edit resolves the composition
strictly, so its 400s come before any 409; anyone else's edit of an MI in use is refused before
its composition's own 400s.

**A standard BOM in use** (`recordType: 'StandardBom'`) has a daily BOM pinned to it. Orders do
not lock it: they reference the MI.

- Delete: refused for everyone.
- Weights, description and «فعال»: the System Admin may correct them without confirmation
  (issue #126). `EditStandardBomHandler` goes through
  `RecordDependencies.correctWithoutConfirmation()`, granted to the role
  `StandardBomController.update()` looks up through `UserRoleProvider`. Nothing of a standard
  BOM is snapshotted elsewhere (every comparison reads its current weights), so nothing
  propagates.
- **Another set of lines, `weights: []` included, or another MI:** never a correction, so it is
  the 409 for everyone, the System Admin included. The check runs before the lines are
  validated: on a standard BOM nothing uses, the same request is the 400
  `standard-bom-weight-missing` or `standard-bom-line-not-in-mi`. For this reason
  `UpdateStandardBomDto.weights` has no `@ArrayMinSize`; the POST DTO keeps it.

The audit record of a standard BOM edit is `StandardBomEdited`: a weight change reads as
`materialWeight:<component>:<material>` lines (`100` → `105`). Its event names its MI by the MI's
code as the MI stands.

## The System Admin's name corrections (issue #110)

When a product, component or material in use is corrected with `applyToRelatedRecords`,
`PrismaManufacturingInstructionsCorrectionPropagator` rewrites, in the correction's transaction:

- the MI's `product_name`/`product_code` (a `Product` correction's `name` and `code` are its full
  name and full code, each written only when it changed);
- the component and material names of every MI's and standard BOM's composition.

Weights, MI codes and the active flag are never touched. There is no event and no audit entry of
an MI's or a standard BOM's. The MI's product snapshot goes through raw SQL so
`manufacturing_instruction.updated_at` keeps its value: a correction is not an edit of the MI.

## Composition order is stored, not implied

An MI's components, and each component's materials, are in the order the caller sent them.
`manufacturing_instruction_component`/`…_material` and `standard_bom_component`/`…_material`
record it as `position` (0-based, per parent), written from the array index, and **every read
that includes a composition orders by it** (`MI_COMPOSITION_INCLUDE`, the standard BOM's
include, the export). Prisma guarantees no order for an `include` without an `orderBy`, so a new
read of a composition must add one. On the wire the order is plain array order.

**The propagators for an MI's composition edits are driven by this module's handler**, keyed by
the MI's id. `products` no longer drives them:

- **Reorder (issue #122):** `PrismaManufacturingInstructionsCompositionOrderPropagator`
  rewrites `standard_bom_component.position` of every standard BOM of the MI, matched by
  `component_id`.
- **Add, replace or remove (issues #136, #147):**
  `PrismaManufacturingInstructionsCompositionChangePropagator` runs the framework's
  `planCompositionChange` per standard BOM. It inserts added lines with that standard BOM's
  weight (a component it lacks as a new component row), swaps replaced ids and names in place
  (weights kept), lays every line out in the corrected order and, last, deletes the removed rows
  (a component's materials by the cascade) — a standard BOM mirrors its MI. A line removed and
  added again keeps its row and takes the weight given for it.

Both write only `standard_bom_component`/`standard_bom_material` rows, so `standard_bom.updated_at`
stays. There is no event and no audit entry of a standard BOM's. `boms`' propagators carry the
same edits into the daily BOMs.

## Queries `boms` reads through the `QueryBus`

Each is pinned by its own dependency-cruiser carve-out on the `boms` side:

- `GetManufacturingInstructionByMiCodeQuery(miCode, forShare = false)` →
  `ManufacturingInstructionReadModel`. `BomCompositionFactory` clones a daily BOM's composition
  from it and pins to its `currentStandardBomId`; `ManufacturingInstructionLookup` names the MIs
  an order assigns. Both ask `forShare = true`, inside the unit of work that saves, so the MI's
  row is held `FOR SHARE` until it commits. Throws `EntityNotFound` with the code. The MI code is
  a plain string (`boms` may not import `MiCode`), normalised here.
- `GetStandardBomDetailQuery(standardBomId)` → `StandardBomDetail` (`manufacturingInstructionId`,
  components with weights, `totalWeight`). It is behind `boms`' `StandardWeights`, the standard
  side of every comparison (dashboard, preview, export).

Changing either read model changes `boms`.

## Reporting

`POST /standard-boms/report`, its filter options and the export go through
`StandardBomReportRepository` (`application/service/`), a read-model port implemented by
`PrismaStandardBomReportRepository`. It queries `standard_bom*` and `manufacturing_instruction`
directly for a projected shape and never loads an aggregate.

- `page` is **1-based** (`@IsPositive()`; `skip = (page - 1) * pageSize`).
- Filters `activeStatuses`, `productNames`, `componentNames`, `miCodes` follow the reporting
  rule: absent is unfiltered, `[]` matches nothing. `activeStatuses` can't use Prisma's `in` on a
  boolean: `[]` matches nothing, one value is an equality, both add no condition.
- Rows sort by MI code, then in registration order, **oldest first** («به ترتیب ثبت»). With
  `sortBy: 'productName'` they sort by product name, then the same key. `sortDir: 'desc'` is the
  ascending order **fully reversed**, ties included (MI code and registration order descend too).
  The export follows the report's order.
- Each row carries `isCurrent`. The standard-BOM report, filter options and export have **no**
  product code column.

**The Excel export is rendered here, not by the client.** `POST /standard-boms/report/export`
answers with the `.xlsx` file itself, mirroring `boms`' export: the handler returns
`StandardBomExportResult`, and the controller shapes it with `buildStandardBomExportGrid`
(`infrastructure/spreadsheet/standard-bom-export-grid.ts`) and renders it with the framework's
spreadsheet helpers. The request takes `format` (`perMaterial` | `perBom`) and no time zone.
Both formats write «جاری» (`isCurrent`) right before «فعال» (`active`), each as بله/خیر. A
missing description is `-`, and the file is named `گزارش-آنالیز-های-استاندارد.xlsx`.

## The migrations (ADR 0011)

Three, in order. Each was written and reviewed for this module and is never edited once it has
run anywhere.

1. **`…_manufacturing_instruction_schema`** (additive): it creates the three
   `manufacturing_instruction*` tables, adds `standard_bom.manufacturing_instruction_id` and
   `registration_sequence` (`SERIAL`), adds `bom.manufacturing_instruction_id` and makes
   `bom.standard_bom_id` nullable (the pin), and adds
   `bom_order_mi_code.manufacturing_instruction_id`.
2. **`…_manufacturing_instruction_carry_over`**: one idempotent `DO` block, so a stop rolls back
   everything. It gives each standard BOM an MI of its own (its MI code with English digits, its
   standard length, product snapshot and composition), points the standard BOM at it, and moves
   order lines and daily BOMs to the MI of their standard BOM, which stays the daily BOM's pin.
   A daily BOM or order line whose standard BOM was deleted (before issue #94) is attached by its
   MI code, compared after digit normalisation, and the daily BOM is pinned to that standard BOM.
   It writes no audit entry and leaves every `updated_at` as it was. **Before anything is
   written, it stops with `RAISE EXCEPTION`, naming the rows for a fix by hand, at:**
   - two standard BOMs whose MI codes are equal only after digit normalisation;
   - daily BOMs, and order lines, whose standard BOM is gone and whose MI code no standard BOM
     carries;
   - orders that would assign one MI twice, which the cleanup's unique index would otherwise
     refuse unnamed;
   - standard BOMs whose product, component or material no longer exists, which would become
     MIs naming nothing.
3. **`…_manufacturing_instruction_cleanup`**: drops the columns the carry-over moved
   (`standard_bom.mi_code`, `standard_length`, `product_*`, `legacy_brand`,
   `bom_order_mi_code.standard_bom_id`), drops `product_component`/`product_material`, makes the
   new MI columns `NOT NULL`, renames `bom.standard_bom_mi_code` to `mi_code` (hand-amended from
   Prisma's drop-and-add, which would have lost the data) and adds unique
   `(order_id, manufacturing_instruction_id)`.

`test/integration/manufacturing-instruction-carry-over.int-spec.ts` replays the migrations up to
the schema one into a scratch Postgres schema inside a transaction it rolls back, then runs the
carry-over against seeded legacy rows. It covers each case above.
