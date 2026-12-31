# Products (`src/modules/products/`)

The catalog a bill of materials is built from: raw materials, components, and products with the families,
attributes and folders that classify them. **A product holds no composition** (ADR 0011): what it is made of
belongs to its MIs (`manufacturing-instructions`), and one product may have several.

## Layout

Materials and components were modules of their own until ADR 0009. The tree stays flat: each concept has its
own folders and file prefixes **inside each layer** (`commands/register-material/`, `material.aggregate.ts`),
never a sub-tree of its own.

- **`infrastructure/http/controllers/index.ts` is ordered.** Swagger emits routes and schemas in that order, so
  add a new controller last, or `docs/openapi.json` is reshuffled.
- Controller and DTO class names are the spec's operation ids and schema names: renaming one changes the
  clients.
- A name in a request is validated in the DTO first. The value objects throw a plain `Error` on an empty one,
  which would be a 500.

## Materials and components

- **Names are unique, and so are a material's codes**, compared exactly and case-sensitively, but after Persian
  digits are turned into English ones. A code is trimmed, a name isn't. `PrismaMaterialRepository.save()` turns
  a race on the code into the same 409.
- **Under the `PrismaPg` driver adapter, P2002 names its columns at
  `meta.driverAdapterError.cause.constraint.fields`**, not `meta.target`.
- **Trap: rows the `normalise_persian_digits` migration skipped.** A material code or name, or a component name,
  whose English form collided with another row kept its Persian digits. It can't be found by its stored value,
  and saving it hits the unique index. It has to be resolved by hand.
- **Deletes are hard deletes**, for products too.

## Records in use

The mechanism is in `src/framework/application/dependents/CLAUDE.md`, and who may do what in
`docs/record-dependency-exceptions.md` (repo root). What is particular here:

- Nothing in this module references a material, a component or a product, so who uses one is answered by
  `manufacturing-instructions` and `boms`. This module's own probes are for folders, families, attributes and
  values.
- A folder is in use while a product **below** it is.
- This module copies no name, so it has no `CorrectionPropagator`. Nothing copies a material's **code** either:
  correcting one changes the material alone.
- **An import obeys the lock too** (`material-in-use`, below). A reversion has its own rules.

## Classification

Design: `docs/superpowers/specs/2026-12-15-product-classification-design.md`. People define families, attributes
and values; products' names and the folder tree follow from them.

- **A product's family and values are fixed once it has them.** Only adding an attribute to its family gives it
  another. `classification()` is `null` for a product carried over or registered as temporary, and only
  `ClassifyProductHandler` gives such a product a family.
- **`name` holds what was typed**: the full name when naming is `manual`, `''` when `automatic`. Read
  `fullName` to show a product. No change of the classification alters a manual name, but the product's folders
  and full code still follow.
- **A branch's own list of allowed values replaces the default there.** An empty list allows nothing;
  `values: null` drops the branch's list. The two are different.
- **Unreachable lists are dropped**: disallowing a value takes the lists of the branches through it along. The
  event names them, so the audit entry shows them.
- **A value a product has can't leave its list**, for the System Admin either.
- **Reordering a tree with branch lists** works the levels out again, so that exactly the same combinations stay
  allowed. It is refused while a branch is a dead end, or over `COMBINATION_LIMIT`.

### `ProductStructureChanges` is the one way a change reaches products

It serves renaming a family or value, reordering, `showInName` and adding an attribute. The whole change is
planned first (`ProductStructurePlan`), then refused or applied whole. Its comment gives the order of refusals.

- **Trap: change nothing before `carryOut()`.** It runs under the exclusive structure lock, and the handler
  changes and saves its own records inside the `save` callback only.
- `confirmed` grants nothing to anyone but the System Admin when an altered product is in use.
- Every altered product goes through `editRecordInUse()`, so its new name and code reach every copy.
- Renaming an **attribute** alters no product: its name is in no path and no full name.
- `ProductClassificationDependentsProbe` answers what blocks a **removal** only. Whether a change alters a
  product in use is `carryOut()`'s question.

## The product tree

A folder exists exactly while a product is below it, so nobody makes, names, moves or deletes one.
Registering and classifying find or make them, deleting prunes them upwards, and none of these records an event
for a folder.

- **Codes**: the system gives the smallest free `01`–`99` under the parent, folders and products sharing the
  numbers. A product keeps its code when its folders change; folders made by a reorder are coded anew.
