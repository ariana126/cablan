# Product tree structure managed by the System Admin only — design (issue #137)

## Capability

The product tree's folders, and where a product sits in it, are managed by the System Admin
alone. Management (مصطفی) and the factory manager (کامرانی) keep registering, editing (name, code,
composition) and deleting products, but only in folders that already exist. They can no longer
create, rename, recode, move or delete a folder, nor move a product to another folder. Reading
and searching the tree is unchanged for every role that could read it.

## Scenarios (product-tree.feature)

Changed or new in this issue:

- Rule «فقط مدیر سیستم مجاز به ثبت، ویرایش، جابجایی یا حذف پوشه ها است» (was «فقط مدیریت، مدیر
  کارخانه و مدیر سیستم …»):
  - «تلاش کاربر بدون دسترسی برای ثبت پوشه»: now also مصطفی and کامرانی (API door, 403).
  - **new** «تلاش کاربر بدون دسترسی برای تغییر پوشه»: rename, recode, move, delete by مصطفی /
    کامرانی (API door, 403; the folder keeps its path and code).
  - «ثبت پوشه توسط مدیر سیستم» (replaces «… توسط مدیر کارخانه»): **UI-voiced**.
- **new** rule «مدیریت و مدیر کارخانه محصول را فقط در پوشه های موجود …»:
  - «تلاش کاربر بدون دسترسی برای جابجایی محصول»: مصطفی / کامرانی (API door, 403).
  - «مدیریت همچنان در پوشه ای که مدیر سیستم ساخته محصول ثبت می کند»: **UI-voiced**.
  - «مدیر کارخانه همچنان کد محصول درون پوشه را ویرایش می کند»: **UI-voiced**.
- Every other folder scenario (create, duplicates, codes, digits, empty fields, rename, move,
  delete, cancel, the in-use locks) now acts as یاشار instead of مصطفی: **UI-voiced** where
  active, API where «تلاش …». «قفل شدن اجداد …» is now a *move* of «شبکه» by یاشار (409
  `record-has-dependents`, product in use), no longer a rename: a rename by the System Admin is
  issue #110's correction and is allowed.
- «جابجایی محصول بدون آنالیز استاندارد» is now done by یاشار.
- The in-use outline loses its مصطفی move row.

## Slice

- **Backend** (products module): narrow every `product-folders` write endpoint (create, edit,
  move, delete, and any delete preview) to `Role.SystemAdmin`; reads unchanged.
  `PATCH products/:id` with a `folderId` that differs from the product's current folder is a
  move, allowed only to the System Admin; anyone else gets the framework's usual 403
  access-denied problem. A `folderId` equal to the current folder, or absent, is not a move.
  Product create/edit/delete keep their roles. `POST products` into any existing folder stays
  open to Management and the factory manager (so does «تعریف محصول مشابه» into another existing
  folder). The 403 for a non-admin move comes before the in-use 409.
- **No new endpoint, no new field, no read-model change.** The OpenAPI spec changes only in
  descriptions, if at all.
- **Frontend** (`/products`): the toolbar «پوشه جدید», a folder node's menu actions («ویرایش»,
  «حذف», «انتقال», «پوشه جدید در اینجا») and a product node's «انتقال» are offered to the System
  Admin only. Management and the factory manager still see the tree and search, «محصول جدید»
  (with the «پوشه» picker of existing folders), and a product's «ویرایش», «حذف», «تعریف محصول
  مشابه». A permission helper in `core/identity/permissions.ts` (e.g. `canManageProductTree`).
- **QA**: the new and reworded steps: folder-change attempts and the product-move attempt over
  the API, «… همچنان در ریشه درخت باشد», «… با کد "…" همچنان در سیستم ثبت شده باشد», folder
  moves as یاشار in the browser.

## Decisions and risks

- A product move inside `PATCH products/:id` is detected by comparing the requested folder with
  the current one, in the application layer (where the current folder is known). The controller
  passes whether the actor is the System Admin, as it already does for corrections.
- Preconditions elsewhere that create folders run as یاشار over the API, so they are unaffected.
- QA's API `PATCH products/:id` tasks must send the *current* folder (or none), so that a
  non-admin code edit is never read as a move.
