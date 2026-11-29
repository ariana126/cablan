# Product tree — design

Feature: `acceptance-tests/specs/bom-registration/product-tree.feature` (16 rules, 40 scenarios)
plus the four "similar product in the tree" scenarios appended to
`acceptance-tests/specs/bom-registration/registring-product.feature`.
Stakeholder input: `.tmp/cablan_meeting_minutes.md` §2-1 to 2-4 — kept for context, **not**
followed literally; the Gherkin is the authority.

## Intent

Products today are a flat list of free-text names. The business wants them filed in a tree of
folders so that:

1. products can be **found** by family instead of scrolling one long list;
2. every product has a **code** built from its location (e.g. `02/003/4/001/7`) that people use;
3. a product's **full name follows a rule** (its path's names) instead of being typed freely;
4. **reporting by family** becomes possible later (out of scope now, but the model must not block it).

## Goals

- A tree of folders; folders and products sit side by side under any folder or at the root.
- Each node has a name and a code; full name = path names joined by a space, full code = path codes
  joined by `/`.
- Folder management: register, rename / re-code, move (with its subtree), delete (with its subtree).
- Product location: register at a chosen place, edit its own name/code, move.
- Locking that follows the product-wide rule (#94): only a product **in use** (one with a standard
  BOM) freezes itself and every ancestor folder.
- System Admin exceptions (approved by the product owner in the Gherkin session): correct the name
  or code of a folder or product in use, and move a product in use — both carried into every
  snapshot.
- Search in the tree; full name and full code wherever a product is picked or shown.
- One-time carry-over of existing products.

## Non-goals

- Materials and standard weights moving from the product to the MI (minutes §2-3 rule 27, §2-10).
- Production steps, MI title, MI code numbering, active/inactive MI (minutes §2-5 to §2-9).
- Brand rules (minutes rules 21–22).
- AND/OR family reports (minutes §2-14) — the model only has to allow them later (ancestor folders
  are queryable).
- Changing what a product's composition is or how it locks; the existing composition rules stand.

## Anti-goals

- A product's code silently changing after it is in use, through any path other than the System
  Admin's confirmed correction.
- A uniqueness rule that can be broken by two concurrent requests.
- A migration that leaves an existing product unreachable, drops its standard/daily BOMs, or
  renames anything other than duplicate names.

## Business rules (from the Gherkin session)

