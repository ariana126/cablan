# Audit Logging (`src/modules/audit-logging/`)

A system-wide audit trail ("گزارش رویدادهای سیستم") of every mutating event across the other
modules — `identity`, `products`, `manufacturing-instructions`, `boms`, `maintenance`, `finance` — viewable only by
`Role.SystemAdmin` and `Role.FactoryManager` (issue #130; read-only, like everything here), finance's
`Proforma` entries by the System Admin alone (see [Who sees what](#who-sees-what)). Unlike every other module, this one has **no aggregate and no write model of
its own**: it is a pure CQRS read-side projector, following the same vertical-slice layout as the
rest (`backend/CLAUDE.md`'s "Architecture" section) minus the `domain/` layer, which this module has
no need for.

## Why there's no `domain/` layer here

Every other module's `domain/` holds an aggregate, its value objects, and the domain events it
emits. This module emits none of its own — it only *subscribes* to events the other five already
emit — and it enforces no business invariant of its own that would need an aggregate to protect. The
one thing that would normally live in `domain/service/` (a repository port) instead lives in
`application/service/audit-log.repository.ts`, matching `handbook:oop-guideline`'s "Read Models and
Layers" section: a *read-model* repository interface belongs in the application layer, not the
domain layer — the same place `boms`' own `BomReportRepository` lives, for the same reason (see
`boms/CLAUDE.md`).

## The one legitimate cross-module dependency: knowing another module's event shape

`application/event-handlers/**` — one `@DomainEventHandler` class per subscribed domain event, grouped
into one directory per source module — import exactly one `domain/events/*.ts` class from one of the
five source modules each. `.dependency-cruiser.cjs`'s `modules-isolated` rule forbids this in general;
`audit-logging-event-handlers-reuse-is-narrow` carves out exactly this directory, and pins it to
importing only `domain/events/*.ts` files — no aggregates, no repositories, no application code, no
read models — from `identity`, `products`, `manufacturing-instructions`, `boms`, `maintenance` and `finance`
(finance area 1; ADR 0012's isolation rules concern production and maintenance only). Material and component events
come from `products` (they were separate modules until ADR 0009), so their handlers live in
`application/event-handlers/products/`.
This is the same category of justified exception as the cross-module reuse carve-outs
(`MiCompositionFactory`, `BomCompositionFactory`, `StandardBomWeights`,
`ManufacturingInstructionLookup`) already documented in those modules' own `CLAUDE.md`s: a module
occasionally has a real reason to know a fixed, narrow slice of another module's shape, and the rule
says so explicitly rather than leaving it as an unenforced convention.

Every handler is a thin one-liner: map the event's fields onto
`AuditLogProjector.project(recordType, recordId, action, changes?, subject?)` and return. The actual logic —
resolving the actor, writing the row — lives in one place, `AuditLogProjector`
(`application/service/audit-log-projector.service.ts`), which is what's actually unit-tested
heavily; each handler's own spec (grouped one file per source module, e.g.
`application/event-handlers/identity/identity-audit.handlers.spec.ts`) only proves the field mapping
is correct, using a fake projector.

## Which events are wired up, and what each maps to

`recordType` is one of `User | Product | Component | Material | ManufacturingInstruction |
StandardBom | Bom | Order | MaterialImport | Equipment | MaintenanceActivity | PmPlanItem |
MaintenanceExecution | QcActivity | QcExecution | ProductFolder | ProductFamily |
ProductAttribute | TemporaryProductRegistration`; `action` is one of
`Registered | Edited | Deleted | Approved | Rejected | ReturnedToPending | ApprovalRevoked |
Imported | Reverted | Retired | Deactivated | Reactivated | Moved | Activated |
RegisteredTemporarily`. There is no separate action for a components-update.
`Approved`…`ApprovalRevoked` exist for daily BOMs only, `Imported`/`Reverted` for material imports
only, `Retired` and `Reactivated` (issue #110) for equipment only, `Deactivated` for PM plan items and the switch of temporary products, `Activated` for that switch only and `RegisteredTemporarily` for products only (issue #152), and `Moved` for product folders and products only — **no longer written** since issue #149, kept because older entries carry it. Both are application enums over plain `String` columns, so a new value needs no
migration.

**Trap: a new record type or action needs a label on the frontend too.** The frontend's audit log
labels translate each `recordType` and `action` into Persian, keyed by these exact strings; a value
added here and not there shows raw (or blank) in the audit log, and no backend check notices. The
latest are `TemporaryProductRegistration`, `Activated` and `RegisteredTemporarily` (issue #152).
`ApprovalRevoked` is **no longer written** (daily BOMs lost "revoke approval" in issue #61); it
stays in the enum because older entries carry it and the list must still read and filter them. Every
mutating event across the five source modules maps to exactly one `(recordType, action)` pair:

| Source event | recordType | action | changes |
|---|---|---|---|
| `UserRegistered` | User | Registered | `name`, `username`, `role` — **never** the password or its hash |
| `UserDeleted` | User | Deleted | `name`, `username`, `role` as they stood |
| `UserEdited` | User | Edited | the event's own `changes` (one line per field that really changed) |
| `ProductRegistered` / `ProductDeleted` | Product | Registered / Deleted | `name` and `fullName` (both the full name), `code`, `fullCode`; a code a product stored before the tree lacks is left out. No `component` lines since ADR 0011; older entries keep theirs |
| `ComponentRegistered` / `ComponentDeleted` | Component | Registered / Deleted | `name` |
| `MaterialRegistered` / `MaterialDeleted` | Material | Registered / Deleted | `name`, `code` |
| `Product/ComponentRenamed` | Product/Component | Edited | a component's one `name` line; a product's `name` (its full name), `code` and/or `naming` line, one per field that really changed — `naming` in the reader's words (`PRODUCT_NAMING_LABELS`), never the stored value |
| `ProductFullNameChanged` | Product | Edited | `fullName` and/or `fullCode`, one line per field that changed — its family, a value or a folder's code changed above it; one entry per product, in that change's transaction, after the entry of the record changed |
| `TemporaryProductRegistered` | Product | RegisteredTemporarily | the lines of `ProductRegistered`; an action of its own, so the list tells the two apart (issue #152) |
| `TemporaryProductRegistrationEnabled` / `TemporaryProductRegistrationDisabled` | TemporaryProductRegistration | Activated / Deactivated | none, on purpose: the action says it all. `recordId` is the fixed `temporary-product-registration`, not a uuid |
| `ProductFolderEdited` | ProductFolder | Edited | one `code` line. Folders made or removed with their products write no entry |
| `ProductAttributeRegistered` / `ProductAttributeDeleted` | ProductAttribute | Registered / Deleted | `name`; a deletion also `values`, joined by `، ` |
| `ProductAttributeRenamed` | ProductAttribute | Edited | one `name` line |
| `ProductAttributeValueAdded` / `…ValueRenamed` / `…ValueRemoved` | ProductAttribute | Edited | one `value:<attribute name>` line: `''` → name, old → new, name → `''` |
| `ProductFamilyRegistered` / `ProductFamilyDeleted` | ProductFamily | Registered / Deleted | `name`, `treeOrder` and, on registration, `nameOrder` (attribute names joined by `، `) |
| `ProductFamilyEdited` | ProductFamily | Edited | a `name`, `treeOrder` and/or `nameOrder` line, one per field that changed |
| `ProductFamilyAttributeAdded` / `ProductFamilyAttributeRemoved` | ProductFamily | Edited | one `treeOrder` line |
| `ProductFamilyAllowedValuesChanged` | ProductFamily | Edited | `allowedValues:<attribute>` for the default list, `allowedValues:<attribute>:<branch joined by " › ">` for one branch, then one line per branch list dropped with it. Values joined by `، `, one hidden from names followed by `(بدون نمایش در نام)`; «هیچ‌کدام» is a list of no values, `''` no list of its own |
| `MaterialEdited` | Material | Edited | the event's own `changes` — a `name` and/or `code` line, one per field that really changed |
| `ManufacturingInstructionRegistered` / `ManufacturingInstructionDeleted` | ManufacturingInstruction | Registered / Deleted | `miCode`, `productName`, `standardLength`, then one `component` line per component (materials without weights) |
| `ManufacturingInstructionEdited` | ManufacturingInstruction | Edited | the event's own `changes` — `miCode`, `standardLength`, `productName`, and a reordering's one `componentOrder` line (the component names before and after, joined by `، `, issue #122) — then the composition lines of `compositionReplacementChanges()` when the edit replaced or corrected the composition (issue #136, e.g. `مغزی: مسی` → `مغزی: آلومینیوم`, an added component `''` → its line). One entry per edit; the standard and daily BOMs it was carried into record none |
| `StandardBomRegistered` / `StandardBomDeleted` | StandardBom | Registered / Deleted | `miCode`, `productName`, `standardLength` (its MI's, as the MI stands), `active`, `description`, then one `component` line per component with weights (a `brand` line, after `productName`, in entries written before issue #142) |
| `BomRegistered` / `BomDeleted` | Bom | Registered / Deleted | `orderNumber`, `trackingNumber`, `miCode` (its MI's), `productName`, `standardLength`, `description`, `registeredBy`, then one `component` line per component (a `brand` line, after `productName`, in entries written before issue #142) |
| `StandardBomEdited` / `BomEdited` | StandardBom / Bom | Edited | the event's own `changes`, then the composition lines when the same edit replaced the composition (see below — a weight-only change of either reads as `materialWeight:<component>:<material>` lines). Never review lines: an edit that sent a reviewed daily BOM back to pending is followed by its own `BomReturnedToPending` entry. Late pinning (ADR 0011) writes no entry |
| `BomApproved` / `BomRejected` / `BomReturnedToPending` | Bom | Approved / Rejected / ReturnedToPending | the event's own `changes`: `approvalStatus` (`pending` → `approved`/`rejected`, or back to `pending`), `reviewedBy` (`''` ↔ name), and `managementNote` only when it changed (an approval's note, a rejection's reason, or a reviewed BOM's note cleared on its return to pending). Subject: `trackingNumber` = the event's `trackingNumber` |
| `OrderDefined` / `OrderDeleted` | Order | Registered / Deleted | `orderNumber`, then one `miCode` line per assigned MI code, in assignment order (issue #101) |
| `OrderMiCodeAdded` | Order | Edited | one `miCode` line, `''` → the code |
| `OrderEdited` | Order | Edited | the event's own `changes`: `orderNumber` and/or `miCodes` (the codes before and after, `, `-joined). A System Admin's renumbering of an order in use is this entry alone — the daily BOMs whose `order_number` it rewrote record none. Its delete of an order in use writes a `Bom` `Deleted` entry per daily BOM, then the order's |
| `MaterialsImported` / `MaterialImportReverted` | MaterialImport | Imported / Reverted | one line per change of the import, in file order, built from the event's structured changes by `material-import-audit-lines.ts`: `importedMaterial:<code>` (`''` → name), `materialCode:<name>` (old → new code), `materialName:<code>` (old → new name). A `Reverted` entry repeats the import's lines with previous and new swapped. `recordId` is the import's id |

| `EquipmentRegistered` / `EquipmentRetired` | Equipment | Registered / Retired | `name` (a retirement reads like a deletion, `name` → `''`, under its own action since the record is kept) |
| `EquipmentRenamed` | Equipment | Edited | one `name` line |
| `EquipmentReactivated` | Equipment | Reactivated | `name` (`''` → name, read like a registration), then one `firstDueDate:<activity name>` line (`''` → ISO date) per row given a new first due date; a row continuing its calendar has none (issue #110) |
| `EquipmentDeleted` | Equipment | Deleted | `name` → `''` (the System Admin's deletion of retired equipment, issue #110) |
| `MaintenanceActivityRegistered` | MaintenanceActivity | Registered | `name`, `specialty` (`electrical`/`mechanical`) |
| `MaintenanceActivityEdited` | MaintenanceActivity | Edited | the event's own `changes` — a `name` and/or `specialty` line, one entry per edit (a first specialty reads from `''`). Subject: `name` = the activity's name, only when the name did not change |
| `MaintenanceActivitySpecialtyAssigned` | MaintenanceActivity | Edited | one `specialty` line, `''` → the specialty (the System Admin's one-time completion, one entry per activity). Subject: `name` = the activity's name |
| `PmPlanItemAdded` / `PmPlanItemDeactivated` | PmPlanItem | Registered / Deactivated | `equipment`, `activity`, `intervalDays`, `firstDueDate`; a deactivation only `equipment`, `activity`, read like a deletion (→ `''`) under its own action since the row is kept (issue #91; entries written before it are `Deleted`). `recordId` is the plan item's id, not the equipment's |
| `PmPlanItemIntervalChanged` | PmPlanItem | Edited | one `intervalDays` line. Subject: `pmPlanItem` = `<equipment>: <activity>` |
| `PmPlanItemDeleted` | PmPlanItem | Deleted | `equipment`, `activity` → `''` — an inactive row deleted with its executions (issue #110); those executions write no entry of their own |
| `MaintenanceExecutionRecorded` | MaintenanceExecution | Registered | `equipment`, `activity`, `dueDate`, `performedAt` (ISO instant), `performedBy`, `notes`, `operatingHours` (the last two only when given) |
| `MaintenanceExecutionDeleted` | MaintenanceExecution | Deleted | `equipment`, `activity`, `dueDate`, `performedBy` → `''` (issue #110: one entry per execution, deleting all of a row's included; deleting equipment or a row writes none per execution) |
| `QcActivityDefined` / `QcActivityDeleted` | QcActivity | Registered / Deleted | `name` (issue #119) |
| `QcActivityRenamed` | QcActivity | Edited | one `name` line — the System Admin's correction of one in use included |
| `QcActivityAssigned` / `QcActivityUnassigned` | **Equipment** | Edited | one `qcActivity` line, `''` → the activity's name or back (an assignment is the equipment's). Subject: `name` = the equipment's name |
| `QcExecutionRecorded` | QcExecution | Registered | `equipment`, `activity`, `performedAt` (ISO instant), `performedBy`, `trackingNumber`, `notes` (only when given) |
| `QcExecutionDeleted` | QcExecution | Deleted | `equipment`, `activity`, `performedAt`, `performedBy`, `trackingNumber` → `''` — one entry per record, those of deleted retired equipment included |
| `ProformaApproved` | Proforma | Approved | `status` (the Persian labels «در انتظار تأیید» / «تأییدشده» / «باطل» / «مختومه», before → after), then `approvalDate` `''` → the Jalali `yyyy/MM/dd` in Latin digits (`proforma-audit-lines.ts`). `recordId` is the sales data's reference. Subject: `proforma` = `<number> — <customer name>`, or the number alone with no customer |
| `ProformaSteppedBack` / `ProformaVoided` / `ProformaClosed` / `ProformaReopened` | Proforma | ReturnedToPending / Voided / Closed / Reopened | `status` as above, then `linkedProforma` when a replacement voided or closed it (area 7b), then `reason` `''` → the reason. Same subject (finance area 1) |
| `InvoiceTermsRegistered` / `InvoiceTermsChanged` | SalesInvoice | the same | `settlementTerms` before → after, then `reason` when given. Subject: `salesInvoice` = «فاکتور <number>», the reference when the sales data no longer holds it (finance area 3b) |
| `InvoiceTermsRemoved` | SalesInvoice | InvoiceTermsRemoved | `reason`. Same subject |
| `ReturnDecided` | CustomerAccount | ReturnDecided | `salesReturn` («مرجوعی 7811 فاکتور 10347», references when the numbers are unknown), then `obligations`, `credit` and `forecast` (amount and Jalali date) when there are any. Subject: `customerAccount` = `<name> (<detailCode>)` (finance area 7) |
| `ReturnDecisionUndone` | CustomerAccount | ReturnDecisionUndone | `salesReturn`, `reason`. Same subject |
| `ProformaLinked` | Proforma | LinkedAsReplacement / LinkedAsAddOn | `linkedProforma` (the old one's number), then `reason` when given. On the new pro-forma, the same `proforma` subject (finance area 7b) |
| `ProformaLinkRemoved` | Proforma | LinkRemoved | `linkedProforma`, `reason`. Either number is the reference once the sales data no longer holds it |
| `ProformaMoneyFreed` | CustomerAccount | ProformaMoneyFreed | `proforma`, then `credit` and `released` when there are any, then `reason`. Subject: `customerAccount` |
| `ReleaseUndone` | CustomerAccount | ReleaseUndone | `proforma`, `released`, `reason`. Same subject |

Only the `Bom` review rows, `PmPlanItemIntervalChanged`, `MaintenanceActivitySpecialtyAssigned`, a
`MaintenanceActivityEdited` that kept the name and `QcActivityAssigned`/`QcActivityUnassigned` set a
[subject](#an-entrys-subject); every other handler passes none.

**A correction of a record in use is its ordinary `Edited` entry** (issue #110). When the System
Admin corrects a material's name/code, a component's, a product's, an equipment's or an activity's
name with `applyToRelatedRecords`, an MI's standard length or composition with it, or a standard
BOM in use (issue #126, no flag), the record's own
`*Edited`/`*Renamed` event is the only one: the
snapshots the propagators rewrite record no event, and earlier entries keep the names they were
written with.

**An activity edit is one entry** (issue #108). `MaintenanceActivity.edit()` records a single
`MaintenanceActivityEdited` for a rename, a specialty change or both. It replaced
`MaintenanceActivityRenamed`, whose entries (one `name` line, no subject) read the same and were
not backfilled.

**A material import is one entry, never one per material** (issue #74). The materials an import
or its reversion touches record `MaterialRegisteredByImport`, `MaterialRevisedByImport`,
`MaterialWithdrawnByImport` and `MaterialRestoredBeforeImport` instead of their ordinary events,
and this module deliberately subscribes to **none** of the four — `event-handlers/index.spec.ts`
pins that. The line builder sits in `event-handlers/products/` rather than `application/service/`
because it reads `products`' event snapshot type, which only that directory may import.

**An edit of a reviewed BOM is two entries.** `Bom.edit()` records `BomEdited`, then
`BomReturnedToPending`, and both project in the edit's one transaction with the editor as actor: an
`Edited` entry with only the edit's own lines, then a `ReturnedToPending` entry. Older entries keep
what they were written with: before issue #61 that pair was `Edited` + `ApprovalRevoked` with
`approvedBy` lines and the status `unapproved`; before issue #58 the
`approvalStatus`/`approvedBy` lines rode at the end of the `Edited` entry. None was backfilled.

`UserPasswordChanged` is deliberately **not** wired up: it is not among the tracked actions, and a
password change carries no field a client is entitled to see. Before ADR 0011 a product's own
composition changes (`ProductComponentsUpdated`, `ProductComponentsReordered`,
`ProductCompositionCorrected`) were events of `products`; those events are gone with the
composition, and entries written by them keep the lines they were written with.

**One update, one entry.** Each aggregate's `edit()` computes the diff itself, while old values are
still on hand, and records a single `*Edited` event carrying only the fields that actually changed.
A field resent unchanged is never a change, and an edit that changes nothing records no event, so
no entry is written. `MaterialEdited` replaced the old `MaterialRenamed` when materials gained a
`code` (now required and unique), so a single edit changing name and code is one entry with two
lines.

## What an entry's changes contain

**Every entry carries details, but for one record type** — only the switch of temporary products
(issue #152) writes empty `changes`: its action is the whole change. Every other action uses
the one `{ field, previousValue, newValue }` line shape (the response's `subject`, beside the
lines, is [separate](#an-entrys-subject)):

- **Registered** — one line per field the record was registered with: `previousValue: ''`,
  `newValue: <value>`.
- **Deleted** — the same fields, as the record stood when deleted: `previousValue: <value>`,
  `newValue: ''`.
- **Edited** — the diff, as above.

The keys of a Registered/Deleted entry are the same ones that record's `Edited` entries already use
(`miCode`, `standardLength`, …), so a field reads the same whichever action it appears under.

To make that possible, every `*Registered`/`*Deleted` event carries a plain-data snapshot of its
aggregate — flat fields for `User`, `Material`, `Component`, `Product`; a `snapshot` object for
`ManufacturingInstruction`/`StandardBom`/`Bom`, typed in
`domain/events/manufacturing-instruction.snapshot.ts`, `standard-bom.snapshot.ts` and
`bom.snapshot.ts`. Those snapshot files sit
under `domain/events/`, so the handlers still import nothing from the source modules but
`domain/events/*.ts` and the `audit-logging-event-handlers-reuse-is-narrow` carve-out is unchanged.
Internal ids (`productId`, `manufacturingInstructionId`, `standardBomId`) travel in the snapshots
but are not projected — the
`productName`/`miCode` beside them is what a reader can use.

`application/service/audit-snapshot.ts` is the one place a snapshot becomes lines, so the rendering
is identical across every record type:

- **Values are strings**: a number in its decimal form (`305.5`), a boolean as `'true'`/`'false'`
  (as `StandardBomEdited` already renders `active`), a role as its enum value (`system_admin`, …).
- **A field with no value** (`null`, `undefined`, `''` — a BOM without a description) is **left out**, not shown as an empty-to-empty line.
- **Fields come first, in a fixed order, then the composition.**

**Compositions** are rendered as one line per component, field key `component`, in composition
order:

```
<component>: <material>، <material>                      (MI — materials carry no weight)
<component>: <material> (<grams> گرم)، <material> (<grams> گرم)   (standard BOM, BOM)
```

e.g. `Core: Copper (12.5 گرم)، PVC (3 گرم)` — materials joined by the Persian comma `، `, weights in
grams with the Persian unit. A daily-BOM line never weighed (`weightInGrams: null`, issue #136)
reads `قلع (ثبت نشده)`, and as `''` in a `materialWeight:` line. Every component line has at least one material (each module's
component-line value object enforces it), so a line is never a bare name.

**An edit that replaces a composition.** `ManufacturingInstructionEdited`, `StandardBomEdited` and
`BomEdited` carry
`replacedComposition: { previous, current } | null` (formerly a bare `componentsReplaced` boolean,
which produced entries with empty `changes` when nothing else differed).
`compositionReplacementChanges()` turns it into `component` lines appended after the field changes:
components are paired by name (the n-th "Core" before with the n-th "Core" after); a changed one
reads before → after, a removed one before → `''`, an added one `''` → after, an unchanged one is
left out. The aggregate reports a replacement whenever line identity or order differs, so a
composition merely **reordered** has no name/content difference — in that case every position is
listed before → after instead, which is what guarantees the entry is never empty.

**A weight-only edit of a daily or standard BOM reads per material.** `BomEditedAuditHandler`
and `StandardBomEditedAuditHandler` first ask
`materialWeightChanges()` (`audit-snapshot.ts`): when the composition before and after holds the
same components with the same materials in the same order and only weights moved, the edit is one
line per changed material — field `materialWeight:<component>:<material>`, previous/new the two
weights as numbers in text (`3` → `2`), in composition order. Anything else (a line added,
removed, swapped or reordered, or no weight moved) returns `null` and falls back to the
`component` lines above. Standard-BOM edits read this way since issue #126 — the System Admin's
correction of a standard BOM in use changes its weights, never its components or materials;
standard-BOM entries written before keep their `component` lines.

**Line order is stored.** `audit_log_entry_change.position` (migration
`20261010115910_add_audit_change_position`) is the line's 0-based index within its entry, written by
`PrismaAuditLogRepository.record()` and used to order `findChangesByEntryId()`. Change rows have
random UUID ids and no timestamp, so without it a registration's lines would read back in whatever
order Postgres returns them.

**Old rows are not backfilled.** Entries written before this change keep the details they were
written with: `Registered`/`Deleted` entries (and components-only edits) from then still resolve to
`changes: []`, and their change rows all read `position = 0` (the column's default), so they keep
the unordered read-back they always had.

## An entry's subject

An entry may carry a **subject** — `{ field, value }`, the reference a reader identifies the
record by (`trackingNumber` / `TRK-3005`). It is not a change line: the details view asserts its
change table as "what changed", and a tracking number that did not change is not a change. Kept
generic so the log stays record-type-agnostic. Only a daily BOM's review entries set one
(`Approved`, `Rejected`, `ReturnedToPending`, and the retired `ApprovalRevoked`), and so does a PM
plan item's interval change (`pmPlanItem` / `<equipment>: <activity>`) and a maintenance activity's
specialty-only edit or completion (`name` / the activity's name), since a lone `specialty` line
would not say which activity it was, and an equipment's QC assignment or unassignment (`name` / the
equipment's name, issue #119), since a lone `qcActivity` line would not say which equipment.

- Port: `AuditSubject` on `RecordAuditLogEntryInput.subject` (`null` when absent);
  `findChangesByEntryId()` returns `{ changes, subject }`.
- Storage: nullable `audit_log_entry.subject_field`/`subject_value` (migration
  `20261022094123_add_audit_subject_and_sequence`). Both or neither; earlier rows have neither.
- HTTP: `GET /audit-log/:id/changes` answers `{ changes: [...], subject: { field, value } | null }`
  (read models `AuditLogChanges`, `AuditLogSubject`).

## Same-instant entries: the `sequence` tie-breaker

The list sorts `occurredAt desc, sequence desc`. `audit_log_entry.sequence` is a Postgres `SERIAL`
(`@default(autoincrement())`, added by the same migration, which numbered existing rows), so it
follows insertion order even inside one transaction. It exists because one command can write two
entries at the same `occurredAt` — an edit and the return to pending it caused, always under the
test stack's pinned `TunableClock` — and the return to pending must list as the newer one
deterministically. The `occurredAt` index is `(occurred_at, sequence)` to match.
`bom-approval.int-spec.ts` pins the order against a real database. `InMemoryAuditLogRepository`
mirrors it (same-instant entries newest-recorded first).

## Resolving "who did this": `ActorContext`, not a controller parameter

A domain event carries no actor, and none of the source modules' events were changed to add one.
`AuditLogProjector` instead reads `ActorContext.currentUserId()` (`@framework/domain`) at projection
time. That works because the projection runs later in the same request, inside the command's own
write transaction, so it is still in the async context `ActorContextMiddleware` set up from the
bearer token. The middleware, its port and the module-scope `AsyncLocalStorage` it depends on — the
fix for a bug that once left `audit_log_entry` silently empty — are in `src/framework/CLAUDE.md`.

The projector then resolves the actor's *display name* through `DisplayNameProvider` (the port
`boms` uses for `registeredBy`) and stores it as a denormalized `actorName` on the entry — never a
live join into `identity`, so a later rename or deletion of the user never rewrites history.

## The transactional contract: no change without its entry, no entry without its change

An audit entry is written **in the same Postgres transaction** as the change it describes
(ADR 0007; the mechanics are `backend/CLAUDE.md`'s "Writes, transactions and domain events"). Every
handler here is a `@DomainEventHandler`, so `AuditLogProjector.project()` runs inside the
repository's `withTransaction()`; `PrismaAuditLogRepository.record()` and the actor-name lookup both
run on `txHost.tx`, while the read side (`search`, `filterOptions`, `findChangesByEntryId`) stays on
`PrismaService`.

A failure anywhere in the projection is therefore the command's failure: the transaction rolls
back with the aggregate's rows, and the client sees:

- **Writing `audit_log_entry`/`audit_log_entry_change` throws** — a 500 (no mapper matches a
  database error). Integration case "rolls back the change when its audit entry cannot be written".
- **Resolving the actor's display name throws** — `IdentityDisplayNameProvider.getName` calls
  `UserRepository.get`, whose `EntityNotFound` maps to a **404 `entity-not-found`**, not a 500.
  Reached only when the user's row is gone entirely: users are soft-deleted and `get` doesn't
  filter on `isDeleted`, so a "deleted" user still resolves and the change commits. Integration
  case "rolls back the change when the actor no longer exists".

The projector has no `try`/`catch`; don't add one back. We prefer "the change didn't happen" to
"the change happened without a record".

The one case skipped rather than failed is **no actor in context**: system actions with no human
behind them — `DefaultAdminSeeder` at boot and after the test stack's truncate. The projector logs a
warning and returns, and the change commits without an entry.

`test/integration/transactional-audit-trail.int-spec.ts` proves all of this against a real
Postgres (`make run-integration-tests`).

## The list query's day-boundary `to` filter

`POST /audit-log`'s `to` filter is documented as inclusive of the **entire calendar day** it names,
not merely up to that exact instant — an event at `10:00` must still match a `to` of `00:00` the same
day. `endOfCalendarDayExclusive()`, a function exported from `list-audit-log.handler.ts` and applied
by `ListAuditLogHandler`, is the one place this is computed: it takes
`to`'s UTC calendar date (discarding whatever time-of-day was given) and returns the *next* day's UTC
midnight, which `AuditLogRepository.search()`/`PrismaAuditLogRepository` then use as an **exclusive**
upper bound (`occurredAt < to`). `from`, by contrast, stays a plain inclusive lower bound
(`occurredAt >= from`) — only `to` gets the calendar-day treatment, matching the acceptance
scenario's own asymmetry.

## Excel-style filters

Mirrors `boms`' report. `POST /audit-log` takes `{ page, pageSize, filters? }` with
`filters.actors`, `filters.recordTypes` and `filters.actions` as multi-value arrays (absent =
unfiltered, `[]` = match nothing; `in: [...]` in Prisma) plus a single free-text `filters.recordId`
and the `from`/`to` range. `GET /audit-log/filter-options` (`AuditLogFilterOptionsHandler` →
`AuditLogRepository.filterOptions()`) returns the unfiltered distinct `{ actors, recordTypes,
actions }`, sorted ascending, to populate those lists. There is no flat `actorName` any more.

## Who sees what

`recordTypesHiddenFrom(role)` (`application/service/audit-visibility.ts`) names the record types a
reader may not see: `Proforma`, `CustomerAccount` and `SalesInvoice` (finance) for every role but the System Admin — the Factory
Manager reads everything else. The controller looks the reader's current role up through
`UserRoleProvider` (as `RolesGuard` does, never from the token) and hands it to each query:
`ListAuditLogQuery` passes the hidden types as `filters.excludedRecordTypes` (`notIn`, whatever
`recordTypes` asks for — so neither the page nor `total` counts them),
`AuditLogFilterOptionsQuery` to `filterOptions(excluded)` (all three distinct lists, so an actor or
action found only on hidden entries is left out too), and `GetAuditLogChangesQuery` answers a hidden
entry's details as 404, like one that does not exist. A query built with no role hides them too.

## Legacy entries on the test stack (issue #142)

Since a standard BOM lost its brand, no edit writes a `brand` line, yet older entries carry them
and must still read. `AuditLoggingTestingModule` (`infrastructure/testing/`, mounted by
`AppModule` at `NODE_ENV === 'test'` only; no sign-in, `@SkipThrottle()`) stages such an entry:
`POST /api/testing/audit-log/legacy-entries` — `{ occurredAt, actorUsername, recordType, recordId,
action, changes: [{ field, previousValue, newValue }] }` (`LegacyAuditEntryDto`, the two enums
validated) → **201 `{ id }`**. The actor is the (not deleted) user the username names — its id,
and its name resolved through `DisplayNameProvider` as the projector does; an unknown username is
a 404. The entry is written as `PrismaAuditLogRepository.record()` writes one: lines in the order
given as their `position`, no subject. The username lookup reads `app_user` directly, test-harness
plumbing `identity` offers no port for. `test/integration/audit-log-legacy-entries.int-spec.ts`
reads it back through the list and the details.

## The list query never fetches change rows

`AuditLogEntry`/`AuditLogEntryChange` are two separate Prisma models specifically so the list query
(`ListAuditLogHandler` → `AuditLogRepository.search()`) never joins or selects change rows — viewing
one entry's field-level changes is a *separate* request (`GET /audit-log/:id/changes` →
`GetAuditLogChangesHandler` → `AuditLogRepository.findChangesByEntryId()`). A client paging through
the list never pays for change data it isn't displaying.
