# Products (`src/modules/products/`)

Raw materials, components and products: the catalog a bill of materials is built from. A
material and a component are each a standalone, named record. A product is a named, coded leaf of
the product tree. **It holds no composition** (ADR 0011): what it is made of is its MIs'
(`manufacturing-instructions`), one product possibly made by several. Follows the vertical-slice
layout described in `backend/CLAUDE.md`'s "Architecture" section.

## One module, three concepts

`materials` and `components` were modules of their own until ADR 0009
(`docs/adrs/0009-module-structure.md`) merged them into this one, so that the strongest coupling in
the definitions — a product is only valid if its components and materials exist — sits inside one
boundary. The tree stays flat and layered: one `domain/`, one `application/` and one
`infrastructure/`. Each concept is recognisable by its own folders and file prefixes inside each
layer:
- `material.aggregate.ts` / `component.aggregate.ts` / `product.aggregate.ts`
- `commands/register-material/` / `commands/register-component/` / `commands/register-product/`
- `controllers/material/` / `controllers/component/` / `controllers/product/`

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
products, then the material import. That order is load-bearing: it is the order their routes and
DTO schemas appear in `docs/openapi.json`, the same order the first three had as three modules.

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
  `ComponentName` and `ProductName` apply `toAsciiDigits` (`@framework/domain`) in `fromString`, so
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
  corrections below. This module holds no reference to another record but a product's folder, so
  it registers no probe of its own for materials, components or products: the answers come from
  `manufacturing-instructions` and `boms` (see `src/framework/CLAUDE.md`). Each handler calls
  `RecordDependencies.assertNoDependents()` or `editRecordInUse()` right after loading the record.
  A material **import** obeys the same lock (see `material-in-use` below), asking through the
  `MaterialUsage` port (`DependentsMaterialUsage`); only the import **reversion** keeps its own
  rules.
