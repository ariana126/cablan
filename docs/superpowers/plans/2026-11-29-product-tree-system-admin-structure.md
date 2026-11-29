# Plan: product tree structure by the System Admin only (issue #137)

Design: `docs/superpowers/specs/2026-11-29-product-tree-system-admin-structure-design.md`.
No new request or response fields: every body is the existing one.

## QA (acceptance-tests)

1. Dry-run product-tree.feature and list the undefined or ambiguous steps.
2. Add the new sentences: «{actor} تلاش می کند نام پوشه "…" را به "…" تغییر دهد», «… کد پوشه "…"
   را به "…" تغییر دهد», «… پوشه "…" را به پوشه "…" منتقل کند», «… پوشه "…" را حذف کند» (API:
   the existing `product-folders` edit, move and delete requests), «تلاش … محصول "…" را به پوشه
   "…" منتقل کند» (API, `PATCH products/:id` with `folderId`), «پوشه "…" با کد "…" همچنان در
   سیستم ثبت شده باشد», «پوشه "…" همچنان در ریشه درخت باشد», «محصول "…" همچنان در سیستم ثبت شده
   باشد», each unless already defined. Reuse `EnsureAccessWasDenied`.
3. Make every API `PATCH products/:id` send the product's current `folderId`, or omit it.
4. Typecheck, lint and dry-run clean.

## Backend (products module)

1. Folder write endpoints: `@Roles(Role.SystemAdmin)`.
2. `EditProductCommand` carries whether the actor may move a product. The handler refuses a real
   move by anyone else with the access-denied exception, before the dependents check. Unit tests.
3. Regenerate swagger if descriptions change.

## Frontend (/products)

1. `canManageProductTree(role)`: System Admin only.
2. Hide the folder toolbar and menu actions, and a product's «انتقال», from other roles; keep
   the rest. Specs.