- **`full_name` and `full_code` are stored**, because other modules copy them.
- **Trap: two ways into `TreeNodeCode`.** `fromString` is what a person may set; `fromStored` is for reading a
  row back. A mapper using `fromString` would make every read of a `TMP-<n>` product a 500.

### Locks and deferred uniques

- **Take the structure lock (`ProductTreeLock`) before reading anything.** Its comment says who takes it
  exclusive and who shared. A product's edit then takes `lockParents` for the codes beside it.
- **Row locks against copies.** An MI copies a product's full name and code, reading it `FOR SHARE`
  (`GetProductQuery(id, true)`). Every edit, delete and classification change locks the products it alters
  `FOR UPDATE` (`lockForEdit`) **before** asking what references them.
- **Some uniques are checked only at commit** (`DEFERRABLE INITIALLY DEFERRED`): a product's `full_name` and
  `full_code`, and a folder's name and code under its parent. New folders are made while the old ones stand, and
  products may trade places. So a clash surfaces outside every repository: `deferredClashIn` recognises it, and
  the exception mapper answers the 409.
- **Trap: no unique index sees a folder and a product sharing a code.** Only the locks prevent it, so read the
  siblings after taking them.
- **Trap: Prisma can't express these constraints.** It sees plain uniques, so `migrate dev` leaves them alone,
  but a draft that touches one writes it back in the plain form. Amend such a draft by hand before applying it.
- **Reads that join several records run in `UnitOfWork.readOnSnapshot()`**, or a concurrent removal leaves an id
  without a name. `forSnapshot` must not: it reads after its lock.

### The carry-over migration

`product_classification_carry_over` put every existing product at the root: no family, a manual name ending in
` *`, coded `TMP-<n>`.

- **It is not idempotent**: each run adds another ` *` and takes every product's family away.
- **Trap for any migration that writes the tree: a deadlock with the old instance aborts it, and that blocks
  every later boot.** Take the structure lock first, then every table at once or not at all (`NOWAIT`, retried),
  because MI and daily BOM edits lock rows in other orders.
- A folder the old instance makes after it, during a rollout, stays: nothing removes it.

## Temporary products

Design: `docs/superpowers/specs/2026-12-16-temporary-product-registration-design.md`. While the System Admin's
switch is on, a product can be registered by its full name alone. It is then exactly what the carry-over made,
and **nothing else marks it**: it is read, edited, deleted and used like any other.

- **A number is never given again**, so the last one issued is stored: the product having it may be deleted or
  coded anew. `TreeNodeCode.temporaryNumber()` and the migration's SQL each hold the `TMP-<n>` pattern.
- **Trap: two similar names.** The event `TemporaryProductRegistrationDisabled` says it was switched off. The
  exception `TemporaryProductRegistrationOff` refuses a registration, though its problem type is
  `temporary-product-registration-disabled`.
- **Trap: the switch's record id is no uuid** but the fixed `temporary-product-registration`, in its audit
  entries too. Don't validate a record id as a uuid.

## Importing materials from Excel

Design: `docs/superpowers/specs/2026-10-29-importing-materials-design.md`.

- **The preview stores nothing, and confirming classifies the rows again**: the materials may have changed.
  Both go through `classifyMaterialImport`, which also asks what is in use; confirming calls it inside the lock.
- **Compare through `MaterialName` and `MaterialCode`**, never the raw cells. The sheet reader and the confirm
  DTO trim cells; the classifier doesn't.
- **One audit entry per import, none per material.** Materials touched by an import or its reversion record
  events of their own (`MaterialRegisteredByImport` and the like), which `audit-logging` must not subscribe to.
- **Confirming and reverting run one at a time**, under `MATERIAL_IMPORT_LOCK`. The reversion's write is also
  conditional (`reverted_at IS NULL`).
- **"Latest" is `imported_at`, then `sequence`**, since the test clock stands still.
- `material_import_change.material_id` is deliberately no foreign key: a deleted material is what refuses a
  reversion.
- An import changes each material at most once, so no freed name or code is used again within it. That is why
  saving in any order never trips the unique indexes.

## What other modules read

- `MiCompositionFactory` (`manufacturing-instructions`) is the only code outside that reads this module, through
  `GetProductQuery` and `GetCompositionCatalogQuery` on the `QueryBus`; dependency-cruiser pins it. The second
  leaves out ids it doesn't know, and the caller turns them into its own 400s.
- `audit-logging` knows this module's events, and nothing else.

## Test-only routes

`ProductsTestingModule` writes rows past every rule: products and folders as they were before families, and the
carry-over run again from the migration's own SQL file.
