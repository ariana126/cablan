# Product classification implementation plan

> **For agentic workers:** executed through `/develop-feature`: one agent per project, each taking its
> own section with `superpowers:test-driven-development`. Only the orchestrator commits.

**Goal:** products are registered by family and attribute values; the system builds folders, codes and names.

**Architecture:** two new aggregates in the `products` module; folders become a projection of
products; structure changes are planned, confirmed, then applied in one transaction.

**Tech stack:** NestJS + Prisma + Postgres 17, Angular 21 + Material, Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-15-product-classification-design.md`. Read it first.

## Global constraints

- Gherkin is read-only. User-facing text is Persian, RTL.
- Names: trimmed, digits to English, non-empty, unique (families; attributes; values in an attribute).
- Codes `01`–`99` as in issue #148; temporary codes are `TMP-<n>`, uppercase.
- Work only in this worktree. An own Compose stack is named `<default>-i149`.

## Review focus

1. Two concurrent registrations in one new branch create each folder once (integration).
2. A reorder where one new parent would hold over 99 folders is refused whole, changing nothing (unit).
3. Adding an attribute before one with branch-specific lists keeps those lists valid (unit).
4. A value shown in one branch and hidden in another, after a reorder merges them (unit).
5. Carry-over of nested, in-use, empty-phrase and already-starred products: no name or code clash (integration).

## Contract (binding field names; all under `/api`)

```ts
// reads: PRODUCTION_ROLES
GET /product-attributes → [{ id, name, values: [{ id, name }] }]
GET /product-families   → [{ id, name, productCount: number,
    attributes: [{ id, name }],            // tree order
    nameOrder: string[],                   // attribute ids
    allowedValues: [{ attributeId, branch: string[] | null, // value ids of every earlier attribute; null = all branches
                      values: [{ valueId, name, showInName: boolean }] }] }]
GET /products           → existing fields (name, code, folderId, fullName, fullCode, naming) plus NEW
    familyId: string | null, familyName: string | null,
    attributes: [{ attributeId, attributeName, valueId, valueName }]   // tree order, [] when unclassified
    // name: '' when automatic, the full name when manual
GET /product-folders    → unchanged

// structure writes: System Admin, Factory Manager. `confirmed?: boolean` (default false)
POST   /product-attributes                     { name } → 201 { id }
PATCH  /product-attributes/:id                 { name } → 204
DELETE /product-attributes/:id                 → 204
POST   /product-attributes/:id/values          { name } → 201 { id }
PATCH  /product-attributes/:id/values/:valueId { name, confirmed? } → 204
DELETE /product-attributes/:id/values/:valueId → 204
POST   /product-families                       { name, attributeIds: string[], nameOrder?: string[] } → 201 { id }
PATCH  /product-families/:id                   { name?, treeOrder?: string[], nameOrder?: string[], confirmed? } → 204
DELETE /product-families/:id                   → 204
PUT    /product-families/:id/allowed-values    { attributeId, branch: string[] | null,
                                                 values: [{ valueId, showInName }] | null, confirmed? } → 204
       // replaces that list; null drops a branch's own list; `branch` is null for the first attribute
POST   /product-families/:id/attributes        { attributeId, position?: number,   // 0-based tree index, default last
                                                 values: [{ valueId, showInName }], // allowed in all branches
                                                 productValues: [{ productId, valueId }], confirmed? } → 204
DELETE /product-families/:id/attributes/:attributeId → 204

