# Products (`src/modules/products/`)

Raw materials, components and products: the catalog a bill of materials is built from. A
material and a component are each a standalone, named record. A product belongs to a product family
and has a value for each of its attributes; its place in the product tree follows from them (issue
#149). **It holds no composition** (ADR 0011): what it is made of is its MIs'
(`manufacturing-instructions`), one product possibly made by several. Follows the vertical-slice
layout described in `backend/CLAUDE.md`'s "Architecture" section.

## One module, several concepts

`materials` and `components` were modules of their own until ADR 0009
(`docs/adrs/0009-module-structure.md`) merged them into this one, so that the strongest coupling in
the definitions — a product is only valid if its components and materials exist — sits inside one
boundary. The tree stays flat and layered: one `domain/`, one `application/` and one
`infrastructure/`. Each concept is recognisable by its own folders and file prefixes inside each
layer:
- `material.aggregate.ts` / `component.aggregate.ts` / `product.aggregate.ts`
- `commands/register-material/` / `commands/register-component/` / `commands/register-product/`
- `controllers/material/` / `controllers/component/` / `controllers/product/`

Product families, attributes and folders (`product-family`, `product-attribute`, `product-folder`)
are laid out the same way.

A new file for one concept follows the same prefixing, rather than going into a per-concept
sub-directory. ADR 0009's Consequences ask for materials and components to "stay as their own
component directories"; its Notes record that the merge applied that as folders and prefixes within
each layer, not as per-concept sub-trees. Follow the code and the Notes.

What the merge deliberately left alone, because a client or a stored row can observe it:
- the routes `/materials`, `/components` and `/products`, and their Swagger tags;
- every controller and DTO class name, since they are OpenAPI operationIds and schema names;
- the problem types;
- the tables;
- the domain events;
- the audit `recordType` values `'Material'` and `'Component'`.

`infrastructure/http/controllers/index.ts` lists the controllers as materials, components,
products, the material import, product folders, product attributes, product families, the switch
of temporary products, then temporary products. That
order is load-bearing: it is the order their routes and DTO schemas appear in `docs/openapi.json`.
Add a new one last.

**The three list reads** (`GET /materials`, `GET /components`, `GET /products`) are
`@Roles(...PRODUCTION_ROLES)`, the four production roles and the factory manager from
`@framework/domain`, not
`JwtAuthGuard` alone. They are open to every production role and closed to the maintenance roles
(issue #69).

## Materials and components

- **Names are unique**, compared exactly and case-sensitively, so "Steel Rod" and "steel rod" are
  two materials. Registering or renaming onto a taken name throws `MaterialNameAlreadyExists`/
  `ComponentNameAlreadyExists`, a 409 carrying `name`. The `name` columns are `@unique` as a
  backstop.
- **A material's code is required and unique** (`MaterialCode`), like its name. It is trimmed
  (the DTOs trim too, so a whitespace-only code is a 400 validation error on `code`) and compared
  exactly. Registering a taken code, or editing a material onto another material's code, throws
  `MaterialCodeAlreadyExists`, a 409 carrying `code`; keeping a material's own code is fine. The
  handlers check through `MaterialRepository.findByCode`; the `code` column is `@unique` as a
  backstop, and `PrismaMaterialRepository.save()` translates that index's P2002 into the same
  exception, so a race past the pre-check is still a 409, not a 500 (pinned by
  `test/integration/material-code-uniqueness.int-spec.ts`). Under the `PrismaPg` driver adapter
  P2002 names its columns at `meta.driverAdapterError.cause.constraint.fields`, not `meta.target`.
  A `PATCH /materials/:id` must send both `name` and `code`.
- **Digits are normalised in every name and code.** `MaterialCode`, `MaterialName`,
  `ComponentName`, `ProductName` and `TreeNodeName` (families, attributes, values) apply `toAsciiDigits` (`@framework/domain`) in `fromString`, so
  Persian/Arabic-Indic digits are stored as English ones and «۱۲۳۴» is the same code or name as
  «1234» — a duplicate (the 409s above). "Compared exactly" means after that; nothing else (case, inner spaces) is folded.
- **Trap: rows the `normalise_persian_digits` migration skipped.** That migration rewrote stored
  digits once: unconditionally for `product.name` (not unique) and the composition copies in
  `product_component`/`product_material` (tables ADR 0011's cleanup dropped), but for `material.code`, `material.name` and
  `component.name` only where the English form collided with no other row — a colliding row kept
  its Persian digits and was named in a `NOTICE`. Such a row can't be found by its stored value (the
  lookup is normalised), and saving it would hit the unique index. It needs resolving by hand.
- **Deletes are hard deletes**, for products too. `MaterialRepository.delete`,
  `ComponentRepository.delete` and `ProductRepository.delete` remove the row outright; nothing is
  kept behind a flag.
- **A referenced record is locked (issue #94).** A material or component that an MI, a standard
  BOM or a daily BOM uses, and a product an MI makes (kind `manufacturing-instruction`), can be
  neither edited nor deleted — 409 `record-has-dependents` — but for the System Admin's
  corrections below. Nothing in this module references a material, a component or a product, so it
  has no probe for them: the answers come from `manufacturing-instructions` and `boms` (see
  `src/framework/CLAUDE.md`). Its own two probes are for folders and for families, attributes and
  values (below). Each handler calls
  `RecordDependencies.assertNoDependents()` or `editRecordInUse()` right after loading the record.
  A material **import** obeys the same lock (see `material-in-use` below), asking through the
  `MaterialUsage` port (`DependentsMaterialUsage`); only the import **reversion** keeps its own
  rules.
- **The System Admin's correction (issue #110).** `PATCH /materials/:id`, `/components/:id` and
  `/products/:id` take `applyToRelatedRecords?: boolean`. For a System Admin (the controller
  resolves it per request with the framework's `ApplyToRelatedRecordsResolver`) whose edit changes
  only correctable fields, the lock does not apply: a material's name **and** code, a component's
  name — each aggregate answers `changesOnlyCorrectableFields(...)` — and a product's name, naming
  and code, which are all its edit can change. Otherwise, or for anyone else, the same 409. The three
  handlers go through `RecordDependencies.editRecordInUse()` inside a `UnitOfWork`, so uniqueness
  is checked before anything is written and a clash changes nothing anywhere. This module keeps
  no snapshot of a name, so it has no `CorrectionPropagator`: `manufacturing-instructions` (MIs,
  standard BOMs) and `boms` (daily BOMs, orders) rewrite theirs. No snapshot anywhere keeps a
  material's code, so a code correction changes only the material. The audit entry is the
  record's ordinary `MaterialEdited`/`ComponentRenamed`/`ProductRenamed`.

## A product has no composition (ADR 0011)

Design: `docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`. What a product
used to own moved to the MI, unchanged in behaviour:

- `components` is gone from `POST`/`PATCH /products` and from every product read; a body sending
  it (or `replacesId`/`standardWeights`) is a 400 like any unknown property.
- Issue #122's reorder and issue #136's System Admin composition correction are edits of an MI
  now, and `standard-weight-required` answers `PATCH /manufacturing-instructions/:id`. See
  `src/modules/manufacturing-instructions/CLAUDE.md`.
- `product_component`/`product_material` were dropped by the `manufacturing_instruction_cleanup`
  migration, after the carry-over had given each standard BOM an MI holding its composition.
- What remains here for the MI is the catalog itself (below).

## Product classification (issue #149)

Design: `docs/superpowers/specs/2026-12-15-product-classification-design.md`. People define
families, attributes and values; products and the folder tree follow from them.

- **`ProductAttribute`** («جنس هادی») holds its values («مس»), shared by every family using it.
- **`ProductFamily`** («کابل شبکه») holds one `ProductFamilyDefinition`: its name, its attributes
  in tree order and in name order, and the values it allows (`AllowedValues`).
- **`Product`** has a family and one value per attribute of it (`ProductClassification`), fixed
  at registration. Only adding an attribute to the family gives it another value.
  `classification()` is `null` for a carried-over or temporary product (below), and no route
  gives one a family.

### Names

`ProductFullName` is the stored full name with its `naming`:

- **`automatic`** (the default on `POST`): the family's name, then the values its branch shows
  (`showInName`), in name order, joined by a space. Sending a `name` too is a 400 on `name`.
- **`manual`**: typed whole; empty is a 400 on `name`. No classification change alters it, but
  its folders and full code still follow. A product without a family can only be manual (400 on
  `naming`).

`name` on the wire and in the table is what was typed: `''` when automatic, the full name when
manual. Full names are unique across all products.

### Allowed values

Each attribute has a default list (`branch: null`, «همه شاخه‌ها»), and may have a list for one
exact branch: the value ids chosen for every attribute before it, in tree order. A branch's own
list **replaces** the default there. An empty list allows nothing; `values: null` drops the
branch's own list, which is different.

- **Unreachable lists are dropped.** Disallowing a value takes the lists of the branches through
  it along. The event names them (`droppedLists`), so the audit entry shows them.
- **A value a product has can't leave its list**, for anyone, the System Admin included: 409
  `record-has-dependents`, `recordType` `ProductAttributeValue` (`SetAllowedValuesHandler`).
- **Adding an attribute** repeats every later branch list once per new value. Without values it
  can't go before an attribute with branch lists: 400 on `values`. Every product of the family
  needs an allowed value in `productValues` (409 `product-family-attribute-values-missing`).
- **Removing an attribute** (only from a family without products) merges the branches only it told
  apart, allowing what any of them allowed.

**Reordering the tree.** With default lists only, each list moves with its attribute. With any
branch list, the levels that change place are worked out again from the allowed combinations, so
exactly the same combinations stay allowed. That needs every branch to reach the last attribute:
otherwise 409 `product-family-structure-incomplete`, `branches` naming at most 10 dead ends. Over
`COMBINATION_LIMIT` (200,000) combinations is 409 `product-family-structure-too-large`.

### Routes and roles

| Route | Roles |
|---|---|
| `GET /product-families`, `/product-attributes`, `/product-folders`, `/products` | `PRODUCTION_ROLES` |
| Every write under `/product-families` and `/product-attributes` | System Admin, Factory Manager |
| `POST /products`, `PATCH`/`DELETE /products/:id` | System Admin, Management, Factory Manager |
| `PATCH /product-folders/:id` (`code` only) | System Admin |
| `GET /temporary-product-registration` | `PRODUCTION_ROLES` |
| `PUT /temporary-product-registration` | System Admin |
| `POST /temporary-products` | System Admin, Management, Factory Manager |

`src/route-roles.spec.ts` pins them. Nobody makes, names, moves or deletes a folder, and
`folderId` in a product's body is a 400 like any unknown property.

### Changing the classification: `ProductStructureChanges`

The one way a change reaches products: renaming a family or value, reordering, `showInName`,
adding an attribute. `ProductStructurePlan` (domain, pure) works the whole change out first, then
it is refused or applied whole. `carryOut()` refuses in this order:

1. an altered product is in use and the caller isn't the System Admin: `record-has-dependents`.
   `confirmed` grants nobody else anything;
2. two products would have one full name: `product-full-names-clash`;
3. the record's own new name is taken;
4. a folder would hold over 99: `product-tree-parent-full`;
5. it alters a product and `confirmed` is not true: `product-classification-change-unconfirmed`,
   listing each with its name, code and path before and after.

What the domain refuses about the request itself (a bad order, a dead end, a value not allowed)
comes before all five. A change altering no product needs no confirmation.

- Each altered product goes through `RecordDependencies.editRecordInUse()`, so the new full name
  and code reach every snapshot (MIs, daily BOMs, orders).
- **Trap: change nothing before `carryOut()`.** It must run under the exclusive structure lock, and
  the handler changes and saves its own records inside the `save` callback only.
- Renaming an **attribute** touches no product: its name is in no path or full name.
- `ProductClassificationDependentsProbe` answers what blocks a **removal**: a family's products,
  the families using an attribute, the products having a value. Whether a change alters a product
  in use is `carryOut()`'s question, not the probe's.

## The product tree

A folder (`ProductFolder`) exists exactly while a product is below it: the family's at the root,
then one per value in tree order, the product a leaf in the last. `ProductTree.placeFor()` finds or
makes them at registration; `pruneFrom()` removes the empty ones after a delete, upwards. Making or
removing a folder records no event.

- **Codes (issue #148).** Every node takes the smallest free `01`…`99` under its parent
  (`ProductTreePlacement.smallestFreeCode`), folders and products sharing the numbers. All taken is
  409 `product-tree-parent-full` (`folderId`, `null` for the root). `PATCH code` sets another free
  one (409 `product-tree-code-taken`); anything but two digits from 01 to 99, `null` included, is a
  400 on `code`. A product keeps its own code when its folders change; folders made by a reorder
  are coded anew.
- **The full code** is the path's codes and the product's own joined by `/`. `full_name` and
  `full_code` are stored on `product`, because other modules copy them.
- **Two ways into `TreeNodeCode`.** `fromString` is what a person may set; `fromStored` is
  rehydration, any text without `/`. A mapper using `fromString` would turn every read of a
  `TMP-<n>` product into a 500.
- **In use (issue #94).** A folder is in use while a product below it is
  (`ProductFolderDependentsProbe`, kind `product-in-use`). Only the System Admin corrects its code,
  with `applyToRelatedRecords`; each product below is then corrected as itself.

### Locks and deferred uniques

- **Structure lock first, before reading anything** (`ProductTreeLock`, Postgres advisory locks):
  exclusive for registering a temporary product and for its switch (so no number is given twice and
  none is registered after the switch-off), and for every write that makes or removes folders or
  touches the classification
  (registering and deleting a product, every family or attribute write, a folder's code); shared
  only for `PATCH /products/:id`, which then takes `lockParents` for the codes beside it.
- **Row locks against snapshots.** An MI copies the full name and code.
  `GetProductQuery(id, forSnapshot = true)` locks the product `FOR SHARE`; every edit, delete and
  classification change locks the products it alters `FOR UPDATE` (`lockForEdit`) **before** asking
  what references them. So a racing MI commits first and is seen, or waits and copies the result.
- **Uniques checked at commit** (`DEFERRABLE INITIALLY DEFERRED`): a product's `full_name` and
  `full_code`, and a folder's `(parent_id, name)` and `(parent_id, code)` (`NULLS NOT DISTINCT`).
  A reorder makes new folders while the old ones stand, and products may trade places. A clash
  therefore surfaces outside every repository: `deferredClashIn` recognises it and
  `ProductsExceptionMapper` answers the ordinary 409.
- **Trap: no unique sees a folder and a product sharing a code.** Only the locks prevent it, so
  read the siblings after taking them.
- **Trap: Prisma can't express these constraints.** It sees them as plain uniques, so
  `migrate dev` leaves them alone, but a draft touching one regenerates it in the plain form.
  Amend such a draft by hand before applying it.
- **The reads use one snapshot.** `GET /products`, `GET /product-families` and `GetProductQuery`
  join several records, so they run in `UnitOfWork.readOnSnapshot()`; otherwise a concurrent
  removal leaves an id without a name. `forSnapshot` must not: it reads after its lock.

### The carry-over

`product_classification_carry_over` put every existing product at the root: no family, manual, its
full name followed by ` *`, coded `TMP-<n>` in registration order. The MI, daily BOM and order
snapshots followed, and every folder was deleted. No event, audit entry or `updated_at` change.

- **Not idempotent:** each run adds another ` *` and takes every product's family away.
- A product stored before the tree had no full name: `name` stands in, and a namesake gets
  ` (TMP-<n>)` before the mark.
- **Trap: a deadlock with the old instance aborts a migration, and that blocks every later boot.**
  Both migrations take the structure lock first. The carry-over then locks every table it writes at
  once or not at all (`NOWAIT`, retried), since MI and daily-BOM edits lock rows in other orders.
- The carry-over swaps `product_naming_check`, so the old instance can register products by path
  until it commits. It is added `NOT VALID` and validated by a third migration, since a table with
  checks pending can't be altered in the same transaction.
- A folder an old instance makes after it, during a rollout, stays; nothing removes it.

**Test endpoints** (`ProductsTestingModule`, `NODE_ENV=test` only), writing rows past every rule:
`POST /testing/products/legacy-folders` `{ name, code, parentId? }`; `legacy-products`
`{ name, code?, folderId? }` (manual, no family, its full name the path's names and its own; without
a `code`, a row from before the tree); `classification-carry-over` re-runs the migration's own SQL
file.

**Pinned by** `test/integration/product-tree.int-spec.ts` (concurrency, atomicity, trading places),
`product-classification-carry-over.int-spec.ts` and `automatic-tree-codes.int-spec.ts` (each
migration in a scratch schema).

## Temporary products (issue #152)

Design: `docs/superpowers/specs/2026-12-16-temporary-product-registration-design.md`. Until the
classification is complete, a product whose family or values aren't defined yet can be registered by
its full name alone, while the System Admin allows it.

**A temporary product is what the carry-over made**: no family, manual naming, at the root, its full
name ending in ` *`, coded `TMP-<n>`. Nothing else marks it, so it is read, edited, deleted and used
like any other product. `Product.registerTemporary()` records `TemporaryProductRegistered`, not
`ProductRegistered`.

**The switch** is `TemporaryProductRegistration`, one aggregate for the whole system: `enabled` and
the last number issued, in the one row of `temporary_product_registration`. Without a row (a
truncated test stack) `current()` answers `initial()`: off, no number issued. Setting what it already
is succeeds and records nothing.

`POST /temporary-products` takes `{ name }` and answers what `POST /products` does. It refuses in
this order: 400 on `name`, 409 `temporary-product-registration-disabled`, 409
`product-full-name-taken` (with the star).

- **The star** (`TemporaryProductName`): the name is trimmed, one closing `*` and the space before
  it are dropped, then ` *` is added. «X», «X*» and «X *» are one name; «X * *» stays. Nothing but
  the star is an empty name.
- **Numbers are never given again.** The next is one above both the highest `TMP-<n>` a product or
  folder holds (`ProductTree.highestTemporaryNumber()`) and the last one issued, which is stored
  because the product having it may be deleted or coded anew.
- **The migration seeds that number** with the highest `TMP-<n>` held now or found in the audit
  log's `code` lines of products and folders. It reads all of it in one statement and takes no
  explicit lock, so an old instance still writing can't deadlock with it.
- **What counts as `TMP-<n>`**: one to nine digits, no leading zero (`TMP-B<n>` and `tmp-<n>` don't).
  `TreeNodeCode.temporaryNumber()` and the migration each hold the pattern. Nine digits fit the
  `INTEGER` column.
- **Trap: two similar names.** The event `TemporaryProductRegistrationDisabled` says it was switched
  off; the exception `TemporaryProductRegistrationOff` refuses a registration, though its problem
  type is `temporary-product-registration-disabled`.
- **Trap: its id is no uuid** but the fixed `temporary-product-registration`, in its audit entries
  too. Don't validate a record id as a uuid.

**Pinned by** `test/integration/temporary-products.int-spec.ts` (concurrency, atomicity) and
`temporary-product-registration-migration.int-spec.ts` (the seed, in a scratch schema).

## The brand in the product's name (issue #142)

Design: `docs/superpowers/specs/2026-11-29-brand-in-product-name-design.md`. A brand is no longer a
standard BOM's but part of the product's name; a product with another brand is another product.
Migration `20261130100100_brand_into_product_name` (after `…_brand_into_product_name_schema`, which
renamed `standard_bom.brand` to the nullable `legacy_brand` and dropped `bom.brand`) carries the
existing data over once, in one idempotent `DO` block that writes `product`, `product_component`,
`product_material` (since dropped), `standard_bom`, `bom` and `bom_order_mi_code` directly — no aggregate, no
event, no audit entry, no `updated_at` moved. For every product **in the tree** (code set) with
standard BOMs whose `legacy_brand` is set:

- Brands are trimmed and grouped **exactly** (`legrand` and `LEGRAND` are two groups), ordered by
  each group's first standard BOM (`created_at`, `id`). **Trimmed as JavaScript's `trim()`**, which
  the old `Brand` and `TreeNodeName` apply — every Unicode white space, a no-break space or
  ideographic space included, never a ZWNJ (the `js_trim` pattern; Postgres' `btrim()` strips only
  plain spaces) — and so is the product's own name before the brand is added. A brand of nothing
  but white space is no brand: its `legacy_brand` is cleared and nothing else changes.
- **One group:** the product is renamed `«name» «brand»`, keeping its id, code and folder.
- **Several groups:** the first keeps the product's row (renamed); each later one gets a **new
  product** in the same folder with a copy of the composition (positions included). Every product
  of the split is coded **`TMP-B<n>`**, the first included, `n` after the highest `TMP-B<n>` any
  product or folder holds, in product order (`created_at`, `id`), then group order.
- **` *`** is appended when the group differs from another of the product's only in case, and
  again while another product or folder under the same parent holds the name (or any product holds
  the resulting full name). The other record is left as it is.
- `full_name`/`full_code` are recomputed as the tree does (the folder path joined by ` ` / `/`).
- The group's standard BOMs are re-pointed (`product_id`) and their `legacy_brand` set to NULL —
  which is what makes a re-run a no-op; then every standard BOM of an affected product, its daily
  BOMs' `product_name`/`product_code` and its orders' MI-code snapshots (`product_id` too) follow,
  by `standard_bom_id`. Nothing is deleted or merged; a daily BOM's review, weights and history stay.

A product with no code (not yet carried over into the tree) is left for a run after the tree's own
carry-over. The migration is history: its re-run endpoint, fixtures and integration spec were
retired with ADR 0011, whose cleanup dropped the columns it reads.

## Importing materials from the accounting Excel (issue #74)

Design: `docs/superpowers/specs/2026-10-29-importing-materials-design.md`. Three routes on
`MaterialImportController` (registered after the first three in the controllers barrel, so the older routes' part
of `docs/openapi.json` didn't move):

- `POST /materials/import-preview` (Management, System Admin) — multipart field `file`, 5 MB
  (`FileInterceptor`; over it is multer's 413). The guards run before the interceptor, so a caller
  without the role is a 403 before the upload is read. `PreviewMaterialImportHandler` reads the
  first sheet through the `MaterialImportSheetReader` port (`XlsxMaterialImportSheetReader`,
  `read-excel-file`), `materialImportRowsFromSheet` finds the header row (the first holding both
  «کد کالا» and «نام کالا», often row 2) and numbers rows as Excel does, and
  `classifyMaterialImportRows` (domain) lists the changes. **Stores nothing.**
- `POST /materials/imports` (same roles) — the rows the visitor kept, as JSON. Classified **again**
  against the current materials; any row with an error is a 400 `material-import-has-invalid-rows`
  (extension `rows`), none changing anything a 400 `material-import-empty`. Otherwise
  `applyMaterialImport` (domain) turns them into material changes plus a `MaterialImport` record,
  all saved in one unit of work → 201 `{ id }`.
- `POST /materials/imports/:id/reversion` (System Admin only) — `MaterialImportReversion` (a domain
  service) owns the rules: only the latest import not yet reverted (409
  `material-import-not-latest` / `-already-reverted`), and nothing it touched may have changed
  since (409 `material-import-not-revertible`, `reason` `material-changed` / `material-in-use` /
  `value-taken`). It withdraws what the import registered and restores what it revised. 404
  `material-import-not-found`.

What to know before touching it:

- **Classification compares through the value objects.** Name first, then code, with
  `MaterialName`/`MaterialCode` equality (English digits; a code trimmed, a name not). Blank cells
  are `name-required`/`code-required`; the sheet reader and the confirm DTO trim cells, the
  classifier doesn't. `material-targeted-twice` marks rows resolving to one material that share
  **neither** name nor code — a shared one is already `duplicate-*-in-file`. Unchanged rows without
  errors are left out of the preview.
- **`material-in-use` (issue #94).** A `changeCode` or `rename` row whose material another record
  references (an MI, a standard BOM or a daily BOM) gets the row error `material-in-use` — on the
  preview and on confirm alike, so confirm refuses the whole import with
  `material-import-has-invalid-rows`. The pure classifier takes the in-use material ids as an
  argument; `classifyMaterialImport` (`application/service/material-import-classification.ts`)
  asks the framework's `RecordDependencies` about only the materials the rows would revise, and
  both handlers call it — confirm inside `MATERIAL_IMPORT_LOCK`. Registering rows are never
  affected. The row carries only the code, not the dependents (the row error shape is a string
  list).
- **One audit entry per import, none per material.** Materials touched by an import record
  `MaterialRegisteredByImport` / `MaterialRevisedByImport`, and by a reversion
  `MaterialWithdrawnByImport` / `MaterialRestoredBeforeImport` — never `MaterialRegistered` /
  `Edited` / `Deleted`. audit-logging subscribes to none of the four (pinned by its
  `EventHandlers` spec); it projects only `MaterialsImported`/`MaterialImportReverted`, which
  carry structured changes (`kind`, `materialId`, previous/new name and code) and from which it
  builds its own line keys.
- **Confirm and revert run one at a time.** Both use `UnitOfWork.runExclusively` with
  `MATERIAL_IMPORT_LOCK` (`application/commands/material-import-lock.ts`), a Postgres
  `pg_advisory_xact_lock` held to commit. The reversion's write is also conditional
  (`UPDATE … WHERE reverted_at IS NULL`, in `PrismaMaterialImportRepository`'s delegate), zero rows
  being `MaterialImportAlreadyReverted`.
- **"Latest" is `imported_at`, then `sequence`** (a `SERIAL`), since the test stack's clock is
  frozen. Storage: `material_import` + `material_import_change` (`position` = file order;
  `material_id` deliberately not a foreign key, since a deleted material is what refuses a
  reversion). An import changes each material at most once (`MaterialImport.record()` asserts it;
  the classifier guarantees it), so no freed name or code is reused within one import, and neither
  applying nor undoing one trips the unique indexes in any order.
- `test/integration/material-import.int-spec.ts` proves the atomicity, the lock and the
  conditional write against Postgres.

## The read-side crossing from `manufacturing-instructions`

`manufacturing-instructions`' `MiCompositionFactory` is the only code outside this module that
reads it, through two queries dispatched on the `QueryBus`, never through this module's
repositories:

- `GetProductQuery(id, forSnapshot?)` → `ProductReadModel` (`{ id, name, code, folderId,
  fullName, fullCode, naming, familyId, familyName, attributes }`): the product an MI snapshots. `forSnapshot` locks its row
  `FOR SHARE` (above).
- `GetCompositionCatalogQuery(componentIds, materialIds)` → `CompositionCatalog`: which of
  those components and materials are registered, with their names. Ids that resolve to nothing
  are left out; the MI factory turns them into its own 400s. Nothing registers a catalog entry on
  the fly.

`.dependency-cruiser.cjs`'s `mi-composition-factory-reuse-is-narrow` pins that factory to exactly
those two queries and their read models. The only other code that knows this module's shape is
`audit-logging`'s event handlers, and they may import only `domain/events/*.ts`.

## Exceptions this module's HTTP layer has to translate

`infrastructure/http/exception.mapper.ts` (`ProductsExceptionMapper`) maps every one of this
module's exceptions. Their Problem Details are pinned by `exception.mapper.spec.ts` next to it.

- `MaterialNameAlreadyExists` / `ComponentNameAlreadyExists` — thrown when registering or renaming
  a material/component onto a name that is already taken. Both map to `409 Conflict`, with the name
  as `name`: the request conflicts with existing state.
- `MaterialCodeAlreadyExists` — the same for a material's code: `409 Conflict`, with the code as
  `code`. The two material 409s share one `oneOf` conflict response in the OpenAPI spec.
- The product tree's: `ProductTreeCodeTaken`/`ProductTreeParentFull`/`ProductFullNameTaken`/
  `TemporaryProductRegistrationOff` (409s),
  `ProductFolderNotFound` (404, `folderId`) and `ProductFullNameEmpty` (a 400 `validation-error` on
  `name`).
- The classification's: `ClassificationInputInvalid` is a 400 `validation-error` on its `field`,
  `ProductAttributeValueMissing`/`ProductAttributeValueNotAllowed` are 400s,
  `ProductFamilyNotFound`/`ProductAttributeNotFound` 404s, and the rest 409s: the three
  `…NameTaken`, `ProductFullNamesClash`, `ProductClassificationChangeUnconfirmed`,
  `ProductFamilyAttributeValuesMissing`, `ProductFamilyStructureIncomplete` and
  `ProductFamilyStructureTooLarge`.
- The material import's seven (see its section above): `MaterialImportFileUnreadable`,
  `MaterialImportHasInvalidRows` (`rows`) and `MaterialImportEmpty` are 400s;
  `MaterialImportNotFound` a 404; `MaterialImportNotLatest`, `MaterialImportAlreadyReverted` and
  `MaterialImportNotRevertible` (`reason`) are 409s, all carrying `importId`. The last three are
  domain exceptions (`domain/exceptions/`), thrown by `MaterialImportReversion`/`MaterialImport`.
- **"name-empty" never reaches an exception at all.** `ComponentName.fromString`/
  `MaterialName.fromString` throw a plain `Error` on an empty name (see
  `src/framework/CLAUDE.md`'s note on `ValueObject`), which no `ExceptionMapper` matches — it would
  fall through to an unhelpful 500. The material and component DTOs therefore validate the name
  with `class-validator`, so an empty one is an ordinary 400 validation error first.

## Persistence

The tables live in `prisma/schema/products.prisma`: `material`, `component`, `product_folder`,
`product`, `temporary_product_registration` (one row, see its section above), `material_import` and
`material_import_change` (see the import section above), and the
classification's: `product_attribute`, `product_attribute_option` (an attribute's values),
`product_family`, `product_family_attribute` (both orders), `product_family_allowed_list` (`branch`
empty for the default list), `product_family_allowed_value` and `product_attribute_value` (the
value a **product** has). A family's orders and lists are deleted and written again on each save. There
is no composition table any more. `PrismaComponentRepository`/`PrismaMaterialRepository` pass
`tx.component`/`tx.material` directly as their `ModelDelegate`; `PrismaProductRepository` keeps a
small hand-written delegate because the row carries timestamps the domain never sees. Every
delegate is built per call from `txHost.tx`, so it runs inside the transaction
`PrismaEntityRepository.save()` opened, and commits or rolls back together with the record's
event subscribers (ADR 0007).