| # | Rule |
|---|---|
| R1 | Every node (folder or product) has a non-empty name and a non-empty code. |
| R2 | Under one parent (or the root), names are unique and codes are unique — folders and products **share** the namespace; name and code are checked separately. Same name/code in another branch is fine. |
| R3 | Full name = names along the path joined by one space (no de-duplication of repeated words); full code = codes joined by `/`. |
| R4 | A product's full name is unique across the whole tree (names may contain spaces, so two paths can collide). Full code is unique by construction (R2 + R5) but gets a backstop index too. |
| R5 | A code is free text without `/`; leading zeros kept; Persian/Arabic-Indic digits stored as English (names too, as today). |
| R6 | A product is always a leaf. A product may sit at the root. |
| R7 | A product's own name and code can be edited, and it can be moved, until it has a standard BOM. |
| R8 | A folder can be renamed, re-coded or moved while **no product below it** (any depth) has a standard BOM. Products below take the new full name/code. A move can't create a cycle or a sibling clash at the destination. |
| R9 | A folder can be deleted, with all its subfolders, only when **no product at all** is below it. The UI states the number of folders that will go and asks for confirmation; the delete is all-or-nothing. |
| R10 | System Admin: corrects the name/code of a folder or product in use with `applyToRelatedRecords`; the new full names/codes reach every standard BOM, daily BOM and order MI-code snapshot below. Uniqueness still holds. Without confirmation nothing is saved. |
| R11 | System Admin: moves a product in use with `applyToRelatedRecords`, carried into snapshots the same way. (Moving a *folder* in use is **not** an exception.) |
| R12 | Similar product opens with the source product's folder pre-selected; the user may change it. |
| R13 | Tree search by part of the full name or full code shows the matching products and their ancestor folders. |
| R14 | Standard BOM product picker, daily BOM list and daily BOM Excel export show the full name and full code. Everywhere else a product appears, its **full name** shows (through the `productName` snapshot); the code column is added only in those three places this round (user's decision). |
| R15 | Folder writes: Management, Factory Manager, System Admin — the same roles as product writes. |
| R16 | Carry-over: existing products move to the root with their current name and code `TMP-1`, `TMP-2`, … in registration order; their standard/daily BOMs stay attached. Duplicate names get a ` (2)`, ` (3)` suffix **in the carry-over only** — everywhere else a duplicate is refused. |

## Approaches considered

1. **Separate `ProductFolder` aggregate; product carries `folderId` + own name/code + stored full
   name/code.** *(Chosen by the user.)* Matches the repository-per-aggregate pattern of every module.
   The folder/product shared sibling namespace spans two tables, so the handler serialises writes
   under one parent with a lock and checks both tables; per-table unique indexes and global unique
   indexes on the product's full name/code are the backstops.
2. One shared `tree_node` table for folders and product leaves — DB-enforced sibling uniqueness, but
   two aggregates sharing a table fights the existing persistence pattern.
3. Path strings only, no folder records — rejected: empty folders and folder codes must exist on
   their own.

## Decisions

### Module and model

- Lives in **`products`** (the module already owns products and is the natural owner of their
  classification). New aggregate `ProductFolder`; `Product` gains location.
- `product_folder`: `id`, `parent_id` (nullable = root; FK to `product_folder` with no cascade),
  `name`, `code`, `created_at`, `updated_at`; `unique(parent_id, name)`, `unique(parent_id, code)`
  with `NULLS NOT DISTINCT` (Postgres 16).
- `product`: add `folder_id` (nullable, FK to `product_folder`, no cascade), `code`, `full_name`,
  `full_code`. `unique(folder_id, name)`, `unique(folder_id, code)` (`NULLS NOT DISTINCT`),
  `unique(full_name)`, `unique(full_code)`. `name` keeps meaning **the product's own segment**.
  `code`, `full_name`, `full_code` are nullable at the database level only so the carry-over test
  endpoint can create pre-tree rows (below); the domain always requires them.
- **Full name and code are stored, not computed at read time.** They are what other modules
  snapshot, what is indexed for uniqueness and what search matches; they are recomputed in the same
  transaction whenever a folder above them changes. Ancestors stay queryable through `parent_id`, which is
  what later family reports need.
- **Shared sibling namespace under concurrency:** every write that adds a child to, or renames /
  re-codes a child of, a parent takes `pg_advisory_xact_lock` on a key derived from the parent id
  (a fixed key for the root), then checks both `product_folder` and `product` for a clashing name
  and code. A move locks both the source and destination parents (in id order, to avoid deadlock).
  The unique indexes turn a race past the check into the same 409 (P2002 translation, as
  `MaterialCode` does).

### HTTP surface

All under the existing `products` controllers module; writes are `@Roles(management,
factory_manager, system_admin)`, reads `PRODUCTION_ROLES`.

**Folders** (`ProductFolderController`, tag `product-folders`):

| Method & route | Body | Response |
|---|---|---|
| `GET /product-folders` | — | `200 ProductFolderDto[]` — flat: `{ id, parentId: string \| null, name, code, fullName, fullCode }`, ordered by `fullName` |
| `POST /product-folders` | `{ parentId: string \| null, name, code }` | `201 { id }` |
| `PATCH /product-folders/:id` | `{ name, code, applyToRelatedRecords?: boolean }` | `204` |
| `POST /product-folders/:id/move` | `{ parentId: string \| null }` | `204` |
| `GET /product-folders/:id/deletion` | — | `200 { folderCount }` — the folder itself plus every descendant folder |
| `DELETE /product-folders/:id` | — | `204` — the whole subtree |

**Products** (existing routes, extended):

- `POST /products` gains **required** `code` and optional `folderId: string | null` (absent = root).
- `PATCH /products/:id` gains **required** `code` and optional `folderId: string | null` (absent =
  unchanged; `null` = root). A change of `folderId` is a move. `applyToRelatedRecords` (issue #110)
  now also covers a code change and a move by the System Admin.
- `ProductDto` (every product read) gains `code`, `folderId`, `fullName`, `fullCode`; `name` stays
  the own segment.

**Snapshots elsewhere:**

- `standard_bom.product_name`, `bom.product_name`, `order_mi_code.product_name` now hold the
  product's **full name** at write time. New columns `product_code` beside each hold the **full
  code**. Their DTOs gain `productCode` beside `productName` (standard BOM, daily BOM, daily BOM
  report rows, order MI-code entries). The daily BOM Excel export gains a «کد محصول» column next to
  «محصول» in both formats.
- The existing `CorrectionPropagator` for `Product` (issue #110) is extended to carry `fullName` and
  `fullCode`; a folder correction calls it once per product below the folder, in the same
  transaction.

### Problem types

| Status | Type | When | Extra |
|---|---|---|---|
| 400 | `validation-error` | empty name/code; `/` in a code (field `code`) | existing envelope |
| 404 | `product-folder-not-found` | unknown folder id (path or `parentId`/`folderId`) | `folderId` |
| 409 | `product-tree-name-taken` | sibling (folder or product) already has the name | `name` |
| 409 | `product-tree-code-taken` | sibling already has the code | `code` |
| 409 | `product-full-name-taken` | another product already has this full name | `fullName` |
| 409 | `product-cannot-have-children` | `parentId` / `folderId` names a product | `productId` |
| 409 | `product-folder-move-into-itself` | destination is the folder or one of its descendants | — |
| 409 | `record-has-dependents` | folder in use (recordType `ProductFolder`): `dependents: [{ kind: 'product-in-use', count, names: [full names] }, { kind: 'standard-bom', count, names: [MI codes] }]`; folder delete with products below: `[{ kind: 'product', count, names: [full names] }]`; product in use: unchanged from today | #94 envelope |

The folder lock and delete go through the framework's `RecordDependencies` with a `DependentsProbe`
for `ProductFolder` registered in `products` (it gathers descendant products and asks the existing
`Product` probes), so the frontend's `recordHasDependentsMessage()` renders them unchanged.

### Audit (ADR 0007)

recordType `ProductFolder`: `Registered`, `Edited` (name/code before→after), `Moved` (parent full
name before→after), `Deleted` (one entry per deleted folder, same transaction). Product: the
existing `Edited`/`Renamed` entries carry code changes; a move is `Moved`. Exact event class names
are the backend's call.

### Carry-over (R16)

- One Prisma migration adds the columns/tables; a second, idempotent `product_tree_backfill`
  migration (one `DO` block) gives every product with `code IS NULL` code `TMP-<n>` (n continuing
  after the highest existing `TMP-` number, ordered by `created_at`, then `id`), `folder_id NULL`,
  `full_name` = name (suffixed ` (k)` for the k-th duplicate in that order) and `full_code` = code,
  and rewrites the three snapshot tables' `product_name`/`product_code` from it.
- Test stack only, following `BomsTestingModule`: `POST /api/testing/products/legacy-products`
  `{ name, components }` → `201 { id }` creates a pre-tree product (null code/full name);
  `POST /api/testing/products/tree-backfill` → `204` runs the backfill migration's SQL read from
  `prisma/migrations`, so test and deploy cannot drift.

### UI

- `/products` becomes a **tree** (Angular Material `mat-tree`, RTL): each folder row shows name and
  code with expand/collapse; each product row its name, code and full code. A search box
  («جستجو در محصولات») filters client-side by part of the full name or full code, keeping
  ancestors. A toolbar «پوشه جدید» / «محصول جدید» adds at the root; each row's menu offers, by kind:
  folder — «پوشه جدید در اینجا», «محصول جدید در اینجا», «ویرایش», «انتقال», «حذف»; product —
  «ویرایش», «انتقال», «تعریف محصول مشابه», «حذف».
- The product form gains «کد» and a «پوشه» picker (a folder autocomplete over full names, empty =
  root); similar product pre-selects the source's folder.
- «انتقال» opens a destination picker (folder autocomplete plus «ریشه»).
- Folder «حذف» first reads `GET /product-folders/:id/deletion` and confirms «N پوشه حذف خواهند شد».
- Refusals render in the open dialog via `recordHasDependentsMessage()`; the System Admin's
  correction confirmation is the existing stacked dialog (issue #110).
- The standard BOM form's product picker shows «<full name> — <full code>» and filters by either.
- The daily BOM list and both export formats gain a product code column.

### UI-voiced scenarios

Per the suite's grammatical-voice rule, active `When`s go through the browser: register folder /
product, edit, move, delete with confirmation and cancel, the System Admin's corrections and move
(with and without confirmation), search, the standard BOM picker, the daily BOM list, the Excel
export, and the four similar-product scenarios. `تلاش …` attempts, preconditions, the carry-over
and every fact go through the API.

## Risks

- **Existing automation registers products without a code.** Every API precondition and UI
  registration across the suite must now supply one; QA gives a default unique code where a step
  names none.
- **`product_name` now means full name in three other modules.** Existing products are at the root
  after carry-over, so their full name equals their old name — existing scenarios read the same.
- **Fan-out of a folder correction** over many products is one transaction; acceptable at current
  data sizes.
- **Reads that list products by name** (pickers in orders, dashboard grouping) keep working because
  `productName` snapshots now hold the full name, which is unique.
- **Writes during the deploy.** A product written by the old backend after the new one ran the
  carry-over would stay without a code. Not a risk in practice: the product owner confirmed
  Darkube stops the old pod before starting the new one, so the backfill migration runs with no
  old writer alive. Staging runs a single stack.

## Calls made by the orchestrator (check these)

- **Similar product copies the code too.** In another folder the copy just works; in the same
  folder the name and code both clash, and the backend checks the **name first**, so the refusal is
  `product-tree-name-taken` (the Gherkin's «تکراری بودن نام»). The order "name, then code, then full
  name" holds for every tree write.
- **Search matches products only** (by part of their full name or full code) and shows their
  ancestor folders; a folder never matches on its own name or code.
- **Carry-over suffix lands on `name` as well as `full_name`** (at the root they are the same), and
  skips a suffix already taken by an existing product («X (2)» exists → «X (3)»).

## Left to the builder

Event class names, Angular component split, the exact advisory-lock key derivation, the migration
names, and how the folder probe composes the existing `Product` probes.
