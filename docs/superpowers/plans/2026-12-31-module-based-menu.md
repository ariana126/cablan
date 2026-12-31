# Module-based main menu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Regroup the drawer, the home page's shortcut groups and the breadcrumb into ten module folders, with no change to pages, names, roles or URLs.

**Architecture:** Frontend-only. `frontend/src/app/core/identity/navigation.ts` is the single tree read by the drawer, home, breadcrumb and guard; its categories are rewritten, and `ui/navigation-icon` gets the folder icons (four new glyphs in `ui/icon/icon.ts`). The acceptance suite is automated first (red), then the frontend makes it green.

**Tech Stack:** Angular 22 (zoneless, Vitest), Cucumber + Serenity/JS Screenplay.

**Spec:** `docs/superpowers/specs/2026-12-31-module-based-menu-design.md` — read it first; its table "What was agreed" is the source of every label, order and icon below.

## Global Constraints

- Folder labels, exactly: `برنامه ریزی`, `مهندسی محصول`, `کنترل مصرف مواد`, `کنترل کیفیت حین تولید`, `نگهداری پیشگیرانه (PM)`, `فروش`, `خزانه`, `مالی`, `اطلاعات پایه`, `مدیریت سیستم` — in this order.
- Page labels, paths, `roles`, `within` and finance `'finance'` feature arguments: unchanged, every one.
- No backend, API contract or route (`app.routes.ts`) change.
- The text of every `.feature` file is agreed: no agent edits it, beyond removing tags and replaced rules as Task 1 says.
- Home page markup unchanged (`frontend/src/app/core/CLAUDE.md`, "Roles and pages"): only labels and icons change.
- Each task belongs to one project and its agent reads that project's `CLAUDE.md` files first: Task 1 `acceptance-tests/` (qa-engineer), Task 2 `frontend/` (frontend-engineer).

## Review Focus

