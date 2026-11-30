# Products (`src/modules/products/`)

Raw materials, components and products: the definitions a bill of materials is built from. A
material and a component are each a standalone, named record. A product is a name plus a
composition of components, each carrying its own materials. Follows the vertical-slice layout
described in `backend/CLAUDE.md`'s "Architecture" section.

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
  «1234» — a duplicate (the 409s above), and the same name for the composition's by-name
  resolution. "Compared exactly" means after that; nothing else (case, inner spaces) is folded.
- **Trap: rows the `normalise_persian_digits` migration skipped.** That migration rewrote stored
  digits once: unconditionally for `product.name` (not unique) and the composition copies in
  `product_component`/`product_material`, but for `material.code`, `material.name` and
  `component.name` only where the English form collided with no other row — a colliding row kept
  its Persian digits and was named in a `NOTICE`. Such a row can't be found by its stored value (the
  lookup is normalised), and saving it would hit the unique index. It needs resolving by hand.
- **Deletes are hard deletes**, for products too. `MaterialRepository.delete`,
  `ComponentRepository.delete` and `ProductRepository.delete` remove the row outright (a product's
  composition rows go with it, by cascade); nothing is kept behind a flag.
- **A referenced record is locked (issue #94).** A material or component that a product, a standard
  BOM or a daily BOM uses can be neither edited nor deleted, and a product a standard BOM references
  neither edited (name **or** composition — all but a reordering of its components, issue #122,
  and the System Admin's corrections, issues #110 and #136, below) nor deleted — 409
  `record-has-dependents`, System Admin included. Each handler calls the framework's `RecordDependencies.assertNoDependents()` right after
  loading the record (see `src/framework/CLAUDE.md`). `PrismaProductsDependentsProbe`
  (`infrastructure/persistence/products-dependents.probe.ts`) answers for the references this module
  holds: products' compositions → Material, Component. Deleting a product deletes nothing but its
  own composition rows. A material **import** obeys the same lock (see `material-in-use` below);
  only the import **reversion** keeps its own rules.
- **The System Admin's correction (issue #110).** `PATCH /materials/:id`, `/components/:id` and
  `/products/:id` take `applyToRelatedRecords?: boolean`. For a System Admin (the controller
  resolves it per request with the framework's `ApplyToRelatedRecordsResolver` — the product
  controller instead builds it from the role it already looked up, issue #137) whose edit changes
  only correctable fields, the lock does not apply: a material's name **and** code, a component's
  name, a product's name — each aggregate answers `changesOnlyCorrectableFields(...)`, and for a
  product that means no composition given, or one with the same component and material **ids** in
  the same order (`Product.changesOnlyCorrectableFields(lines)`; the stored names play no part, and
  an unchanged composition is left as it is). Otherwise, or for anyone else, the same 409. The three
  handlers go through `RecordDependencies.editRecordInUse()` inside a `UnitOfWork`, so uniqueness
  is checked before anything is written and a clash changes nothing anywhere. `EditProductHandler`
  resolves the request's composition before the guard (to tell whether it changed, or was only
  reordered — below); a composition that cannot be resolved counts as a change, so on a product
  in use the 409 still comes before the composition's own 400. `PrismaProductsCorrectionPropagator`
  (`infrastructure/persistence/products-correction.propagator.ts`) rewrites this module's
  snapshots: `product_component.name` and `product_material.name`. No snapshot anywhere keeps a
  material's code, so a code correction changes only the material. The audit entry is the record's
  ordinary `MaterialEdited`/`ComponentRenamed`/`ProductRenamed`.

## The System Admin's correction of a composition in use (issue #136)

Design: `docs/superpowers/specs/2026-11-28-system-admin-product-composition-correction-design.md`.
No new route: `PATCH /products/:id` with `applyToRelatedRecords: true`, and two optional fields on
the composition entries (`UpdateProductDto`): `replacesId` (uuid, on a component or material entry,
never with `id` — the entry is resolved by name and replaces that current line in place; a replaced
component's material entries refer to *its* materials) and `standardWeights:
[{ standardBomId (uuid), weight (> 0) }]` (on an **added** material only — the DTO refuses it on an
entry with `id` or `replacesId`, a 400 `validation-error`). A material of an added component is an
added material too.

- **The factory tells origins apart.** `ProductCompositionFactory.reviseComponentLines` returns
  `RevisedComponentLine`/`RevisedMaterialLine`s (`domain/value/revised-component-line.vo.ts`): each
  line kept (`id`), replacing (`replacesId`) or added. A line replacing itself is kept. An unknown
  `replacesId` is `ProductCompositionEntryNotFound`. `reconcileComponentLines` is its lines, origins
  set aside.
- **The aggregate decides.** `Product.compositionCorrectionBy(revised)` answers the correction as
  data (`ProductCompositionCorrection`, `domain/value/product-composition-correction.ts`: added lines
  with positions, replaced components, replaced materials, the final composition) or `null` when the
  edit removes anything — a current component neither kept nor replaced, or a current material of a
  kept or replaced component neither kept nor replaced there; judged **by id**, so a line removed and
  added again by name is still a removal — or adds and replaces nothing (unchanged, or a pure
  reordering). `Product.correctComposition(name, revised, location, code, naming)` is the whole
  edit — `location` the path the edit leaves it at, so a move in the same edit is part of it; the
  full name is judged once, there, with the new naming, before anything changes (issue #141). It
  applies the correction — kept lines keep the names they recorded — and records **one**
  `ProductCompositionCorrected(productId, previous, current, previousName, newName,
  previousNaming, naming)`, then lets `relocate()` record only what is left: a code change
  (`ProductRenamed`) or a move (`ProductMoved`). **Deliberate:** a name or naming corrected in the
  same edit rides in that event (equal pairs when unchanged) instead of a separate
  `ProductRenamed`, so the edit is one audit entry; no
  `ProductComponentsReordered`/`ProductComponentsUpdated` either. It
  refuses, changing nothing, a current line two entries stand for (kept and replaced, or replaced
  twice — `ProductCompositionEntryClaimedTwice`, 400 `product-composition-entry-claimed-twice`,
  `entryId`) and a duplicate (below).
- **`EditProductHandler`.** With a granted flag it resolves the composition strictly first, so an
  unknown `replacesId` or an unregistered name is its 400 rather than the 409; otherwise it resolves
  leniently as before. A correction goes to `editRecordInUse()` as `compositionChange` (each added
  line with the `standardWeights` of the request entry at its position); the framework lets it past
  the lock only as a granted correction, then hands it to every `CompositionChangePropagator`
  (`manufacturing-instructions`, `boms`) in the same transaction. Without the flag, or for anyone
  but the System Admin, an edit of a product in use is the ordinary 409; any removal is the 409 for
  the System Admin too. A granted correction of a product **not** in use is recorded and propagated
  the same way (there is nothing to carry it into); without the flag it is an ordinary edit.
- **Standard weights are checked downstream, after the product is written.** `products` may not
  read standard BOMs, so the `manufacturing-instructions` propagator checks them — it runs after
  `write` has saved the product (and its audit entry), before it writes any standard BOM row — and
  its 400 `standard-weight-required` relies on the edit's one transaction (the handler's
  `UnitOfWork`) rolling the product back with everything else. See that module's `CLAUDE.md`. Two
  entries for one standard BOM in `standardWeights` are a 400 `validation-error`.
- **Known race, not locked.** The propagators read the product's standard BOMs (and their daily
  BOMs) when they run. A standard BOM registered concurrently, committing after that read, is
  missed: it keeps the composition it cloned, and so do its daily BOMs. Nothing locks the product's
  standard BOMs during a correction today — the same check-then-act the dependents guard accepts.
- `test/integration/product-composition-correction.int-spec.ts` pins it against Postgres.

**No entry twice** — no component twice in a product, no material twice in one component — is the
aggregate's invariant: `register`, `updateComponents` (after the "same lines" case, so a product
stored with a duplicate before can still be resaved as it is) and `correctComposition` throw
`ProductCompositionDuplicateEntry` (400 `product-composition-duplicate-entry`, `componentName` and,
for a material, `materialName`). One material in two components is fine.

## The product tree

Design: `docs/superpowers/specs/2026-11-28-product-tree-design.md`. Folders (`ProductFolder`,
`product_folder`) and products sit side by side under any folder or at the root; a product is a
leaf. Every node has a name and a code (`TreeNodeName`/`TreeNodeCode`; `ProductName` and
`TreeNodeName` share `normaliseTreeNodeName`, so the namespace has one normalisation: trimmed,
English digits, no `/` in a code — `TreeNodeName` refuses an empty result, `ProductName` allows it,
issue #141).
A product's **full name** is its path's names and its own joined by one space — or, named by hand
(issue #141, below), its own name — its **full code** the codes joined by `/` (`TreePath`); both
are **stored** on `product` (other modules snapshot them,
uniqueness is indexed on them) and recomputed whenever a folder above changes
(`Product.followLocation`, recording `ProductFullNameChanged`). A folder's are computed on read.

- **Routes.** `GET/POST /product-folders`, `PATCH /product-folders/:id`,
  `POST /product-folders/:id/move`, `GET /product-folders/:id/deletion` (`{ folderCount }`),
  `DELETE /product-folders/:id` (`ProductFolderController`, registered last in the barrel).
  `POST /products` takes a required `code` and `folderId?`; `PATCH /products/:id` a required `code`
  and `folderId?` (absent = unchanged, `null` = root, else a move). Every product read carries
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
- **Rules, in check order:** sibling name → sibling code (folders and products share one namespace,
  `ProductTreePlacement.assertFree`) → product full name (`assertFullNameFree`, unique tree-wide).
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
- **Snapshots against edits (row locks).** A standard BOM copies its product's full name, code and
  composition. `GetProductQuery(id, forSnapshot = true)` — what `manufacturing-instructions`'
  composition factory dispatches, inside its registration's unit of work — locks the product row
  `FOR SHARE`; every product edit and delete, and every folder edit or move above products, locks
  those rows `FOR UPDATE` (`ProductRepository.lockForEdit`, in id order) **before** asking what
  references them. So a standard BOM registered during an edit either commits first and is seen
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
  plus their standard BOMs. Folder edit and move check it; **a folder delete is refused while any
  product at all sits below** (kind `product`), checked in its handler — a probe cannot tell an
  edit from a delete. Deleting takes the empty subtree deepest first, one `ProductFolderDeleted`
  each.
- **System Admin exceptions.** Correcting the name/code of a folder in use (with
  `applyToRelatedRecords`) and correcting a product's name/code or **moving** a product in use. A
  folder in use is never moved, by anyone. (Since issue #137 nobody else moves a product or touches
  a folder at all, in use or not — see the role table above.) A `Product` correction's `name`/`code` reaching the propagators are
  its **full** name and full code — `manufacturing-instructions` and `boms` write them into
  `product_name`/`product_code`. A folder correction fans out by one `editRecordInUse()` per product
  below, its write already done.
- **Carry-over.** Products stored before the tree have `code`/`full_name`/`full_code` NULL
  (`Product.code()` is then `null`; reading works, editing needs a code). The
  `product_tree_backfill` migration (one idempotent `DO` block) gives them `TMP-<n>` and suffixes
  duplicate names; the test stack's `ProductsTestingModule` re-runs it
  (`POST /testing/products/tree-backfill`) and creates such rows
  (`POST /testing/products/legacy-products`).
- `test/integration/product-tree.int-spec.ts` and `product-tree-backfill.int-spec.ts` pin it.

## Naming by path or by hand (issue #141)

Design: `docs/superpowers/specs/2026-11-30-manual-product-naming-design.md`. A product's `naming`
(`ProductNaming`, `domain/value/product-naming.vo.ts`) says how its full name is made;
`ProductNaming.fullNameOf(path, name)` is the one place that computes it — the aggregate's
`register`/`relocate`/`followLocation`/`correctComposition`, `Product.fullNameAt(path)` (what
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
  In the System Admin's correction of a composition the naming rides in
  `ProductCompositionCorrected` instead (one entry, a `naming` line after the `name` line).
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
`product_material`, `standard_bom`, `bom` and `bom_order_mi_code` directly — no aggregate, no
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
carry-over. `ProductsTestingModule` re-runs the SQL (`POST /testing/products/brand-backfill` → 204,
read from the migration directory by `brand-backfill.ts`); the pre-carry-over standard BOMs it acts
on come from `manufacturing-instructions`' `POST /testing/standard-boms/legacy-standard-boms`.
`test/integration/brand-into-product-name.int-spec.ts` pins the rules against Postgres.

## Component order (issue #122)

Design: `docs/superpowers/specs/2026-11-18-product-component-order-design.md`. There is no endpoint
or request field of its own: the order of `components` in `POST /products` and `PATCH /products/:id`
**is** the order, and every read returns components — and each component's materials — in it.

- **`Product.updateComponents(lines)` tells three cases apart**: the same lines (component and
  material ids, in order) — nothing changes, no event; **a reordering** — the same lines as a
  permutation, each component keeping its materials in their order
  (`Product.reordersComponents(lines)`) — the product's *own* lines are laid out in the new order
  (keeping the names they recorded) and `ProductComponentsReordered(productId, previousOrder,
  newOrder, componentIds)` is recorded (names before/after, ids in the new order); anything else —
  materials reordered within a component included — replaces the composition and records
  `ProductComponentsUpdated`.
- **The lock's one exemption.** A product edit whose name is unchanged and whose composition is a
  reordering skips the dependents check — for Management and the System Admin alike (a rule, not a
  System Admin exception). With a granted correction of the name the reorder rides along. Anything
  else on a product in use (a reorder plus an added component, a reorder plus Management's rename)
  is the ordinary 409 and nothing, order included, changes. `EditProductHandler` hands the new
  order to `RecordDependencies.editRecordInUse()` as `reorderedComposition`, which decides and,
  after the save, calls every `CompositionOrderPropagator` (see `src/framework/CLAUDE.md`):
  `manufacturing-instructions` and `boms` re-lay their standard and daily BOMs in the same
  transaction. audit-logging projects the event as the product's `Edited` entry with one
  `componentOrder` line.
- **Storage**: `product_component.position` and `product_material.position` (0-based, per
  parent), written from the array index by `toNestedCreate` in `product.repository.ts`, and every
  read of the composition orders by them (`COMPOSITION_INCLUDE`) — Prisma guarantees no order for
  an `include` without an `orderBy`. Migration `20261117205511_product_composition_position`
  backfilled existing rows from physical insertion order (`ctid`), best effort.
- `test/integration/product-component-order.int-spec.ts` pins it against Postgres.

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
  references (a product, standard BOM or daily BOM) gets the row error `material-in-use` — on the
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

## Composition resolves inside this module

A component or material name used in a product's composition must already be registered.
Registering or editing a product never creates a new `Component`/`Material`.
`ProductCompositionFactory` (`application/service/product-composition.factory.ts`) enforces this:
- For each component name it calls `ComponentRepository.findByName`, and for each material name
  `MaterialRepository.findByName`.
- A match's id is reused, whether it was registered for this product or an earlier, unrelated one
  (see below).
- A miss rejects the whole registration or edit with `ComponentNotRegistered`/
  `MaterialNotRegistered`, before any part of the request is persisted.

The resulting ids, and the already-validated names, are what get linked into
`ProductComponentLine`/`ProductMaterialLine`.

Because materials, components and products are one module, the factory reads the two repositories
directly. Until the merge, this lookup crossed a module boundary: it went through the `QueryBus`
by-name queries under its own dependency-cruiser carve-out. The queries and the carve-out are both
gone, and this module no longer reaches into any other.

Real-world raw-material/component vocabulary — "Copper", "Core", "Jacket" — is exactly the kind of
thing multiple products legitimately share rather than reinvent, so this by-name resolution is
global: it is not scoped to the product being registered/edited, nor to the current request. It is,
however, an *exact*-name match only — see "still resolves materials that only share a name with a
material of a different casing" in `product-composition.factory.spec.ts`.

## The read-side crossing from `manufacturing-instructions`

`manufacturing-instructions` clones a product's *current* composition when registering or editing
a manufacturing instruction, rather than referencing it live (see
`src/modules/manufacturing-instructions/CLAUDE.md` for why). It reads that composition through
`GetProductQuery`/`GetProductHandler` (`application/queries/get-product/`), dispatched on the
`QueryBus` and never through a direct call into this module's repository. The query returns the
same `ProductReadModel` that `ListProductsHandler` already builds
(`{ id, name, components: [{ id, name, materials: [{ id, name }] }] }`).

`.dependency-cruiser.cjs`'s `manufacturing-instruction-composition-factory-reuse-is-narrow` rule
pins `manufacturing-instructions`' own factory to importing exactly `get-product.query.ts` and
`product.read-model.ts` from this module, and nothing else. The only other code that knows this
module's shape is `audit-logging`'s event handlers, and they may import only `domain/events/*.ts`.

## Exceptions this module's HTTP layer has to translate

`infrastructure/http/exception.mapper.ts` (`ProductsExceptionMapper`) maps every one of this
module's exceptions. Their Problem Details are pinned by `exception.mapper.spec.ts` next to it.

- `MaterialNameAlreadyExists` / `ComponentNameAlreadyExists` — thrown when registering or renaming
  a material/component onto a name that is already taken. Both map to `409 Conflict`, with the name
  as `name`: the request conflicts with existing state.
- `MaterialCodeAlreadyExists` — the same for a material's code: `409 Conflict`, with the code as
  `code`. The two material 409s share one `oneOf` conflict response in the OpenAPI spec.
- `ProductMustHaveAtLeastOneComponent` / `ProductComponentMustHaveAtLeastOneMaterial` — the
  product's own invariants, checked by `assertCompositionInvariants` *before* any name resolution
  happens. Both map to `400 Bad Request`: they're a defect in the request's own content, not a
  conflict with existing state.
- `ComponentNotRegistered` / `MaterialNotRegistered` — thrown by
  `ProductCompositionFactory.resolveComponentId`/`resolveMaterialId` when a component/material name
  given in the request isn't registered. Both map to `400 Bad Request` for the same reason as the
  pair above: the request references something that doesn't exist, rather than conflicting with
  something that does.
- `ProductCompositionEntryNotFound` — see "Editing a product's composition" below. `400 Bad
  Request`.
- `ProductCompositionDuplicateEntry` / `ProductCompositionEntryClaimedTwice` (issue #136, domain
  exceptions in `domain/exceptions/`) — `400 Bad Request`, see the correction section above.
  `standard-weight-required` also answers `PATCH /products/:id`, but is `manufacturing-instructions`'
  exception and mapper. The route documents every 400 in one `oneOf`, since stacked
  `@ApiBadRequestResponse`s keep only one in the generated spec.
- The material import's seven (see its section above): `MaterialImportFileUnreadable`,
  `MaterialImportHasInvalidRows` (`rows`) and `MaterialImportEmpty` are 400s;
  `MaterialImportNotFound` a 404; `MaterialImportNotLatest`, `MaterialImportAlreadyReverted` and
  `MaterialImportNotRevertible` (`reason`) are 409s, all carrying `importId`. The last three are
  domain exceptions (`domain/exceptions/`), thrown by `MaterialImportReversion`/`MaterialImport`.
- **"name-empty" never reaches an exception at all.** `ComponentName.fromString`/
  `MaterialName.fromString` throw a plain `Error` on an empty name (see
  `src/framework/CLAUDE.md`'s note on `ValueObject`), which no `ExceptionMapper` matches — it would
  fall through to an unhelpful 500. This module avoids that by validating every nested component
  and material name with `class-validator` on `RegisterProductDto`/`UpdateProductDto` themselves,
  the same way a top-level `RegisterComponentDto`/`RegisterMaterialDto` does — so an empty nested
  name is rejected as an ordinary 400 validation error before `ProductCompositionFactory` ever
  builds a `ComponentName`/`MaterialName` from it.

## Editing a product's composition: reuse vs. by-name resolution

`PATCH /products/:id` accepts an optional `id` on every component and material entry
(`EditProductComponentInput`/`EditProductMaterialInput` in
`application/commands/product-component.input.ts`; registration keeps its id-less inputs, having
nothing to reconcile). `ProductCompositionFactory.reconcileComponentLines`, edit-only, branches per
entry:

- **No `id`** — resolved by name exactly like registration; an unregistered name is
  `ComponentNotRegistered`/`MaterialNotRegistered`.
- **An `id`** — must match an entry in *this* product's current composition (a material by id
  **within that component's** current materials), or the whole edit is
  `ProductCompositionEntryNotFound` (400) before any name resolution. A match reuses the existing
  line verbatim, never re-resolved by name.

- **A `replacesId`** (issue #136) — must match the current component (or a material of the
  entry's component — for a replacing component, of the one it replaces), else
  `ProductCompositionEntryNotFound`; the entry is resolved by name and replaces that line.

That is what lets a client resend an unchanged component to keep it, or add a material to an
existing one. **Renaming through a product edit is out of scope**: a reused entry keeps its recorded
name whatever `name` the request carries (the DTOs still require it, so new and reused entries share
one shape). Adding a rename would be a new capability, not a fix.

## Persistence

All seven tables live in `prisma/schema/products.prisma`: `material`, `component`, `product`,
`product_component` and `product_material`, plus `material_import` and `material_import_change`
(see the import section above). A product's composition is owned data, not a
reference. `product_component` and `product_material` are child tables of `product`. They store a
copy of the `componentId`/`name` and `materialId`/`name` that `ProductCompositionFactory`
resolved, not a foreign key into `component`/`material`. Those rows outlive the product that once
composed them (see `Product.delete()`'s doc comment). A product only ever remembers their id and
name, mirroring how `ProductComponentLine`/`ProductMaterialLine` model it in the domain layer.

`PrismaComponentRepository`/`PrismaMaterialRepository` pass `tx.component`/`tx.material`
directly as their `ModelDelegate`, but `PrismaProductRepository` cannot pass `tx.product`:
- A product's aggregate spans three tables, so its delegate is a small hand-written adapter. It
  loads and saves the nested shape (`ProductRecord`) that `ProductMapper` expects.
- A new composition is discarded in full, not merged (`Product.updateComponents()`). The
  delegate's `upsert` mirrors that literally, on every save: it deletes the product's existing
  `product_component` rows, which cascades to `product_material`, before recreating the
  composition the aggregate now holds, `position` included.

That delete-and-recreate opens no transaction of its own: the delegate is built per call from
`txHost.tx`, so it runs inside the transaction `PrismaEntityRepository.save()` opened, and commits
or rolls back together with the product's event subscribers (ADR 0007).
