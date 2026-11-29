# Product details dialog — plan (issue #139)

Design: `docs/superpowers/specs/2026-11-29-product-details-dialog-design.md`. No backend task:
no endpoint or field changes.

## Orchestrator
1. Add the rule and its five scenarios to `registring-product.feature`.

## QA (`acceptance-tests/`)
2. Automate the five scenarios through the browser. New steps:
   - `{actor} روی محصول {string} در درخت محصولات کلیک می کند` — the product named by its
     `›`-separated path (or bare name at the root) as elsewhere in this feature; clicks the
     product's `treeitem` (opening its folders first).
   - `در جزئیات محصول نام {string} نمایش داده شود` — the dialog named «جزئیات محصول» shows that
     full name under «نام کامل».
   - `اجزای جزئیات محصول به ترتیب {…} باشند` — the `list` named «اجزای محصول», in order, each item
     its component and materials.
   - `پوشه محصول در جزئیات آن {string} باشد` — the «پوشه» value.
   - `از جزئیات محصول {string} نام آن را به {string} تغییر می دهد` — click row → «ویرایش» in the
     dialog → existing product form → change name → save.
   - `از جزئیات محصول {string} محصول مشابهی با نام {string} ثبت می کند` — click row → «تعریف
     محصول مشابه» → existing form → name → save (decline the standard-BOM offer as existing
     similar-product steps do).
   - `ویرایش و تعریف محصول مشابه در جزئیات محصول به او پیشنهاد شود` — both buttons present.
   Reuse existing Given/Then steps wherever the wording matches.

## Frontend (`frontend/`)
3. `canManageProducts(role)` in `permissions.ts` (system_admin, management, factory_manager), spec'd.
4. `ProductDetailsDialog` (data: `{ product: AppProduct; folderName: string | null; canManage: boolean }`,
   closes with `'edit' | 'duplicate' | undefined`), markup per design, spec'd.
5. `ProductsPage`: row click + Enter opens it; on `'edit'` → `openEditDialog`, on `'duplicate'` →
   `openCreateDialog(product)`; focus returns to the product's tree item. Specs.