- Finance off: the فروش, خزانه and مالی folders must all vanish (not just مالی), for the System Admin too — pinned in Task 2's navigation spec.
- The treasurer and the two sales roles: they must see only خزانه, respectively only فروش and مالی (minus «دریافت پرداخت») — pinned in Task 2.
- A deep link to a page opened from another (`pm-plans/:equipmentId`, `qc-equipment/:equipmentId`, `finance/proformas/:reference`) must show the new folder in the breadcrumb and open that folder in the drawer — pinned in Task 2.
- No role gains or loses a page: `canReach` for every page × role must equal today's answer — pinned in Task 2 by a table snapshot taken before the change.
- Icon uniqueness: no folder icon equals a page icon (e.g. `scale` must stay the daily BOMs' alone) — pinned in Task 2's icon spec.

---

### Task 1: Acceptance automation for the module menu (qa-engineer, red)

**Files:**
- Modify: `acceptance-tests/specs/home/module-based-menu.feature` (remove the `@planned @task-module-based-menu` line only)
- Modify: `acceptance-tests/specs/home/role-based-home-page.feature`, `acceptance-tests/specs/bom-registration/registring-mi.feature` (remove tags and replaced rules, see Step 1)
- Delete: `acceptance-tests/step-definitions/home/module-based-menu.planned.steps.ts`
- Create: `acceptance-tests/step-definitions/home/module-based-menu.steps.ts`
- Modify: `acceptance-tests/step-definitions/home/role-based-home-page.steps.ts`, `acceptance-tests/step-definitions/bom-registration/registring-mi.steps.ts`
- Modify: `acceptance-tests/screenplay/home/main-menu-access.ts`, `acceptance-tests/screenplay/ui/app-shell.ts`, `acceptance-tests/screenplay/bom-registration/bom-form.ts`

**Interfaces:**
- Produces (for nobody else; Task 2 only has to make it green): the step texts of the feature files, as written.

- [ ] **Step 1: Make the agreed scenarios live.** Following the spec's "Scenarios" table: remove `@planned @task-module-based-menu` from every block carrying it; delete the replaced rules with all their scenarios — in `registring-mi.feature` «روش تولید در منوی اطلاعات پایه، بالای محصولات قرار دارد»; in `role-based-home-page.feature` «هر نقش دقیقاً میانبرهای تأیید شده خود را، گروه بندی شده بر اساس دسته بندی اصلی نرم افزار، در صفحه اصلی می بیند», «میانبرهای صفحه اصلی همیشه از نقش فعلی کاربر پیروی می کنند», «میانبر اسکن QR تجهیز کنترل کیفیت، اسکن را مستقیماً آغاز می کند», «میانبر اسکن QR تجهیز فنی، اسکن را مستقیماً در برنامه روزانه آغاز می کند». Change no other text. Delete the `.planned.steps.ts` file.

- [ ] **Step 2: Write the step definitions.**
  - In `module-based-menu.steps.ts`: `When('{actor} منوی اصلی را مشاهده می کند', …)` — UI: log in through `/login`, open the drawer if shut, expand every folder; and `Then('منوی اصلی او دقیقاً به صورت زیر باشد', (table: DataTable) => …)` — compares, in order, the `(ماژول, صفحه)` pairs read from the drawer with `table.hashes()`. Add the Lean Page Object locators it needs to `screenplay/ui/app-shell.ts` (all top-level folder buttons; each folder's page links), and the tasks/questions to `screenplay/home/main-menu-access.ts` (e.g. `ViewTheWholeMainMenu()`, `EnsureMainMenuIs(rows)`).
  - In `registring-mi.steps.ts`: replace `'{actor} منوی اطلاعات پایه را باز می کند'` by `'{actor} منوی مهندسی محصول را باز می کند'` → `OpenTheMainMenuCategory('مهندسی محصول')`. The «… در آن منو درست بالای …» step already exists and stays.
  - In `role-based-home-page.steps.ts`: replace the two scan steps by `'{actor} میانبر اسکن QR تجهیز گروه کنترل کیفیت حین تولید را در صفحه اصلی می زند'` → `UseTheScanShortcutOfTheGroup('کنترل کیفیت حین تولید')` and `'{actor} میانبر اسکن QR تجهیز گروه نگهداری پیشگیرانه \\(PM) را در صفحه اصلی می زند'` → `UseTheScanShortcutOfTheGroup('نگهداری پیشگیرانه (PM)')`; update their rule comments.
  - `main-menu-access.ts` `MAIN_MENU_TRAILS`: `داشبورد روزانه` → `['کنترل مصرف مواد']`; `روش تولید (MI)` → `['مهندسی محصول']`; `پیش‌فاکتورها`, `حساب‌های مشتریان`, `فاکتورهای بدون پیش‌فاکتور`, `پیگیری‌ها`, `چک‌های دریافتی` → `['فروش']`; `تراز فروش` → `['مالی']`; `دریافت پرداخت` → `['خزانه']`; `اجزا` unchanged. Mark the changed ones `ASSUMPTION` until the run against the real page confirms them.
  - `bom-form.ts`: `HomePage.shortcutNamed('کنترل کیفیت', 'ثبت آنالیز روزانه جدید')` → group `'کنترل مصرف مواد'` (both places).
  - Grep `acceptance-tests/` for `'کنترل کیفیت'`, `'فنی'`, `'گزارشات'` and `['مالی']` used as menu or group names and update any other hit.

- [ ] **Step 3: Check the steps.** Run `make check-steps` (in `acceptance-tests/`). Expected: every step has exactly one definition, every feature parses. Then `make lint` and `make typecheck`: clean.

- [ ] **Step 4: Run the scenarios red.** Run `make run ACCEPTANCE_PATHS="specs/home specs/bom-registration/registring-mi.feature"` with both test stacks up. Expected: the new and changed menu/home scenarios FAIL on the old folder names (nothing else fails for another reason).

- [ ] **Step 5: Commit**

```bash
git add acceptance-tests
git commit -m "test(module-based-menu): automate the module menu scenarios"
```

### Task 2: Regroup the navigation tree and its icons (frontend-engineer)

**Files:**
- Modify: `frontend/src/app/core/identity/navigation.ts`
- Modify: `frontend/src/app/ui/navigation-icon/navigation-icon.ts`
- Modify: `frontend/src/app/ui/icon/icon.ts`
- Modify: `frontend/src/app/features/qc-inspection/qc-inspection-page.ts`
- Test: `frontend/src/app/core/identity/navigation.spec.ts`, `frontend/src/app/ui/navigation-icon/navigation-icon.spec.ts`, `frontend/src/app/ui/app-shell/app-shell.spec.ts`, `frontend/src/app/features/home/home-page.spec.ts`, `frontend/src/app/app.routes.spec.ts`, `frontend/src/app/features/qc-inspection/qc-inspection-page.spec.ts`
- Docs: `frontend/src/app/ui/CLAUDE.md`, `frontend/src/app/features/finance/CLAUDE.md`

**Interfaces:**
- Consumes: nothing from Task 1 at compile time; its scenarios are the acceptance check.
- Produces: category ids `planning`, `product-engineering`, `material-consumption`, `in-process-quality-control`, `preventive-maintenance`, `sales`, `treasury`, `finance`, `master-data`, `system-administration`; icon names `ruler-square`, `gauge`, `price-tag`, `calculator` in `IconName`.

- [ ] **Step 1: Pin today's access before touching the tree.** In `navigation.spec.ts`, add `it('keeps every role’s reach to every page unchanged', …)`: for every `Role` and every page path of today's `NAVIGATION` (plus each `within` pattern instantiated, e.g. `pm-plans/1`), with finance on and off, assert `canReach(path, role, features)` equals a literal table generated now from the current code and pasted into the spec. Run `make run-unit-tests`: PASS (it describes today).

- [ ] **Step 2: Write the failing structure tests** in `navigation.spec.ts`:
  - `navigationFor(Role.system_admin, { finance: true })` mapped to `[category label, page labels…]` equals exactly the spec's ten folders with their pages in order (no nested category anywhere).
  - `navigationFor(Role.system_admin, { finance: false })` has no `فروش`, `خزانه` or `مالی`, and `اطلاعات پایه`, `مدیریت سیستم` are the last two.
  - `navigationFor(Role.qc_inspector)` equals `[['کنترل مصرف مواد', 'آنالیز های روزانه'], ['کنترل کیفیت حین تولید', 'بازرسی حین تولید']]`.
  - With finance on: `treasurer` → only `خزانه › دریافت پرداخت`; `sales_accountant` and `sales_manager` → `فروش` (five pages) and `مالی › تراز فروش`.
  - `breadcrumbFor(navigationFor(Role.system_admin, { finance: true }), path)` labels: `pm-plans/7` → `['صفحهٔ اصلی', 'نگهداری پیشگیرانه (PM)', 'پرونده فنی تجهیزات']`; `qc-equipment/3` → `[…, 'کنترل کیفیت حین تولید', 'پرونده QC تجهیزات']`; `finance/proformas/P-1` → `[…, 'فروش', 'پیش‌فاکتورها']`; `boms/dashboard` → `[…, 'کنترل مصرف مواد', 'داشبورد روزانه']`.
  - `shortcutsFor` group labels per role equal the agreed scenarios of `acceptance-tests/specs/home/role-based-home-page.feature`'s rule «هر نقش دقیقاً میانبرهای تأیید شده خود را، گروه بندی شده بر اساس ماژول های منوی اصلی …» (e.g. `qc_inspector` → `کنترل مصرف مواد: [ثبت آنالیز روزانه جدید, آنالیز های روزانه]`, `کنترل کیفیت حین تولید: [اسکن QR تجهیز, بازرسی حین تولید]`; `system_admin` with finance on → `مهندسی محصول`, `کنترل مصرف مواد`, `نگهداری پیشگیرانه (PM)`, `فروش`, `مدیریت سیستم`).
  Replace the existing expectations that name the old categories. Run `make run-unit-tests`: the new tests FAIL.

- [ ] **Step 3: Rewrite the categories in `navigation.ts`.** `WORK_AREAS` becomes the first eight folders with the ids above; `MASTER_DATA` pages reordered to مواد اولیه، تجهیزات / دستگاه، محصولات، اجزا، فعالیت های PM، فعالیت‌های QC، طبقه‌بندی محصولات; `SYSTEM_ADMINISTRATION` to کاربران، رویداد های سیستم، برنامه شیفت. Move each existing `page(…)` call as it is (same path, label, roles, `within`, feature). `SHORTCUTS` needs no change. Update the comments that name old categories or the «گزارشات» folders. Run `make run-unit-tests`: Step 1's and Step 2's tests PASS.

- [ ] **Step 4: Icons — failing test first.** In `navigation-icon.spec.ts`: replace the «گزارشات» tests with `it('gives every navigation entry its own icon', …)` — the icons of all categories and pages of `NAVIGATION` are pairwise distinct; and assert `categoryIconFor` for each id: `planning`→`clipboard`, `product-engineering`→`ruler-square`, `material-consumption`→`gauge`, `in-process-quality-control`→`quality-control`, `preventive-maintenance`→`wrench`, `sales`→`price-tag`, `treasury`→`wallet`, `finance`→`calculator`, `master-data`→`database`, `system-administration`→`shield`. Run: FAIL.

- [ ] **Step 5: Add the four glyphs to `ui/icon/icon.ts`** (`ruler-square`, `gauge`, `price-tag`, `calculator`), drawn in the existing 24×24 stroke style like their neighbours, RTL-neutral, and set `CATEGORY_ICONS` to the map above (drop `reports`, `technical-reports`, `technical`, `quality-control` ids). Run `make run-unit-tests`: PASS. Look at the drawer and the home page in a browser, at 375px and on desktop, in both colour schemes.

- [ ] **Step 6: The QC inspection hint.** In `qc-inspection-page.spec.ts` expect the empty-state description `فعالیت‌های QC در «کنترل کیفیت حین تولید › پرونده QC تجهیزات» به تجهیزات تخصیص داده می‌شوند.`; run (FAIL); change the `description` in `qc-inspection-page.ts`; run (PASS).

- [ ] **Step 7: Bring the other specs in line.** Update `app-shell.spec.ts`, `home-page.spec.ts` and `app.routes.spec.ts` expectations that name `کنترل کیفیت`, `فنی`, `گزارشات` or a lone `مالی` folder to the new folders (same assertions, new labels and order). Grep `frontend/src` for those labels as category names and fix stale comments (e.g. `qc-executions-page.ts`, `qc-equipment-page.ts`, the finance pages' «مالی › …» headers).

- [ ] **Step 8: Docs.** `ui/CLAUDE.md`: "Icons are unique there, except for the «گزارشات» folders" → "Icons are unique there." `features/finance/CLAUDE.md` known gap: «مالی» → «فروش», «خزانه» and «مالی». No other `CLAUDE.md` line becomes untrue (`core/CLAUDE.md`'s order rule still holds).

- [ ] **Step 9: Light checks.** `make lint`, `make lint-styles`, `make format`, `make run-unit-tests` in `frontend/`: all clean. Then, with the test stacks up, Task 1's `make run ACCEPTANCE_PATHS="specs/home specs/bom-registration/registring-mi.feature"` in `acceptance-tests/`: PASS. Report it; the `ASSUMPTION` marks it confirmed in `main-menu-access.ts` are removed by the qa-engineer afterwards (a task touches one project only).

- [ ] **Step 10: Commit**

```bash
git add frontend
git commit -m "feat(navigation): group the menu by module"
```

### Finishing

- [ ] Resume Task 1's qa-engineer to remove the `ASSUMPTION` marks that Task 2's green run confirmed, then `make lint` in `acceptance-tests/` and commit.
- [ ] Run the Definition of done of the root `CLAUDE.md`: `make run-guardrails`, or a scoped CI run whose areas cover the floor `make acceptance-scope` prints, adding `home`, `bom-registration` and `finance` (finance steps open pages through `MAIN_MENU_TRAILS`) with that reason.
- [ ] Leave the run record as the root `CLAUDE.md` says.
