# Module-based main menu — design

Task: `module-based-menu` (چیدمان ماژول محور منوی نرم‌افزار). Plan:
[the implementation plan](../plans/2026-12-31-module-based-menu.md).

## Intent and why

Today the main menu (the drawer) groups pages by department: everything the technical unit does sits under
«فنی», and the daily and standard BOMs and the in-production inspection all sit under «کنترل کیفیت». The
stakeholder wants the menu grouped by module, so each page sits next to the pages of the same subject and is
easier to find. Nothing anyone may do changes: same pages, same names, same roles, same URLs.

## What was agreed

The drawer has ten top-level folders, in this order, with these pages in this order:

| # | Folder (label) | Pages (current labels, unchanged) | Folder icon |
|---|---|---|---|
| 1 | برنامه ریزی | سفارشات | clipboard (as today) |
| 2 | مهندسی محصول | روش تولید (MI)، آنالیز های استاندارد | ruler and set square (new glyph) |
| 3 | کنترل مصرف مواد | آنالیز های روزانه، داشبورد روزانه | gauge/meter needle (new glyph) |
| 4 | کنترل کیفیت حین تولید | پرونده QC تجهیزات، بازرسی حین تولید، پایش بازرسی حین تولید | quality badge (today's `quality-control`) |
| 5 | نگهداری پیشگیرانه (PM) | پرونده فنی تجهیزات، برنامه روزانه PM، برنامه PM، داشبورد مدیریتی فنی | wrench (today's «فنی» icon) |
| 6 | فروش | پیگیری‌ها، پیش‌فاکتورها، فاکتورهای بدون پیش‌فاکتور، حساب‌های مشتریان، چک‌های دریافتی | price tag (new glyph) |
| 7 | خزانه | دریافت پرداخت | wallet (today's «مالی» icon) |
| 8 | مالی | تراز فروش | calculator (new glyph) |
| 9 | اطلاعات پایه | مواد اولیه، تجهیزات / دستگاه، محصولات، اجزا، فعالیت های PM، فعالیت‌های QC، طبقه‌بندی محصولات | database (as today) |
| 10 | مدیریت سیستم | کاربران، رویداد های سیستم، برنامه شیفت | shield (as today) |

Rules that hold:

- The two «گزارشات» sub-folders disappear. «داشبورد روزانه», «پایش بازرسی حین تولید» and «داشبورد مدیریتی
  فنی» sit directly in their folder. The drawer becomes one level deep.
- «اطلاعات پایه» stays second to last and «مدیریت سیستم» last, for every role.
- Page labels and page icons don't change. No folder icon equals any page's icon or another folder's.
- Access doesn't change: each role reaches exactly the pages it reaches today. A folder with no page the role
  may reach isn't shown. The three finance-side folders (فروش، خزانه، مالی) show only while finance is on, as
  their pages do today.
- The home page groups each role's shortcuts under these folders, in menu order, with the folder's icon on
  the group heading. The set of shortcuts per role and their order within a group don't change.
- The breadcrumb in the top bar shows the new folder name.
- The stakeholder named the folder «نگهداری پیشگیرانه (PM)»; a space precedes the parenthesis, matching
  «روش تولید (MI)», as told to them.

Goals: the menu, the home groups and the breadcrumb follow the module structure above.
Non-goals: renaming pages, changing who may reach what, changing URLs, changing the shortcuts themselves.
Anti-goals: a page that becomes reachable or unreachable for any role; the drawer and the home page disagreeing
about a page's folder.

## Current state

- `frontend/src/app/core/identity/navigation.ts` holds `NAVIGATION`, the single tree that the drawer
  (`ui/app-shell/app-shell.ts`), the home page's shortcut groups (`shortcutsFor`), the breadcrumb
  (`breadcrumbFor`) and the route guard (`canReach`) all read. Today: `WORK_AREAS` = planning,
  quality-control (with a nested `reports`), technical (with a nested `technical-reports`), finance; then
  `MASTER_DATA`; then `SYSTEM_ADMINISTRATION`.
- `frontend/src/app/ui/navigation-icon/navigation-icon.ts` maps category ids and page paths to glyphs from
  `ui/icon/icon.ts`. Its spec fails when an entry falls back to the default icon, and enforces unique icons
  except for the «گزارشات» folders.
- `SHORTCUTS` in `navigation.ts` groups each shortcut under the top-level category holding its page; no shortcut
  rule needs to change for the agreed groups (checked role by role against the agreed scenarios).
- One visible hint names the old menu path: the empty state of `features/qc-inspection/qc-inspection-page.ts`
  says «فعالیت‌های QC در «کنترل کیفیت › پرونده QC تجهیزات» به تجهیزات تخصیص داده می‌شوند.». It must name
  «کنترل کیفیت حین تولید › پرونده QC تجهیزات». (`add-qc-activity-dialog.ts`'s «اطلاعات پایه › فعالیت‌های QC»
  stays true.)
- The acceptance suite pins group and folder names in
  [role-based-home-page.feature](../../../acceptance-tests/specs/home/role-based-home-page.feature) and
  [registring-mi.feature](../../../acceptance-tests/specs/bom-registration/registring-mi.feature), and in
  `acceptance-tests/screenplay/home/main-menu-access.ts` (`MAIN_MENU_TRAILS`),
  `screenplay/home/scan-from-home.ts` callers and `screenplay/bom-registration/bom-form.ts`
  (`HomePage.shortcutNamed('کنترل کیفیت', …)`).

## Approaches

1. **Regroup the one navigation tree (chosen).** Rewrite the categories in `navigation.ts` and their icons.
   The drawer, the home groups, the breadcrumb and the guard follow by construction, since all read the
   same tree. Small, frontend-only, and keeps the "single source of truth" the file documents.
2. **Keep the tree, add a second "module" grouping for the drawer only.** Rejected: the home groups and the
   breadcrumb would still show the old departments, or need their own mapping — exactly the drift the single
   tree exists to prevent.
3. **Also move the URLs under module prefixes (`/sales/proformas`, …).** Rejected: no business need, breaks
   bookmarks and every route reference and acceptance locator, and the stakeholder asked for a menu change
   only.

## Technical decisions

- **Frontend only.** No backend, API contract or database change. `PRODUCTION_OVERSIGHT_ROLES` and the other
  API role sets are untouched; each page keeps its `roles` constant and `within` list exactly.
- **URLs unchanged.** Every `path` stays as it is; `app.routes.ts` is untouched.
- **Category ids.** Stable, English, unique (they build DOM ids): `planning`, `product-engineering`,
  `material-consumption`, `in-process-quality-control`, `preventive-maintenance`, `sales`, `treasury`,
  `finance` (now «مالی» only), `master-data`, `system-administration`. The ids `quality-control`, `reports`,
  `technical` and `technical-reports` go.
- **Order.** The ten folders as listed; the first eight stay in `WORK_AREAS` and `MASTER_DATA` /
  `SYSTEM_ADMINISTRATION` keep their place, so the documented rule ("a new category goes in `WORK_AREAS`")
  still holds. Pages inside `MASTER_DATA` and `SYSTEM_ADMINISTRATION` are reordered to the agreed order.
- **Nested categories.** The tree loses its only nested categories, but the generic support for nesting
  (`NavigationCategory` children, the drawer's recursive template) stays: removing it is unrelated churn.
- **Finance toggle.** Each finance page keeps its `'finance'` feature argument; pruning removes the فروش,
  خزانه and مالی folders when finance is off, as it removed «مالی» before. ADR 0012 only requires the finance
  menu and routes to be hidden while off, which still holds.
- **Icons.** Four new glyphs in `ui/icon/icon.ts`, drawn in the existing 24×24 stroke style:
  `ruler-square` (مهندسی محصول), `gauge` (کنترل مصرف مواد), `price-tag` (فروش), `calculator` (مالی). Reused:
  `clipboard`, `quality-control`, `wrench`, `wallet` (now خزانه), `database`, `shield`. `bar-chart` is no
  longer used by navigation. The navigation-icon spec's «گزارشات» exception goes: every navigation icon is now
  unique.
- **Home page markup** stays as `core/CLAUDE.md` requires (one `h1`, one `<section>` per group named by an
  `h2` holding exactly the folder's label); only the labels and icons change.
- **The QC inspection hint** is reworded to the new path, as a consequence of the agreed breadcrumb/menu
  rename.
- **No ADR.** This is a presentation regrouping inside one frontend file; it reverses no decision.
- **Docs to keep true:** `frontend/src/app/ui/CLAUDE.md` ("unique, except for the «گزارشات» folders"),
  `frontend/src/app/features/finance/CLAUDE.md` (the known gap names «مالی» alone), and stale comments naming
  the old paths in the touched files.

## Decided by the technical person

None.

## Acceptance

The agreed scenarios:

- [module-based-menu.feature](../../../acceptance-tests/specs/home/module-based-menu.feature) — new: the System
  Admin's whole menu, and the line inspector's pruned menu. Read on the page (the drawer is the point), with
  every folder expanded; finance is on in the test stack.
- [registring-mi.feature](../../../acceptance-tests/specs/bom-registration/registring-mi.feature) — «روش تولید
  (MI)» right above «آنالیز های استاندارد» in «مهندسی محصول».
- [role-based-home-page.feature](../../../acceptance-tests/specs/home/role-based-home-page.feature) — every
  role's shortcuts under the new group names, and the two scan shortcuts found by their new group.

Pending step definitions are in `acceptance-tests/step-definitions/home/module-based-menu.planned.steps.ts`.
The old rules stay until the builder removes them, as the table says.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/home/module-based-menu.feature | feature | "منوی ماژول محور" | new | - | - |
| acceptance-tests/specs/bom-registration/registring-mi.feature | rule | "روش تولید در منوی مهندسی محصول، بالای آنالیز های استاندارد قرار دارد" | changed | - | "روش تولید در منوی اطلاعات پایه، بالای محصولات قرار دارد" |
| acceptance-tests/specs/home/role-based-home-page.feature | rule | "هر نقش دقیقاً میانبرهای تأیید شده خود را، گروه بندی شده بر اساس ماژول های منوی اصلی و به ترتیب آن ها، در صفحه اصلی می بیند" | changed | - | "هر نقش دقیقاً میانبرهای تأیید شده خود را، گروه بندی شده بر اساس دسته بندی اصلی نرم افزار، در صفحه اصلی می بیند" |
| acceptance-tests/specs/home/role-based-home-page.feature | rule | "میانبرهای صفحه اصلی همیشه از نقش فعلی کاربر پیروی می کنند و زیر ماژول های او نشان داده می شوند" | changed | - | "میانبرهای صفحه اصلی همیشه از نقش فعلی کاربر پیروی می کنند" |
| acceptance-tests/specs/home/role-based-home-page.feature | rule | "میانبر اسکن QR تجهیز کنترل کیفیت حین تولید، اسکن را مستقیماً آغاز می کند" | changed | - | "میانبر اسکن QR تجهیز کنترل کیفیت، اسکن را مستقیماً آغاز می کند" |
| acceptance-tests/specs/home/role-based-home-page.feature | rule | "میانبر اسکن QR تجهیز نگهداری پیشگیرانه (PM)، اسکن را مستقیماً در برنامه روزانه آغاز می کند" | changed | - | "میانبر اسکن QR تجهیز فنی، اسکن را مستقیماً در برنامه روزانه آغاز می کند" |

## Left to the builder

- The exact SVG paths of the four new glyphs, within the design system's icon style.
- How the acceptance suite reads the whole drawer (a new question on `AppShell`), following the suite's Lean
  Page Object rules.
- Which existing frontend specs need their expectations updated (at least `navigation.spec.ts`,
  `navigation-icon.spec.ts`, `app-shell.spec.ts`, `home-page.spec.ts`, `app.routes.spec.ts`,
  `qc-inspection-page.spec.ts`).
