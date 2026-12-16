# Product management UI/UX implementation plan

> Executed through `/develop-feature`: one agent per project, each with
> `superpowers:test-driven-development`. Only the orchestrator commits. No backend task.

**Spec:** `docs/superpowers/specs/2026-12-16-product-management-ux-design.md`. Read it first.
**Scenarios:** `acceptance-tests/specs/bom-registration/browsing-products.feature`, the reworded ones
in `product-tree.feature` (search) and `registring-product.feature` (details).

## Global constraints

- Gherkin is read-only. Persian, RTL. Design system `cablan-design-system`; no new dependency.
- No change under `backend/`. Features reach the API through the existing gateways.
- Work only in this worktree. An own Compose stack or throwaway container uses `-p <default>-i151`.

## Markup contract (binding for both agents; names are exact, ZWNJ as written)

### `/products`
- `h1` «مدیریت محصولات», button «محصول جدید» (unchanged).
- **Tree pane**: `region` «درخت محصولات». Button «پنهان کردن درخت» / «نمایش درخت» (`aria-expanded`),
  outside the pane so it remains when hidden.
  - button «تمام محصولات» (accessible name exactly that; count via `aria-describedby`), `aria-current="true"` while chosen.
  - `tree` «درخت محصولات»; each folder a `treeitem` named exactly by the folder, `aria-selected`.
    Clicking its row (or Enter/Space) selects it and opens it. Toggle buttons «باز کردن <name>» / «بستن <name>»; System Admin's
    «گزینه‌های <name>» → «ویرایش کد» (unchanged). The count is the text of `.tree-row__count`, a
    Persian number alone.
  - button «محصولات طبقه‌بندی‌نشده» (same shape as the root button), rendered only while there is at
    least one; its count is the text of `.tree-root__count` inside it, a Persian number alone.
- **List pane**: `region` «فهرست محصولات».
  - `navigation` «مسیر در درخت»: one button per ancestor, «تمام محصولات» first; the last part is
    text with `aria-current="page"`. In the unclassified section: «تمام محصولات» › «محصولات طبقه‌بندی‌نشده».
  - `textbox` «جستجو در محصولات» (`app-table-search`, `type="text"`).
  - `mat-select` «محدوده جستجو»: «همین شاخه» (default) / «تمام محصولات»; rendered only while a branch
    (or the unclassified section) is chosen.
  - button «فیلترها» (`aria-expanded`; accessible name starts with «فیلترها») unfolds multi-select `mat-select`s named «خانواده محصول», «روش تولید»
    («دارای روش تولید» / «فاقد روش تولید») and one per attribute, named by the attribute.
  - `app-active-filters` (`group` «فیلترهای فعال»): chip text «<filter>: <value>», remove button
    «حذف فیلتر <filter>: <value>», «پاک کردن همه» (clears filters and search).
  - `status` `.product-count`: «<N> محصول» (Persian digits), N = products matching, across pages.
  - `table` «فهرست محصولات», columns «نام محصول», «کد کامل», «تعداد روش تولید», then the actions. The
    name cell holds a link to `/products/:id` named exactly by the full name (hit area: the whole row),
    under it `.product-row__path` (the path, e.g. «شبکه › UTP › مس») or the tag «طبقه‌بندی‌نشده».
    Cells keep Material's `mat-column-fullName`, `mat-column-fullCode`, `mat-column-miCount`,
    `mat-column-actions` classes.
  - row menu «گزینه‌های <full name>»: «مشاهده جزئیات», «ویرایش», «تعریف محصول مشابه», «کپی شناسه», «حذف».
  - nothing matches: «محصولی با این شرایط پیدا نشد.» with «پاک کردن جستجو و فیلترها»; no table.
  - `mat-paginator`, 10/25/50/100, 25 first.

### `/products/:id` (title «پرونده محصول · کابلان»)
- `h1` = the full name; the full code under it; link «بازگشت به فهرست محصولات»; buttons «ویرایش»,
  «تعریف محصول مشابه», and «عملیات بیشتر» with «کپی شناسه» and «حذف».
- `mat-tab-group`: tabs whose names start with «مشخصات محصول», «روش‌های تولید» and «آنالیزهای استاندارد» (the last two
  followed by their count).
- **مشخصات**: one `<dl>`: «نام کامل», «کد کامل», «نحوه نام‌گذاری», «خانواده محصول» («طبقه‌بندی‌نشده»), each attribute
  by its name, «مسیر در درخت» («ریشه» at the root), «کد» last.
- **روش‌های تولید**: button «تعریف روش تولید»; an accordion, one panel per MI. The panel's header
  (`role=button`) name starts with the MI code and also says «متراژ استاندارد: N متر» and «N آنالیز
  استاندارد». Its body: `table` «اجزای روش تولید <code>» («جز», «مواد اولیه» joined with «، », in
  order), `table` «آنالیزهای استاندارد <code>», and buttons «ویرایش», «تعریف روش تولید مشابه»,
  «تعریف آنالیز استاندارد», «حذف». None: «برای این محصول هنوز روش تولیدی تعریف نشده است.»
- **آنالیزهای استاندارد**: `mat-select` «کد MI» («همه» + each code); button «تعریف آنالیز
  استاندارد» (for the chosen MI; with «همه» and several MIs the form asks for the MI among the
  product's own); an accordion, one panel per standard BOM, ordered by MI code then oldest first. The
  header holds `.standard-bom__mi-code`, `.standard-bom__registered-at`, `.standard-bom__current`
  («جاری», rendered only for the current one) and `.standard-bom__active` («فعال» / «غیرفعال»). Body: the weights
  per component and material, the description, and the standard-BOM page's row actions.
- Unknown id: «این محصول پیدا نشد.» with the back link.

### The product form
- As today, plus `output` «مسیر در درخت» beside the existing `output` «نام کامل» (name unchanged): the family and the
  chosen values joined with « › », an unchosen one as «…». Manual naming shows the path too.

## Tasks

- **QA:** automate the new feature and the reworded steps; move the details dialog's page object and
  tasks to the product's page; rework everything that finds a product as a `treeitem` (its menu,
  reveal, search) to the list. Folder steps stay on the tree.
- **Frontend:** pure functions first (folder tree with counts, branch membership, search, filters,
  sort) with specs, the store, the list page, the product's page, the form; routes and
  `navigation.ts`; `a11y/accessibility.spec.ts` for both routes, every tab, the open filters and the
  empty result, desktop and phone; delete what nothing uses any more.

## Review focus

1. Back keeps branch, open folders, search, scope, filters, sort, page and scroll; another user signing in does not inherit it.
2. A deleted, emptied or no longer existing folder that is still selected falls back to the root.
3. Deleting the last row of the last page shows the previous page, not an empty table.
4. A failed MI read must not show products as having none, nor let «فاقد روش تولید» match them all.
5. Forms opened from the product's page re-read that page, and 409s and corrections work as before.
