# Product Tree Implementation Plan

> **For agentic workers:** executed through `/develop-feature` — `qa-engineer`, `backend-engineer`
> and `frontend-engineer` each take their own section. Every agent invokes
> `superpowers:test-driven-development`. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** File products in a tree of folders whose path builds each product's full name and full
code, with dependency-based locking, System Admin corrections, search and a one-time carry-over.

**Architecture:** A new `ProductFolder` aggregate in the `products` module beside `Product`, which
gains `folderId`, `code` and stored `fullName`/`fullCode`. Folder changes recompute the full
name/code of every product below in one transaction; System Admin corrections fan out through the
existing `Product` `CorrectionPropagator`. Frontend `/products` becomes a `mat-tree`.

**Tech Stack:** NestJS + Prisma + Postgres 16 (DDD + CQRS), Angular 21 + Material 3 (signals,
zoneless), Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-11-28-product-tree-design.md` — read it first; this plan
does not repeat its rules (R1–R16) or its rationale.

## Global Constraints

- Gherkin is read-only: `acceptance-tests/specs/bom-registration/product-tree.feature` and the last
  rule of `registring-product.feature` («محصول مشابه به طور پیش فرض در همان پوشه …»).
- Uniqueness check order on every tree write: **sibling name → sibling code → product full name**.
- Full name separator: one ASCII space. Full code separator: `/`. Codes: trimmed, `toAsciiDigits`,
  must not contain `/`, leading zeros kept. Names: trimmed, `toAsciiDigits`.
- Writes: `management`, `factory_manager`, `system_admin`. Reads: `PRODUCTION_ROLES`.
- Every write records its audit entry in the same transaction (ADR 0007).
- The `(k)` duplicate suffix exists **only** in the carry-over migration.
- System Admin exceptions are exactly: correct a folder's or product's name/code in use; move a
  product in use. A folder in use is never moved, by anyone.
- User-facing text is Persian; frontend RTL; design-system tokens only (`make lint-styles`).

## Review Focus

1. **Concurrent sibling writes** — two requests adding «مس» under the same parent at once: exactly
   one 201, one 409 `product-tree-name-taken` (backend integration test, Task B4).
2. **Folder vs product under the same parent** — a product «مس» beside a folder «مس» is refused in
   both directions, by name and by code (backend unit tests, Task B2).
3. **Deep fan-out** — renaming a folder three levels above two products rewrites both products'
   `full_name`/`full_code` and (System Admin) every snapshot; nothing else changes (integration
   test, Task B4).
4. **Moving into a descendant** — `POST /product-folders/:a/move { parentId: <grandchild of a> }`
   is 409 `product-folder-move-into-itself` and changes nothing (unit test, Task B2).
5. **Carry-over idempotence and suffix collisions** — running the backfill twice changes nothing
   the second time; existing «X», «X», «X (2)» become «X», «X (3)», «X (2)» (integration test,
   Task B5).

---

## Contract (shared by all three agents — field names are binding)

### Folders

```
GET    /api/product-folders                 → 200 ProductFolderDto[]  (ordered by fullName)
POST   /api/product-folders                 body CreateProductFolderDto   → 201 { id: string }
PATCH  /api/product-folders/:id             body UpdateProductFolderDto   → 204
POST   /api/product-folders/:id/move        body MoveProductFolderDto     → 204
GET    /api/product-folders/:id/deletion    → 200 ProductFolderDeletionDto
DELETE /api/product-folders/:id             → 204
```

```ts
ProductFolderDto         { id: string; parentId: string | null; name: string; code: string; fullName: string; fullCode: string }
CreateProductFolderDto   { parentId: string | null; name: string; code: string }
UpdateProductFolderDto   { name: string; code: string; applyToRelatedRecords?: boolean }
MoveProductFolderDto     { parentId: string | null }
ProductFolderDeletionDto { folderCount: number }
```

### Products (extended)

```ts
// POST /api/products — RegisterProductDto gains:
code: string;                       // required
folderId?: string | null;           // absent or null = root
// PATCH /api/products/:id — UpdateProductDto gains:
code: string;                       // required
folderId?: string | null;           // absent = unchanged, null = root, else move
// applyToRelatedRecords (issue #110) now also covers code change and move
// ProductDto (every product read) gains:
code: string; folderId: string | null; fullName: string; fullCode: string;   // `name` = own segment
```

### Snapshots

```ts
// StandardBomDto, daily BOM DTOs (GET boms/:id, POST boms/report rows, dashboard rows), order MI-code entries:
productName: string;   // now the product's full name
productCode: string;   // new — the product's full code
```
Daily BOM Excel export: column «کد محصول» immediately after «نام محصول», both formats (`exporting-bom.feature` pins it). Daily BOM list: column «کد محصول» right after «نام محصول» (`reporting-bom.feature` pins the exact column list).

### Problem types

| Status | `type` slug | Extra members |
|---|---|---|
| 400 | `validation-error` | field `name` / `code` (empty, or `/` in code) |
| 404 | `product-folder-not-found` | `folderId` |
| 409 | `product-tree-name-taken` | `name` |
| 409 | `product-tree-code-taken` | `code` |
| 409 | `product-full-name-taken` | `fullName` |
| 409 | `product-cannot-have-children` | `productId` |
| 409 | `product-folder-move-into-itself` | — |
| 409 | `record-has-dependents` | `recordType: 'ProductFolder'`; `dependents` kinds `product-in-use` (names = product full names), `standard-bom` (names = MI codes), `product` (names = product full names, on delete) |

### Test-stack endpoints (`NODE_ENV=test` only, no auth)

```
POST /api/testing/products/legacy-products  body { name: string; components: ProductComponentInput[] } → 201 { id }
POST /api/testing/products/tree-backfill    → 204
```

---

## Backend (`backend-engineer`)

### Task B1: Schema and migrations

**Files:**
- Modify: `backend/prisma/schema/products.prisma`, `manufacturing-instructions.prisma`, `boms.prisma`
- Create (via `make migrate`/`prisma migrate dev`): `<ts>_product_tree`, `<ts>_product_tree_backfill`

- [ ] Add `ProductFolder` (`product_folder`: `id`, `parent_id` → self FK `onDelete: Restrict`,
  `name`, `code`, timestamps; `@@unique([parentId, name])`, `@@unique([parentId, code])`).
- [ ] Add to `Product`: `folderId` (`folder_id`, FK `Restrict`), `code`, `fullName` (`full_name`),
  `fullCode` (`full_code`), all nullable in the database; `@@unique([folderId, name])`,
  `@@unique([folderId, code])`, `fullName @unique`, `fullCode @unique`.
- [ ] Hand-edit the generated `_product_tree` SQL so the four composite uniques are
  `UNIQUE NULLS NOT DISTINCT` (Prisma cannot express it); note that in the schema comment.
- [ ] Add `productCode` (`product_code`, nullable) beside `productName` on `standard_bom`, `bom`,
  `order_mi_code`.
- [ ] `_product_tree_backfill`: one idempotent `DO` block per the spec's Carry-over section (codes
  `TMP-<n>` by `created_at, id`, continuing after the highest existing `TMP-` number; `(k)` suffix
  on `name` and `full_name` skipping taken names; snapshots' `product_name`/`product_code`
  rewritten from the product).

### Task B2: Domain

**Files:**
- Create: `domain/product-folder.aggregate.ts` (+ `.spec.ts`), `domain/value/tree-node-name.vo.ts`,
  `domain/value/tree-node-code.vo.ts`, `domain/value/product-path.vo.ts`,
  `domain/service/product-tree-placement.ts`, events in `domain/events/`, exceptions in
  `domain/exceptions/`
- Modify: `domain/product.aggregate.ts` (+ spec), `domain/value/product-name.vo.ts`

**Interfaces — Produces:**
- `TreeNodeCode.fromString(raw: string): TreeNodeCode` — throws on empty or `/`.
- `ProductPath.of(ancestors: { name: string; code: string }[], own: { name: string; code: string }): { fullName: string; fullCode: string }`.
- `ProductFolder.register({ parentId, name, code })`, `.edit(name, code)`, `.moveTo(parentId, ancestorIdsOfDestination: string[])` — throws `ProductFolderMoveIntoItself` when `this.id` is the destination or among its ancestors.
- `ProductTreePlacement.assertFree(siblings: { kind: 'folder' | 'product'; id: string; name: string; code: string }[], candidate: { id?: string; name: string; code: string })` — name first, then code; ignores `candidate.id`.
- `Product` gains `folderId`, `code`, `fullName`, `fullCode`, `place(path)`, `moveTo(folderId, path)`, `changeCode(code, path)`.
- Exceptions: `ProductTreeNameTaken(name)`, `ProductTreeCodeTaken(code)`, `ProductFullNameTaken(fullName)`, `ProductCannotHaveChildren(productId)`, `ProductFolderMoveIntoItself`, `ProductFolderNotFound(folderId)`.
- Events: `ProductFolderRegistered`, `ProductFolderEdited`, `ProductFolderMoved`, `ProductFolderDeleted`, `ProductMoved`.

- [ ] Tests first: `ProductPath` ("شبکه UTP مس 0.42 LEGRAND" / "02/003/4/001/7"; repeated word
  kept; root product = own name/code); `TreeNodeCode` (`"002"` kept, `"۰۰۱"` → `"001"`, `"02/1"`
  throws, `"  "` throws); `ProductTreePlacement` (all four folder/product combinations, name before
  code); `ProductFolder.moveTo` into itself and into a grandchild throws.

### Task B3: Application

**Files:** `application/commands/{register-product-folder,edit-product-folder,move-product-folder,delete-product-folder}/`,
`application/queries/{list-product-folders,get-product-folder-deletion}/`; modify
`register-product`, `edit-product`, `list-products`, `get-product`.

- [ ] Every write handler: `UnitOfWork` → advisory lock on the parent(s) (port
  `ProductTreeLock.lockParents(parentIds: (string | null)[])`, ordered) → load siblings
  (`ProductTreeRepository.siblingsOf(parentId)`) → `ProductTreePlacement.assertFree` → full-name
  check → save → recompute descendants (`ProductTreeRepository.productsBelow(folderId)`).
- [ ] Folder edit/move: `RecordDependencies.assertNoDependents('ProductFolder', id)` unless the
  System Admin's granted correction (edit only); a granted correction calls
  `editRecordInUse()` and propagates each product below through the `Product` propagator.
- [ ] Product edit: code change and `folderId` change join name as correctable fields for the
  System Admin; otherwise #94's 409 when in use.
- [ ] Delete folder: 409 `record-has-dependents` kind `product` when any product is below;
  otherwise delete the subtree bottom-up, one `ProductFolderDeleted` per folder.
- [ ] `parentId`/`folderId` naming a product → `ProductCannotHaveChildren`; unknown →
  `ProductFolderNotFound`.
- [ ] Unit tests per handler with in-memory fakes, covering every rule the Gherkin names.

### Task B4: Infrastructure

**Files:** `infrastructure/http/controllers/product-folder/` (controller + DTOs per Contract),
extend product DTOs, `infrastructure/persistence/` (Prisma repositories, `PrismaProductTreeLock`
via `pg_advisory_xact_lock(hashtext('product-tree:' || coalesce(parent_id,'root')))`,
`ProductFolder` `DependentsProbe`, P2002 → the 409s), exception mapper entries, extend
`products-correction.propagator.ts` and the `manufacturing-instructions`/`boms` propagators for
`productCode`; snapshot writers in those modules copy `fullName`/`fullCode` at write time;
`boms` daily BOM export adds «کد محصول»; `ProductsTestingModule` with the two test endpoints
(backfill SQL read from `prisma/migrations` at run time, like `order-backfill.ts`).

- [ ] Integration tests (`test/integration/product-tree.int-spec.ts`): Review Focus 1 and 3;
  folder delete is all-or-nothing; audit entry commits with the change.
- [ ] `make generate-swagger`; `make lint-architecture` clean.

### Task B5: Carry-over integration test

- [ ] `test/integration/product-tree-backfill.int-spec.ts`: Review Focus 5; standard BOM and daily
  BOM of a legacy product carry `productName`/`productCode` = `"کابل NYY"`/`"TMP-1"`.

---

## QA (`qa-engineer`)

### Task Q1: Business Flow for `product-tree.feature` and the four similar-product scenarios

**Files:** `step-definitions/bom-registration/product-tree.steps.ts`; extend
`registring-product.steps.ts`; `screenplay/bom-registration/{product-tree,product-folders,product-tree-search,product-tree-correction,product-tree-carry-over}.ts`.

- [ ] Paths are written `"A › B › C"`; parse with `›` (U+203A) surrounded by spaces. A product is
  named by its full path, its folder by the path without the last segment.
- [ ] Doors per the design's "UI-voiced scenarios": active `When`s through the browser; «تلاش …»,
  every `Given` and every fact through the API; facts read by یاشار (or another observer when
  یاشار acted, `performAsAnObserverOtherThanTheActor`).
- [ ] «وقتی درخت محصولات راه اندازی می شود» → `POST testing/products/tree-backfill`; its legacy
  preconditions → `POST testing/products/legacy-products`, a minute apart for `created_at` order.
- [ ] Refusal `Then`s assert the Persian message in the dialog (UI) or the problem `type` from
  the Contract (API), dispatching on `refusal-door-context.ts`.

### Task Q2: Technical layer and suite-wide product registration

- [ ] `RegisterProduct.viaApiUsing` / `.using` send `code` — when a step names none, a unique
  default (`P-<n>` per scenario). Every existing precondition keeps passing.
- [ ] Lean Page Objects: `screenplay/ui/product-tree-page.ts` (locators below, `ASSUMPTION` until
  the frontend lands), extend `products-page.ts`/`standard-boms-page.ts`/`bom-reports-page.ts`.
- [ ] `npx cucumber-js --dry-run` proves no step is undefined or ambiguous; `make typecheck`,
  `make lint` clean.

**Locator contract (frontend matches these):**
- Tree: `role="tree"` named «درخت محصولات»; each node `role="treeitem"` named by its own name.
- Search: textbox labelled «جستجو در محصولات».
- Toolbar buttons: «پوشه جدید», «محصول جدید». Node menu button: «گزینه‌های <name>»; menu items:
  «پوشه جدید در اینجا», «محصول جدید در اینجا», «ویرایش», «انتقال», «تعریف محصول مشابه», «حذف».
- Folder dialog: heading «پوشه جدید» / «ویرایش پوشه»; fields «نام», «کد»; submit «ثبت».
- Product form: existing fields plus «کد» and «پوشه» (combobox, empty = root).
- Move dialog: heading «انتقال <name>»; combobox «مقصد» with option «ریشه»; submit «انتقال».
- Folder delete confirmation: text «<N> پوشه حذف خواهند شد»; buttons «حذف», «انصراف».
- Standard BOM form product combobox options: «<fullName> — <fullCode>».
- Daily BOM list column header «کد محصول».

---

## Frontend (`frontend-engineer`)

### Task F1: Core

**Files:** `frontend/src/app/core/products/` — `product-folders.gateway.ts`, extend
`products.gateway.ts`, `product-tree.ts` (pure: builds the tree from `ProductFolderDto[]` and
`ProductDto[]`; `filterProductTree(tree, term)` keeps matching products — by `fullName` or
`fullCode` substring — and their ancestors; folders never match on their own).

- [ ] Vitest specs for `filterProductTree`: «LEGRAND», «UTP مس», «003/4», «TMP» cases from the
  Gherkin's search outline.

### Task F2: Products page as a tree

**Files:** `frontend/src/app/features/products/` — `products-page.ts` (tree), `product-folder-dialog.ts`,
`move-tree-node-dialog.ts`, `confirm-delete-folder-dialog.ts`; extend `product-form-dialog.ts`
(«کد», «پوشه», similar-product pre-selection and code copy).

- [ ] Markup per QA's locator contract; refusals through `recordHasDependentsMessage()` and
  `server-errors.ts` (Persian messages for the Contract's new problem types); System Admin
  correction confirmation reused from issue #110.
- [ ] Register new dialogs' states in `a11y/accessibility.spec.ts`; `make lint-accessibility` via CI.

### Task F3: Product display elsewhere

- [ ] Standard BOM form product picker: autocomplete with options «<fullName> — <fullCode>»,
  filtering by either.
- [ ] Daily BOM list: column «کد محصول» from `productCode`.

---

## Order of work

B1–B2 and Q1 in parallel → B3 → B4–B5 → `make sync-api-contract` → F1–F3 → guardrails via a
`wip/product-tree` CI dispatch (CLAUDE.local.md).
