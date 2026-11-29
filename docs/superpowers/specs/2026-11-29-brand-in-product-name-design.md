# Brand in the product name — design

Issue #142. Approved Gherkin: `acceptance-tests/specs/bom-registration/brand-in-product-name.feature`
(new), plus the changed `registring-standard-bom.feature`, `exporting-bom.feature`, and the brand
column/filter removed from `reporting-bom.feature`, `reporting-standard-bom.feature`,
`exporting-standard-bom.feature` (the stakeholder's approved assumption 5).

## Capability

A brand stops being a property of a standard BOM and becomes part of the product's name. A product
with another brand is another product. Existing data is carried over once: each standard BOM's
brand moves to the end of its product's name, a product with several brands is split into one
product per brand, and anything the rules don't settle is marked with a trailing ` *`.

## Scenarios

`brand-in-product-name.feature` — none is UI-voiced: the `When` («برند آنالیزهای استاندارد به نام
محصولات منتقل می شود») is the one-time carry-over, and every `Then` is a fact. **API-only**.

- محصولی با یک برند
- چند آنالیز استاندارد با یک برند یک محصول می مانند
- برند حتی اگر در نام محصول باشد دوباره اضافه می شود
- محصولی که آنالیز استاندارد ندارد تغییر نمی کند
- محصولی با دو برند
- آنالیزهای روزانه و سفارش های قبلی حفظ می شوند
- نام جدید با نام محصول دیگری در همان پوشه تکراری می شود
- برندهایی که فقط در حروف بزرگ و کوچک فرق دارند

The changed scenarios elsewhere (brand rows dropped from the in-use outlines, the factory manager
now tries the standard length, the System Admin's correction no longer covers the brand, the
similar standard BOM has no brand to change, the export after a correction) keep their existing
doors. Removing the brand from the product touches the UI (standard BOM form, lists, filters, the
similar-BOM form), so the frontend has work even though the new feature is API-only.

## The slice

### Brand removed everywhere

- `standard_bom.brand` is renamed `legacy_brand` and made nullable. Only the carry-over reads it and
  only the test stack still writes it. The domain (`ManufacturingInstruction`), commands, DTOs, read
  models, report columns, filters and both Excel exports lose `brand`.
- `bom.brand` is dropped. A daily BOM's brand is visible only through its `productName` snapshot.
- The System Admin's standard BOM correction (issue #126) no longer propagates a brand.
- The audit log keeps old entries that recorded a brand change. The frontend's field label for
  `brand` («برند») stays, so they still render.

### Carry-over

Two migrations:

1. `brand_into_product_name_schema`: rename `standard_bom.brand` → `legacy_brand`, `DROP NOT NULL`;
   drop `bom.brand`.
2. `brand_into_product_name` (suffix `_brand_into_product_name`): one idempotent `DO` block. The test
   stack re-runs the same SQL from `prisma/migrations`, the same arrangement as
   `product-tree-backfill.ts`.

The rules, for every product P that has standard BOMs with `legacy_brand IS NOT NULL`:

- The brand is trimmed and grouped **exactly**: `legrand` and `LEGRAND` are two groups. Groups are
  ordered by their first standard BOM's `created_at`, then `id`.
- A **case-only clash**: if two of P's groups are equal after `lower()`, each of them is flagged.
- **One group**: P is renamed `P.name || ' ' || brand`. Its id, code and folder stay.
- **Several groups**: the first group keeps P's row (renamed), and each later group gets a new
  product in P's folder with a copy of P's composition (components and materials, positions
  included). **Every product of a split** gets a temporary code `TMP-B<n>`, P included. `n` runs on
  from the highest `TMP-B` number in use, in the order of products (P's `created_at`, `id`), then
  group order. `full_name` and `full_code` are recomputed the way the product tree computes them
  (folder full name/code + own segment).
- **Star**: the name gets a trailing ` *` when its group is flagged, or when the new name is
  already taken by another product or folder under the same parent. In that case ` *` is appended
  again until it is free. The other record is left unchanged.
- The standard BOMs of each group are re-pointed: `product_id`, `product_name`, `product_code` become
  the group's product, and `legacy_brand` becomes NULL. That NULL is what makes the block
  idempotent.
- Every snapshot of an affected standard BOM's product is rewritten from it: `bom.product_name` /
  `product_code` (by `standard_bom_id`), and `bom_order_mi_code.product_id` / `product_name` /
  `product_code` (by `standard_bom_id`).
- Nothing is deleted or merged. A daily BOM's approval status, review, weights and history are not
  touched, and neither are orders. No audit entries are written; the product tree's carry-over
  didn't write any either.

Products without a legacy-branded standard BOM are left unchanged.

### Test endpoints (`NODE_ENV=test` only)

- `POST /api/testing/standard-boms/legacy-standard-boms`: the body of `POST /api/standard-boms`
  plus `brand: string`, answering `201 { id }`. It registers a pre-carry-over standard BOM:
  `legacy_brand = brand`, and the product snapshots as a normal registration takes them.
- `POST /api/testing/products/brand-backfill` → `204`. It runs the `_brand_into_product_name`
  migration's SQL.

## Decisions that are expensive to reverse

- **Keep P's row for the first brand** rather than deleting it and creating new products. This
  keeps every id-based reference valid for the first brand. "The product is no longer registered"
  holds by name.
- **A split product's codes all become temporary**, the first one included (`TMP-B1`, `TMP-B2`), as
  the Gherkin's table shows. A single-brand product keeps its code.
- **Case-sensitive grouping, then a star on the case-only clash**. This is approved assumption 4.
- **The `legacy_brand` column stays** after the carry-over, so the test stack can stage
  pre-carry-over data and so the migration can be re-run. It is always NULL in production after
  deploy.

## Calls made during the build (check these)

- **Trimming** follows JS `trim()`'s whitespace set (NBSP included), not SQL `btrim()`. A brand made
  only of whitespace counts as no brand: it is cleared, and its product is left alone.
- **The name-clash star** is decided against names as they stand when the product is processed, in
  product order. A clash that a later product's rename would have resolved still gets its star.
- **A split product's original code is not recorded anywhere** once it becomes `TMP-B<n>`. Re-coding
  it by hand works from the product names.
- **Rollout:** the schema migration renames and drops columns that the old backend reads. This is
  safe because Darkube stops the old pod before starting the new one (see the product tree
  design's risks).

## Risks

- A brand embedded in today's product names is not detected. It is appended again on purpose
  (approved, Q4).
- Removing `brand` from every read model and DTO changes the OpenAPI contract. The frontend must
  drop it in the same commit, and the acceptance suite's fixtures and report tables must drop it
  too.
- The audit-log feature's brand-change example must still be stageable without a brand field.
  QA sets it up through whatever door already seeds audit entries.