// products: System Admin, Management, Factory Manager
POST  /products      { familyId, values: [{ attributeId, valueId }], naming?: 'automatic'|'manual', name? } → 201 (product read body)
PATCH /products/:id  { naming?, name?, code?, applyToRelatedRecords? } → 204
PATCH /product-folders/:id { code, applyToRelatedRecords? } → 204      // System Admin
// REMOVED: folderId on POST/PATCH /products (400 unknown property); POST /product-folders,
// POST /product-folders/:id/move, GET /product-folders/:id/deletion, DELETE /product-folders/:id (404)
```

| Status | slug | extra members | when |
|---|---|---|---|
| 400 | `validation-error` | field `name` | empty name; manual without a name; a name for an automatic product |
| 400 | `validation-error` | field `naming` | automatic for an unclassified product |
| 400 | `product-attribute-value-missing` | `attributeName` | first attribute without a value |
| 400 | `product-attribute-value-not-allowed` | `attributeName`, `valueName` | value not allowed in that branch |
| 404 | `product-family-not-found`, `product-attribute-not-found` | `familyId` / `attributeId` | |
| 409 | `product-family-name-taken`, `product-attribute-name-taken`, `product-attribute-value-name-taken` | `name` | |
| 409 | `product-full-name-taken` | `fullName` | existing; registering or editing one product |
| 409 | `product-full-names-clash` | `products: string[]` (current full names) | structure change |
| 409 | `product-classification-change-unconfirmed` | `products: [{ id, fullName, newFullName, fullCode, newFullCode, path: string[], newPath: string[], inUse: boolean }]` | any caller, not confirmed |
| 409 | `product-family-attribute-values-missing` | `attributeName`, `products: string[]` | add attribute |
| 409 | `product-family-structure-too-large` | none | reorder |
| 409 | `product-family-structure-incomplete` | `branches: string[]` («مس › 0.52», at most 10) | reorder of a family with branch lists while some branch leads to no value of the last attribute |
| 409 | `record-has-dependents` | `recordType` `ProductFamily` \| `ProductAttribute` \| `ProductAttributeValue`; `dependents` | removals: kind `product` (names = full names) or `product-family`; structure change by a non-admin: kinds `product-in-use` and `manufacturing-instruction`, as `ProductFolderDependentsProbe` answers |
| 409 | `product-tree-code-taken`, `product-tree-parent-full` | existing | |

Test stack only, no auth (`testing/products/…`):

```ts
POST legacy-folders           { name, code, parentId? } → 201 { id }          // kept
POST legacy-products          { name, code?, folderId? } → 201 { id }         // kept; unclassified, manual, full name from its path
POST classification-carry-over  (no body) → 204                               // runs the migration's own SQL; replaces tree-code-backfill
```

## Backend

- [ ] **B1 domain.** `ProductAttribute`, `ProductFamily` (allowed lists, `valuesAllowedIn(branch)`,
  name and path of a set of values, reorder, add, remove), `Product` classified or not, naming
  `automatic`. Unit specs take the approved examples' values.
- [ ] **B2 placement.** Folders created on registration and pruned on deletion; code edits only.
- [ ] **B3 structure changes.** One planner producing the before/after of every affected product, used
  by every structure handler; check order as design rule 4; propagation as `EditProductFolderHandler`.
- [ ] **B4 remove** the folder register/move/delete/rename handlers, routes and events nobody records.
  Keep audit-logging able to show old entries.
- [ ] **B5 infrastructure.** Schema, hand-checked migrations (schema, then `product_classification_carry_over`),
  repositories, controllers, exception mapper, testing endpoints, OpenAPI.
- [ ] **B6 audit-logging** handlers for the two new record types; route-roles spec; integration specs
  for Review focus 1 and 5 and for a confirmed reorder's atomicity.

## Frontend

- [ ] **F1 core.** `core/products/`: attributes and families gateway; pure helpers for allowed values
  in a branch and the automatic name; permission `canManageProductClassification`; problem types.
- [ ] **F2 page** `/product-classification`, «طبقه‌بندی محصولات» in «اطلاعات پایه» after «محصولات»
  (System Admin, Factory Manager), with sections «خانواده‌ها» and «ویژگی‌ها»; and the family page
  `/product-classification/families/:id` with «ترتیب در درخت», «ترتیب در نام» and «مقادیر مجاز».
- [ ] **F3 confirmation** dialog «تایید تغییر محصولات» listing old → new names, «تایید و اعمال» / «انصراف»;
  it says when related records change too.
- [ ] **F4 product form.** «خانواده محصول», then one select per attribute labelled with its name, offering
  only what the branch allows; changing one clears later choices no longer allowed; «نحوه نام‌گذاری»
  «خودکار» / «دستی»; a live «نام کامل» preview; similar product prefilled. On edit, family and values
  are read-only.
- [ ] **F5 tree.** No folder add, rename, move or delete; «ویرایش کد» on a folder for the System Admin;
  `TMP-<n>` sorted last; product details show family and attribute values.
- [ ] **F6 audit labels** and accessibility routes.

### Accessible names (shared by QA and the frontend)

| Where | Names |
|---|---|
| Classification page | buttons «خانواده جدید», «ویژگی جدید», «مقدار جدید برای <ویژگی>», «تغییر نام مقدار <مقدار>», «حذف مقدار <مقدار>»; link <خانواده> opens its page |
| Family dialog | textbox «نام خانواده»; select «افزودن ویژگی» appending to a list; «ذخیره» |
| Attribute and value dialogs | textbox «نام ویژگی» / «نام مقدار»; «ذخیره» |
| Family page, orders | regions «ترتیب در درخت» and «ترتیب در نام»; buttons «بالا بردن <ویژگی>», «پایین بردن <ویژگی>», «ذخیره ترتیب» |
| Family page, attributes | «افزودن ویژگی», «برداشتن ویژگی <ویژگی>» |
| Add-attribute dialog | selects «ویژگی», «جایگاه در درخت» («پس از <ویژگی>» / «ابتدا»); checkbox per allowed value, checkbox «نمایش <مقدار> در نام»; one select per product labelled with its full name; «ذخیره» |
| Allowed values | region «مقادیر مجاز»; select «ویژگی»; select «شاخه» («همه شاخه‌ها» or «مس › 0.52»); checkbox per value; checkbox «نمایش <مقدار> در نام»; «ذخیره مقادیر» |
| Product form | as F4; «ذخیره» |

## QA

- [ ] **Q1 fixtures.** A product named with no family in any feature is a manually named product of one
  default family, created on first need through the public API; products with an untypeable code use
  `legacy-products`. «کابل شبکه …» names of the approved background use that family, created when the
  scenario doesn't define it.
- [ ] **Q2 steps** for the three feature files, the door chosen by grammatical voice.
- [ ] **Q3 remove** folder registration, move and deletion vocabulary; no unused step definitions.

## Order

QA and backend in parallel on this contract; then `make sync-api-contract`; then the frontend; code
review; CI; docs; retro; commits.
