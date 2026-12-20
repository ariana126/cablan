# One name for «روش تولید (MI)» — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every visible label of an MI reads «روش تولید (MI)» or «روش‌های تولید (MI)». Every add
action reads «افزودن روش تولید (MI)». Sentences say only «روش تولید». Number-only labels stay «کد
MI». «دستور ساخت» disappears.

**Architecture:** A copy change in place, guided by the spec's classification table. Frontend
templates and `server-errors.ts` constants change. Frontend unit and a11y specs follow. The
acceptance suite's locators and the two Gherkin lines that quote a renamed visible label change in
the same branch. No behaviour, API or backend change.

**Tech Stack:** Angular 21 (inline templates), Vitest + jsdom, Playwright (`frontend/a11y/`),
Cucumber + Serenity/JS (`acceptance-tests/`).

**Spec:** `docs/superpowers/specs/2026-12-20-unify-mi-naming-design.md`. Read it first. Its
"Classification" table and "Known strings, by place" list are the source of truth for every
string below.

## Global Constraints

- Agents, per the root `CLAUDE.md` "Orchestration and delegation": the `frontend-engineer` for
  `frontend/`, the `qa-engineer` for `acceptance-tests/`. Each reads its project's `CLAUDE.md`. No
  backend change.
- The exact copy:
  - «روش تولید (MI)», «روش‌های تولید (MI)», «افزودن روش تولید (MI)», «کد MI»;
  - the MI page description «برای هر گونه از محصول: کد MI، متراژ استاندارد و اجزا و مواد اولیه»;
  - the orders description's first part «هر سفارش و روش‌های تولید تخصیص‌یافته به آن».
- «(MI)» never appears inside a sentence: messages, descriptions, hints, empty states,
  confirmations and offer questions.
