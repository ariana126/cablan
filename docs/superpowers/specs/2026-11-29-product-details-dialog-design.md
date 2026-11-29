# Product details dialog — design (issue #139)

## Capability

Clicking a product in the product tree (`/products`) opens a dialog with the product's full
details, from which a user who may write products can edit it or define a similar product
straight away.

Scenarios (all **UI-voiced**), added to `acceptance-tests/specs/bom-registration/registring-product.feature`
under the rule «با کلیک روی یک محصول در درخت محصولات، جزئیات کامل آن نمایش داده می شود و ویرایش و تعریف محصول مشابه از همانجا در دسترس است»:

- مشاهده جزئیات محصول با کلیک روی آن در درخت محصولات
- جزئیات محصول، پوشه آن را نشان می دهد
- ویرایش محصول از جزئیات آن
- تعریف محصول مشابه از جزئیات محصول
- مدیر کارخانه ویرایش و تعریف محصول مشابه را در جزئیات محصول می بیند (مثال)

No gherkin-proposal comment existed on the issue, so the orchestrator wrote these from the issue's
acceptance criteria.

## Slice

**Frontend only.** The list endpoint (`GET /products`) already returns everything the dialog
shows — name, code, full name, full code, folder id, and the ordered components with their
materials — and the folders list gives the folder's full name. No backend change, no contract
change.

- A new presentational `ProductDetailsDialog` in `features/products/`. Title «جزئیات محصول»;
  a description list: «نام کامل», «نام», «کد», «کد کامل» (left-to-right, isolated), «پوشه» (the
  folder's full name, «ریشه» at the root); then «اجزا»: an ordered list labelled «اجزای محصول», one
  item per component, in order, each naming the component and its materials («مواد اولیه: …»).
  Actions «ویرایش», «تعریف محصول مشابه» (only when `canManageProducts(role)`), and «بستن».
- `ProductsPage`: a product's tree row is clickable (pointer), and Enter on the focused tree item
  opens it too; clicks on the row's own «گزینه‌های …» button do not. The dialog closes with
  `'edit'` or `'duplicate'`, and the page then opens the existing `ProductFormDialog` exactly as the
  row menu does — so every rule of editing and of defining a similar product (folder, composition,
  standard-BOM offer, 409 refusals, System-Admin-only move) holds unchanged.
- The row menu keeps its items; the details dialog is an additional door, not a replacement, so
  existing automation is untouched.

## Access

Only Management, the Factory Manager and the System Admin reach `/products` (`navigation.ts`
`MANAGERS`), and they are exactly the product writers. A new `canManageProducts(role)` in
`core/identity/permissions.ts` gates the two actions anyway, so a future read-only role reaching the
page would see the details without them. The API's `RolesGuard` remains the boundary; the existing
HTTP-voiced «تلاش کاربر بدون دسترسی …» scenarios still prove it.

## Risks

- The tree row is a `treeitem` with keyboard navigation from `mat-tree`; adding a click must not
  break the folder toggle or the menu button (stop at the button's own click).
- The a11y audit grades the page's initial state only; the dialog is new markup it will not see,
  so its accessible names are checked by the frontend specs and the acceptance locators.