- **The System Admin's correction (issue #110).** `PATCH /materials/:id`, `/components/:id` and
  `/products/:id` take `applyToRelatedRecords?: boolean`. For a System Admin (the controller
  resolves it per request with the framework's `ApplyToRelatedRecordsResolver` — the product
  controller instead builds it from the role it already looked up, issue #137) whose edit changes
  only correctable fields, the lock does not apply: a material's name **and** code, a component's
  name, a product's name, code and naming (and a move, below) — each aggregate answers
  `changesOnlyCorrectableFields(...)`. Otherwise, or for anyone else, the same 409. The three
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

## The product tree

Design: `docs/superpowers/specs/2026-11-28-product-tree-design.md`. Folders (`ProductFolder`,
`product_folder`) and products sit side by side under any folder or at the root; a product is a
leaf. Every node has a name and a code (`TreeNodeName`/`TreeNodeCode`; `ProductName` and
`TreeNodeName` share `normaliseTreeNodeName`, so the namespace has one normalisation: trimmed,
English digits — `TreeNodeName` refuses an empty result, `ProductName` allows it,
issue #141).
A product's **full name** is its path's names and its own joined by one space — or, named by hand
(issue #141, below), its own name — its **full code** the codes joined by `/` (`TreePath`); both
are **stored** on `product` (other modules snapshot them,
uniqueness is indexed on them) and recomputed whenever a folder above changes
(`Product.followLocation`, recording `ProductFullNameChanged`). A folder's are computed on read.

- **Routes.** `GET/POST /product-folders`, `PATCH /product-folders/:id`,
  `POST /product-folders/:id/move`, `GET /product-folders/:id/deletion` (`{ folderCount }`),
  `DELETE /product-folders/:id` (`ProductFolderController`, registered last in the barrel).
  `POST /products` takes `folderId?` and no code; `PATCH /products/:id` takes `code?` and
  `folderId?` (absent = unchanged, `null` = root, else a move) — see [Codes](#codes-issue-148). Every product read carries
  `code`, `folderId`, `fullName`, `fullCode` and (issue #141) `naming`; `name` stays the own
  segment. Both write routes take `naming?: 'path' | 'manual'` (POST default `'path'`).
- **Who may do what (issue #137,** design
  `docs/superpowers/specs/2026-11-29-product-tree-system-admin-structure-design.md`**).** The
  tree's structure is the System Admin's alone:

  | Route | Roles |
  |---|---|
  | `GET /product-folders`, `GET /products` | `PRODUCTION_ROLES` |
  | `POST /product-folders`, `PATCH /product-folders/:id`, `POST /product-folders/:id/move`, `GET /product-folders/:id/deletion`, `DELETE /product-folders/:id` | `Role.SystemAdmin` only |
  | `POST /products` (into any existing folder), `DELETE /products/:id` | System Admin, Management, Factory Manager |
  | `PATCH /products/:id` | the same three — but a **move** (a `folderId` other than its current folder, `null` = root) the System Admin only |

  The move check is not a `@Roles` one: the controller looks the caller's current role up once
  (`UserRoleProvider`, as `RolesGuard` reads it) and passes it both as
  `EditProductCommand.editorRole` (required, second, as `EditBomCommand` takes it) and into
  `ApplyToRelatedRecords.askedBy(role, flag)`. Right after loading the product,
  `EditProductHandler` asks the aggregate `product.wouldMoveTo(folderId)` and, for anyone but the
  System Admin, throws `ProductMoveNotPermitted` — **before** the destination is resolved, the
  in-use 409 and any uniqueness check. `ProductsExceptionMapper` maps it to exactly the guard's 403 body
  (`about:blank`, "You do not have permission to perform this action"). A `folderId` absent or
  equal to the current folder is no move, so a non-admin client editing a product must resend its
  current folder or none. `src/route-roles.spec.ts` pins the routes' roles.
- **Rules, in check order:** sibling name → the code given (`ProductTree.codeFor`, 409
  `product-tree-parent-full`) or, on an edit setting one, the sibling code (folders and products
  share one namespace, `ProductTreePlacement.assertFree`) → product full name (`assertFullNameFree`, unique tree-wide).
  `ProductCannotHaveChildren`, `ProductFolderMoveIntoItself`, `ProductFolderNotFound` (404
  `folderId`, never `entity-not-found`). Problem types are in the mapper.
- **Locks (`ProductTreeLock`, `pg_advisory_xact_lock*`).** Every tree write takes the structure lock
  **first, before reading anything** — shared for writes deriving a full name (register a folder,
  register/edit/delete a product), exclusive for folder edit/move/delete — then the per-parent locks
  (sorted) for the sibling namespace. The backstops: unique `(parent_id, name|code)` on folders and
  `(folder_id, name|code)` on products, `NULLS NOT DISTINCT` (the product ones partial,
  `WHERE code IS NOT NULL`), and `full_name`/`full_code` as constraints **`DEFERRABLE INITIALLY
  DEFERRED`** (a folder edit may briefly swap full names below). A sibling clash past the lock is
  translated in the repositories' `save()`; a full-name clash surfaces only **at commit**, outside
  any repository, and `ProductsExceptionMapper` recognises it (`fullPathClashIn`) as the same 409.
  All four non-partial uniques are hand-amended in the `product_tree` migration. The advisory
  locks use Postgres' two-key form, `(namespace, key)`, with a namespace each for the structure
  and the parents, so they never meet `UnitOfWork.runExclusively`'s one-key locks or each other.
- **Snapshots against edits (row locks).** An MI copies its product's full name and code.
  `GetProductQuery(id, forSnapshot = true)` — what `manufacturing-instructions`'
  composition factory dispatches, inside the MI's unit of work — locks the product row
  `FOR SHARE`; every product edit and delete, and every folder edit or move above products, locks
  those rows `FOR UPDATE` (`ProductRepository.lockForEdit`, in id order) **before** asking what
  references them. So an MI registered during an edit either commits first and is seen
  (refused, or carried along by a correction), or waits and copies the edited product. Row locks
  rather than the structure lock, because a product's own rename takes the structure lock shared
  too, and so would never conflict with a snapshot holding it shared; and because the row is the
  record both sides are about.
- **Trap: Prisma does not model these uniques' kind.** `prisma migrate diff` (migrations → schema,
  replayed on a shadow database) is empty: Prisma reads the deferrable `full_name`/`full_code`
  constraints as the schema's plain `@unique` and the `NULLS NOT DISTINCT` folder uniques as
  `@@unique`, and ignores the partial product indexes altogether — so the next `migrate dev` keeps
  them. But a draft that touches one of those declarations (renames, re-scopes or drops it) is
  regenerated in Prisma's plain form, losing `DEFERRABLE`, `NULLS NOT DISTINCT` or the `WHERE`
  clause; amend such a draft by hand before applying it, as the `product_tree` migration was.
- **In use (#94).** A folder is in use while any product below it is: `ProductFolderDependentsProbe`
  (application layer) asks the framework about each product below and answers `product-in-use`
  plus their MIs. Folder edit and move check it; **a folder delete is refused while any
  product at all sits below** (kind `product`), checked in its handler — a probe cannot tell an
  edit from a delete. Deleting takes the empty subtree deepest first, one `ProductFolderDeleted`
  each.
- **System Admin exceptions.** Correcting the name/code of a folder in use (with
  `applyToRelatedRecords`) and correcting a product's name/code or **moving** a product in use. A
  folder in use is never moved, by anyone. (Since issue #137 nobody else moves a product or touches
  a folder at all, in use or not — see the role table above.) A `Product` correction's `name`/`code` reaching the propagators are
  its **full** name and full code — `manufacturing-instructions` (its MIs) and `boms` (daily BOMs,
  orders) write them into `product_name`/`product_code`. A folder correction fans out by one `editRecordInUse()` per product
  below, its write already done.
- **Carry-over.** Products stored before the tree have `code`/`full_name`/`full_code` NULL
  (`Product.code()` is then `null`; reading works, and an edit gives one a code). The
  `product_tree_backfill` migration (one idempotent `DO` block) gives them `TMP-<n>` and suffixes
  duplicate names. It cannot run again since ADR 0011's cleanup dropped the columns it reads, so
  nothing re-runs it; the test stack's `ProductsTestingModule` still creates such rows
  (`POST /testing/products/legacy-products`).
- `test/integration/product-tree.int-spec.ts` pins the tree.

## Codes (issue #148)

Design: `docs/superpowers/specs/2026-12-15-automatic-tree-codes-design.md`. The system codes every
folder and product: the smallest of `01`…`99` no folder **or** product under the same parent holds
(`ProductTreePlacement.smallestFreeCode`), each parent and the root on its own.

- **Given** at registration (`code` on either `POST` is a 400 like any unknown property) and at a
  move, where the destination gives it: a `code` sent in the `PATCH /products/:id` that moves the
  product is validated, then ignored. The parent it already has is no move and keeps the code. All
  99 taken is `ProductTreeParentFull`, a 409 `product-tree-parent-full` with `folderId` (`null` =
  the root).
- **Edited** through `PATCH` `code?`: absent keeps it, present it is `01`–`99` after trimming and
  digit normalisation (`asTypedCode` and `codeIsSent` in
  `infrastructure/http/controllers/tree-node-code.validation.ts`; else a 400 on `code`, `null` and
  `''` included) and free among its siblings (409 `product-tree-code-taken`).
- **Two ways into `TreeNodeCode`.** `fromString` is what a person may set, two digits only;
  `fromStored` is rehydration, any text without `/`, kept as it is. A mapper using `fromString`
  would turn every read of a `tmp` node into a 500.
- **`tmp-<n>`** is what the `automatic_tree_codes` migration gave **every** node that existed, `n`
  unique across the whole tree. It holds no number, can't be typed, survives a rename, and goes when
  the code is edited or the node moves. The migration writes rows directly (no event, no audit
  entry, no `updated_at`) and carries the full codes into `manufacturing_instruction`, `bom` and
  `bom_order_mi_code`. It is **not idempotent**: a second run re-codes the whole tree.
- **Trap: read the siblings only after `lockParents`.** `codeFor` reads, then the insert takes the
  code; read before the lock, two registrations get one code. The unique indexes catch only
  folder/folder and product/product, never a folder and a product.
- **A product in use, moved:** `codeFor` runs before `editRecordInUse()`, since the correction needs
  the new full code — so a taken name or a full destination is refused before the in-use 409.
- **Audit.** `ProductMoved`/`ProductFolderMoved` carry the code before and after; a move's entry
  gains a `code` line when it changed. A code changed by a move is never a `ProductRenamed`.
- **Test doors** (`ProductsTestingModule`, `NODE_ENV=test` only): `POST
  /testing/products/legacy-products` `{ name, code?, folderId? }` and `/legacy-folders`
  `{ name, code, parentId? }` store a node with any code, past every rule; `/tree-code-backfill`
  runs the migration's own SQL file again.
- `test/integration/automatic-tree-codes.int-spec.ts` pins the migration in a scratch schema;
  `product-tree.int-spec.ts` the codes under concurrent registrations and moves.

## Naming by path or by hand (issue #141)

Design: `docs/superpowers/specs/2026-11-30-manual-product-naming-design.md`. A product's `naming`
(`ProductNaming`, `domain/value/product-naming.vo.ts`) says how its full name is made;
`ProductNaming.fullNameOf(path, name)` is the one place that computes it — the aggregate's
`register`/`relocate`/`followLocation`, `Product.fullNameAt(path)` (what
`ProductTree.relocationsBelow` uses) and both product handlers go through it.

- **`'path'`** (the default, and every product stored before): the folders' names and `name`,
  joined by a space, **empty parts dropped** (`TreePath.fullNameOf`). `name` — a "closing phrase" —
  may be `''` (`ProductName` allows empty since #141; a folder's `TreeNodeName` still does not).
- **`'manual'`**: `name`, whole. The full code is still the path's codes.
- **An empty full name** (path at the root with `''`, or manual `''`) is
  `ProductFullNameEmpty` (domain), which `ProductsExceptionMapper` turns into a **400
  `validation-error` on field `name`**, the pipe's own shape — the DTOs no longer refuse `''`
  (`@IsString()` only). The handlers compute the full name right after resolving the location,
  so it is the request's 400 before any 409.
- **A manual product's full name does not follow its path**: a folder renamed, re-coded or
  moved above it, the System Admin's folder correction, and a move of the product change only
  its full code (`ProductFullNameChanged`/`ProductMoved` still recorded, with the full name equal
  before and after; a folder correction propagates only `code` for it).
- **Uniqueness is unchanged**, with one consequence: the sibling namespace compares the stored
  `name`, so a manual «legrand» beside a path «legrand» is `product-tree-name-taken`;
  a product without a closing phrase is placed as a `TreeCandidate` with `name: null` (set from
  `ProductName.isEmpty()` by `ProductTree.siblingNameOf`, as a product sibling's is), which `ProductTreePlacement.assertFree`
  checks against no sibling name, and the DB's unique
  `(folder_id, name)` is partial on `name <> ''` too, so two empty-phrase siblings (one full name)
  are always the full-name 409 — under a race too, through the deferred `full_name` constraint.
  `ProductTree.assertFullNamesFree` exempts only the relocated products whose full name actually
  changes (and each product from itself), since a manual product below a changed folder keeps its
  full name and may not be taken.
- **A naming change is an edit of the name.** `PATCH` `naming` absent keeps it. The full name it
  produces is the `name` in `editRecordInUse()`'s `before`/`after`, so on a product in use it is the
  409 `record-has-dependents`, and the System Admin's confirmed correction carries the new full
  name into every snapshot — no new exception, the issue-#110 path as it was (a naming change
  with an unchanged `name` still changes the full name, which is what propagates).
- **Audit.** `ProductRenamed` gains `previousNaming`/`naming` and is recorded on a naming-only
  change too; audit-logging writes a `naming` line («بر اساس مسیر» / «دستی») when it differs.
  `ProductRegistered` carries no naming (its `fullName` line shows the result).
- **Storage.** `product.naming` `TEXT NOT NULL DEFAULT 'path'` with `product_naming_check`
  (`'path'`/`'manual'`); migration `20261130110000_product_naming` (named after the latest
  migration by hand — Prisma's draft took the container's UTC clock and sorted before it), which
  also re-creates `product_folder_id_name_key` as `… WHERE code IS NOT NULL AND name <> ''`. Rows
  written by the carry-over SQL (`product_tree_backfill`, `brand_into_product_name`) take the
  default. Read model: `naming` on every product read.
- `test/integration/product-tree.int-spec.ts` pins the partial index (two concurrent empty-phrase
  registrations in one folder → one, the other the full-name 409) and the manual round trip.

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
`MaterialImportController` (registered **last** in the controllers barrel, so the older routes' part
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
  fullName, fullCode, naming }`): the product an MI snapshots. `forSnapshot` locks its row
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
- The product tree's: `ProductTreeNameTaken`/`ProductTreeCodeTaken`/`ProductTreeParentFull`/
  `ProductFullNameTaken`/`ProductCannotHaveChildren`/`ProductFolderMoveIntoItself` (409s),
  `ProductFolderNotFound` (404, `folderId`), `ProductMoveNotPermitted` (the guard's 403 body) and
  `ProductFullNameEmpty` (a 400 `validation-error` on `name`) — see their sections above.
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

Six tables live in `prisma/schema/products.prisma`: `material`, `component`, `product_folder`,
`product`, `material_import` and `material_import_change` (see the import section above). There
is no composition table any more. `PrismaComponentRepository`/`PrismaMaterialRepository` pass
`tx.component`/`tx.material` directly as their `ModelDelegate`; `PrismaProductRepository` keeps a
small hand-written delegate because the row carries timestamps the domain never sees. Every
delegate is built per call from `txHost.tx`, so it runs inside the transaction
`PrismaEntityRepository.save()` opened, and commits or rolls back together with the record's
event subscribers (ADR 0007).