- These stay unchanged:
  - number-only labels and messages: «کد MI» columns and fields (the standard BOMs list, the daily
    BOM form, the MI form's «کد MI» field, «جستجوی کد MI یا محصول»), and messages about a specific
    code;
  - accessible-only names (`aria-label`s not shown as text);
  - filter options «دارای روش تولید» / «فاقد روش تولید»;
  - code identifiers, routes and spreadsheet headers.
- A sentence that quotes a renamed label quotes its new text.
- The Gherkin edits are only the three in Task 2. Business step wording («روش تولید "…"», «کد MI
  "…"») stays.
- Done = `make run-guardrails` green, or a full CI run on the wip branch (a broad change: choose
  the full acceptance suite). Report `make acceptance-scope`'s floor.

## Review Focus

1. **A label the lists miss** (a dialog head, a sheet title, a tooltip shown as text) would keep the
   old name. *Test:* Task 1 step 6's sweep. Its output, with every remaining hit classified, goes in
   the report.
2. **«(MI)» leaking into a sentence** (a message built by concatenating a label). *Test:* Task 1
   step 6 greps for `(MI)` and reviews every hit against the table.
3. **The orders tasks landing in between** (`orders-list-on-phone`, which splits the description
   into `description` + `descriptionDetail`). *Test:* Task 1 step 1's description assertion is on
   the rendered paragraph text. If the split has landed, apply the rule to `description` and keep
   `descriptionDetail` as is.
4. **An acceptance locator still on an old name** fails only in the full suite. *Test:* Task 2 step 1
   greps `acceptance-tests/screenplay` for every old string and must come back empty. Task 3 runs
   the full suite.
5. **The audit-log filter and the record-type label going out of step.** The audit scenario reads
   the record type as shown. *Test:* Task 2's renamed Gherkin step
   (`… با نوع رکورد "روش تولید (MI)" …`) passes in the full run.

---

### Task 1: Frontend copy

**Files:**
- Modify:
  - `frontend/src/app/core/identity/navigation.ts`
  - `frontend/src/app/app.routes.ts`
  - `frontend/src/app/core/products/product-list.ts`
  - `frontend/src/app/features/manufacturing-instructions/manufacturing-instructions-page.ts`,
    `mi-form-dialog.ts`, `confirm-delete-mi-dialog.ts`, `mi-offers.ts`
  - `frontend/src/app/features/products/product-mis.ts`, `product-profile-page.ts`,
    `products-page.ts`
  - `frontend/src/app/features/standard-boms/standard-bom-form-dialog.ts`
  - `frontend/src/app/features/orders/orders-page.ts`, `order-details-dialog.ts`,
    `order-form-dialog.ts`, `add-order-mi-code-dialog.ts`, `server-errors.ts`
  - `frontend/src/app/features/audit-log/record-type-labels.ts`, `field-labels.ts`
  - `frontend/CLAUDE.md`
- Test: the `*.spec.ts` beside each, and `frontend/a11y/accessibility.spec.ts`, wherever they quote
  an old string.

**Interfaces:**
- Consumes: nothing.
- Produces: the new visible strings, which Task 2's locators use verbatim:
  - «روش تولید (MI)» (menu, audit record type, standard BOM combobox);
  - «مدیریت روش‌های تولید (MI)»;
  - «افزودن روش تولید (MI)» (MI page button, product tab button, order details button, add dialog
    heading);
  - «ثبت روش تولید (MI) جدید», «ثبت روش تولید (MI)» (submit), «حذف روش تولید (MI)»,
    «تعریف روش تولید (MI) مشابه»;
  - «روش‌های تولید (MI)» (product tab, order form combobox, details subtitle);
  - «بله، افزودن روش تولید (MI)»;
  - «روش تولید (MI):» (standard BOM locked line).

- [ ] **Step 1: Change the specs first, to the new copy**

In every frontend spec that asserts a string listed in the spec's "Known strings, by place",
replace the expected text with the new one. Find them with:
`grep -rn -e 'روش تولید' -e 'روش‌های تولید' -e 'کدهای MI' -e 'افزودن کد MI' -e 'تعداد کد MI' -e 'دستور ساخت' frontend/src frontend/a11y --include=*.spec.ts`.
Add these assertions where none exists:
- `navigation.spec.ts`: the «اطلاعات پایه» group holds an entry labelled exactly
  «روش تولید (MI)».
- `manufacturing-instructions-page.spec.ts`: the `h1` is «مدیریت روش‌های تولید (MI)». The
  description is «برای هر گونه از محصول: کد MI، متراژ استاندارد و اجزا و مواد اولیه». A button is
  named «افزودن روش تولید (MI)». No text contains «دستور ساخت».
- `orders-page.spec.ts`: the column header is «تعداد روش تولید (MI)». The page description's text
  starts with «هر سفارش و روش‌های تولید تخصیص‌یافته به آن».
- `order-details-dialog.spec.ts`: the subtitle is «روش‌های تولید (MI)», the button is «افزودن روش
  تولید (MI)», and the in-use reason ends with «افزودن روش تولید همچنان ممکن است.».
- `order-form-dialog.spec.ts`: the field label is «روش‌های تولید (MI)», and the required message
  is «دست کم یک روش تولید انتخاب کنید.».
- `record-type-labels.spec.ts`: `ManufacturingInstruction` → «روش تولید (MI)».

- [ ] **Step 2: Run them to see them fail**

Run: `make run-unit-tests`
Expected: the changed and added assertions FAIL on the old copy. Nothing else fails.

- [ ] **Step 3: Change the copy**

Apply the spec's "Known strings, by place" list exactly, file by file, using the classification
table for anything not listed. Leave doc comments that describe behaviour as they are, unless they
quote a renamed visible string. Update the quote in that case.

- [ ] **Step 4: Run the unit tests**

Run: `make run-unit-tests`
Expected: all PASS.

- [ ] **Step 5: Run the browser gate**

Run: `make lint-accessibility`
Expected: all PASS. Update any a11y locator that named an old string (for example the
«افزودن کد MI» autocomplete audit) to the new name, and re-run.

- [ ] **Step 6: Sweep**

Run: `grep -rn -e 'روش تولید' -e 'روش‌های تولید' -e 'کدهای MI' -e 'کد MI' -e 'دستور ساخت' -e '(MI)' frontend/src --include=*.ts --include=*.html`
Expected: every hit is either already in the new form, or a sentence, a number-only label, an
accessible-only name, a filter option, or a comment. List any you left as-is that the spec doesn't
name, with its classification, for the report. No hit of «دستور ساخت» remains outside comments.

- [ ] **Step 7: Docs**

In `frontend/CLAUDE.md`:
- Replace every quoted old visible string in the MI, products, orders, standard BOM and audit-log
  sections with its new text.
- Add a short subsection "Naming the MI" under "Persian, RTL". It holds the spec's classification
  table: thing-labels take «(MI)», the add action is «افزودن روش تولید (MI)», sentences don't take
  «(MI)», and number-only labels stay «کد MI».

- [ ] **Step 8: Lint, format, commit**

Run: `make lint && make format && make lint-styles`
Expected: green. If not, run `make fix-violations`.

```bash
git add frontend
git commit -m "feat(naming): an MI is «روش تولید (MI)» on every label; its number stays «کد MI»"
```

### Task 2: Acceptance locators and the Gherkin lines that quote labels

**Files:**
- Modify:
  - `acceptance-tests/screenplay/ui/manufacturing-instructions-page.ts`
  - `acceptance-tests/screenplay/ui/product-profile-page.ts`
  - `acceptance-tests/screenplay/ui/products-page.ts`
  - `acceptance-tests/screenplay/ui/orders-page.ts`
  - `acceptance-tests/screenplay/planning/orders-form.ts`
  - `acceptance-tests/screenplay/ui/standard-boms-page.ts`
  - `acceptance-tests/screenplay/common/row-actions.ts`
  - `acceptance-tests/screenplay/home/main-menu-access.ts`
  - `acceptance-tests/screenplay/audit-logging/mi-audit.ts`
  - `acceptance-tests/screenplay/bom-registration/product-profile.ts`
  - `acceptance-tests/specs/bom-registration/registring-mi.feature`
  - `acceptance-tests/specs/audit-logging/viewing-audit-log.feature`
  - `acceptance-tests/CLAUDE.md` (where it quotes the old strings)

**Interfaces:**
- Consumes: Task 1's new strings (its Interfaces block), verbatim.
- Produces: nothing.

- [ ] **Step 1: Change the Gherkin lines**

- `registring-mi.feature`, example «جایگاه روش تولید در منو»: the expectation becomes
  `انتظار می رود "روش تولید (MI)" در آن منو درست بالای "محصولات" باشد`.
- `registring-mi.feature`, feature description, line 3: drop «دستور ساخت». Use the spec's
  suggested wording or an equivalent that keeps the meaning.
- `viewing-audit-log.feature`: the rule title becomes
  `قانون: ثبت، ویرایش و حذف روش تولید با نوع رکورد «روش تولید (MI)» در گزارش رویدادها ثبت می شود`.
  Its step becomes `… با نوع رکورد "روش تولید (MI)" در لیست رویدادهای سیستم باشد`. The event labels
  in its table (sentences) stay.

- [ ] **Step 2: Run the affected features to see them fail**

Run: `make run-acceptance-tests ACCEPTANCE_PATHS="specs/bom-registration/registring-mi.feature specs/audit-logging/viewing-audit-log.feature specs/planning specs/bom-registration/browsing-products.feature specs/bom-registration/registring-standard-bom.feature"`
(or the scoped CI equivalent under `CABLAN_HEAVY_CHECKS_IN_CI`).
Expected: the scenarios that reach a renamed control FAIL on stale locators, and so do the menu and
audit steps (no trail or record type for «روش تولید (MI)»).

- [ ] **Step 3: Update the locators and lookup keys**

Swap every old string in the files above for Task 1's new one:
- the `MAIN_MENU_TRAILS` key «روش تولید (MI)»;
- the `RECORD_TYPE_BY_LABEL` key «روش تولید (MI)»;
- the `ProductProfileTab` union member «روش‌های تولید (MI)»;
- `ACCEPT_MI_OFFER`;
- the buttons, heading and comboboxes by name;
- `cssContainingText('p', 'روش تولید (MI):')`.

`common/record-dependents.ts`' «روش تولید» is a sentence fragment of the dependents message, so
leave it. Confirm with:
`grep -rn -e "'روش تولید'" -e "'روش‌های تولید'" -e 'کدهای MI' -e 'افزودن کد MI' -e 'روش تولید جدید' -e 'تعریف روش تولید' -e 'مدیریت روش‌های تولید' acceptance-tests/screenplay`.
Every remaining hit must be a comment or the dependents fragment.

- [ ] **Step 4: Run them to see them pass**

Run the same command as step 2.
Expected: all PASS. Then run `make -C acceptance-tests typecheck` (or the project's lint target)
green.

- [ ] **Step 5: Docs and commit**

Update `acceptance-tests/CLAUDE.md` wherever it quotes a renamed label.

```bash
git add acceptance-tests
git commit -m "test(naming): locators and label-quoting Gherkin follow «روش تولید (MI)»"
```

### Task 3: Guardrails

**Files:** none.

- [ ] **Step 1: Acceptance scope**

Run: `make acceptance-scope`
Expected: a floor covering at least planning, bom-registration, audit-logging and home, probably
`all`. Record it.

- [ ] **Step 2: Guardrails**

Run: `make run-guardrails`, or a full CI run on the wip branch.
Expected: all ten checks green. Report the floor, the run's link, and the list from Task 1 step 6.
