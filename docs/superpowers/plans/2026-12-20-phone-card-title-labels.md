# A label beside a number or code that titles a phone card — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a phone, a card whose title is an identifier number or code, a date or a time shows
its column's name small and muted beside the bold value, for example «شماره سفارش  ORD-5001».
Name-titled cards and the desktop don't change.

**Architecture:** An opt-in class `table--labelled-title` on a `<table mat-table>`. Inside the
existing `@container stacked-table (width < 40rem)` block of `_stacked-table.scss`, that class
brings back the title cell's `::before` label (the `data-label` the directive already writes) and
lays the cell out as one wrapping row. The class goes on every table whose first displayed column
is a number, code, date or time.

**Tech Stack:** Angular 21 + Material 21, SCSS container queries, Playwright (`frontend/a11y/`),
Vitest.

**Spec:** `docs/superpowers/specs/2026-12-20-phone-card-title-labels-design.md`. Read it first; it
has the approaches, the known table list and the classification rule.

## Global Constraints

- Only `frontend/` changes. The orchestrator dispatches the `frontend-engineer` (root `CLAUDE.md`).
  No backend, `acceptance-tests/` or Gherkin change.
- Read `frontend/CLAUDE.md` "Phones" and the `cablan-design-system` skill first.
- `make lint-styles` rules:
  - tokens only;
  - BEM class names;
  - no `.mat-*` or `::ng-deep` selector;
  - logical properties only.
- No new token.
- Class name, exactly: `table--labelled-title`.
- The label's text is the column header's own (`data-label`). Its style is `--cablan-meta` with
  `--mat-sys-on-surface-variant` and normal weight. The value stays semibold.
- The label keeps `/ ''` alternative text, so a screen reader doesn't read it twice.
- DOM unchanged except the class on opted-in `<table>`s. No column reorder. The 40rem threshold
  stays, and nothing changes above it.
- Opt in: an identifier number or code, a date, a time. Leave: a name of a person, a product, a
  piece of equipment, a component or an activity.
- Done = `make run-guardrails` green, or a full CI run on the wip branch (shared styles: full
  acceptance suite).

## Review Focus

1. **A long code beside a long label** (an MI code like «MI-100-ABC-…») must wrap inside the card,
   with no sideways scroll. *Test:* the existing phone audits' `expectNoSidewaysScroll` on every
   route. Keep `flex-wrap: wrap` and the cell's `overflow-wrap: anywhere`.
2. **The orders title is a button.** The label must sit beside it, and the row-wide tap area must
   still work. *Test:* the existing `orders card is tappable across its width` stays green.
3. **A name-titled list must not gain a label.** *Test:* Task 1, the `/products` assertion.
4. **A table missed by the inventory** keeps a bare number. *Test:* Task 2 step 1's inventory
   table goes in the report, every stacked table classified.
5. **Dark scheme contrast** of the muted label. *Test:* the per-scheme phone audits (axe
   `color-contrast`) on `/orders`, `/standard-boms` and `/materials`.

---

### Task 1: The labelled-title style, proven on `/orders`

**Files:**
- Modify: `frontend/src/styles/_stacked-table.scss`
- Modify: `frontend/src/app/features/orders/orders-page.ts` (class on its `<table mat-table>`)
- Test: `frontend/a11y/accessibility.spec.ts`

**Interfaces:**
- Consumes: the existing phone block, `seedAuthenticatedPage`, the `**/api/orders` stub (first row
  `SO-9999`), and the stubbed `/products` list.
- Produces: the class `table--labelled-title`, which Task 2 adds to the other tables.

- [ ] **Step 1: Change the browser checks**

In `stacked list rows are titled cards at 375px` (phone block, on `/orders`):
- Replace `expect(card.titleLabel).toBe('none')` with: the title cell's
  `getComputedStyle(td, '::before').content` contains `شماره سفارش`.
- Add: that `::before`'s computed `font-weight` is below 600. The `bdi.cell-id` weight stays
  `>= 600`.
- Add: the title cell's computed `display` is `flex`. The `bdi.cell-id`'s top is within 8px of the
  cell's content top (beside the label, not under it).

Add `name-titled cards show no label at 375px` on `/products`: the first `tbody tr`'s first `td`
has `getComputedStyle(td, '::before').content === 'none'`.

- [ ] **Step 2: Run them to see them fail**

Run: `make lint-accessibility`
Expected: the `/orders` label checks FAIL (content `none`, display `grid`). The `/products` check
PASSES; it is a guard.

- [ ] **Step 3: Add the style**

Inside the container query of `_stacked-table.scss`, after the title rules:
- `.stacked-table table.table--labelled-title tbody td:first-child[data-label]`:
  `display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--cablan-space-2);`.
- Its `::before`: `content: attr(data-label); content: attr(data-label) / '';`, plus
  `font: var(--cablan-meta); font-weight: normal; color: var(--mat-sys-on-surface-variant);`.

Extend the file's header comment: a table whose title is a number, code, date or time opts in
with `table--labelled-title`, and its title then shows its column name beside the value.

- [ ] **Step 4: Put the class on `/orders`' table**

`<table mat-table class="table--labelled-title" …>` in `orders-page.ts`.

- [ ] **Step 5: Run them to see them pass**

Run: `make lint-accessibility`
Expected: all PASS, including `orders card is tappable across its width`, every route's
no-sideways-scroll, and the desktop guard.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/styles/_stacked-table.scss frontend/src/app/features/orders/orders-page.ts frontend/a11y/accessibility.spec.ts
git commit -m "feat(stacked-table): a number-titled phone card shows its column name beside the value"
```

### Task 2: Opt in every number-, code-, date- or time-titled table

**Files:**
- Modify: the templates of the tables the inventory opts in. Known:
  - `features/boms/boms-page.ts`;
  - `features/standard-boms/standard-boms-page.ts`;
  - `features/manufacturing-instructions/manufacturing-instructions-page.ts`;
  - `features/materials/materials-page.ts`;
  - the pro-formas list under `features/finance/`;
  - the QC visits sheet under `features/qc-executions/`;
  - `features/products/product-mis.ts` (the `registeredAt` table);
  - the import previews whose first column is a row number.
- Test: the existing unit spec beside each changed page, and `frontend/a11y/accessibility.spec.ts`.
- Modify: `frontend/CLAUDE.md`, `frontend/.claude/skills/cablan-design-system/SKILL.md`.

**Interfaces:**
- Consumes: Task 1's `table--labelled-title`.
- Produces: nothing.

- [ ] **Step 1: Inventory**

List every `<table mat-table>` under `frontend/src/app`, and for each its **first displayed
column**: the first entry of its `matHeaderRowDef` / `matRowDef` columns array, not template
order. Classify each by the Global Constraints rule. Write the table (file, first column, opt
in or leave, reason) into the task report. Expect the spec's known list. Note every borderline call.

- [ ] **Step 2: Add unit assertions**

For each opted-in page that has a unit spec rendering its table, add
`it('labels its card title on a phone', …)`: the rendered `table` has the class
`table--labelled-title`. For `products-page.spec.ts` (or `product-table`'s spec), add the reverse:
its table lacks the class.

Run: `make run-unit-tests`
Expected: the new opt-in assertions FAIL, and the products guard PASSES.

- [ ] **Step 3: Add the class**

Add `table--labelled-title` to each opted-in `<table mat-table>`, merged with any class already
there.

- [ ] **Step 4: Run unit tests and the browser gate**

Run: `make run-unit-tests && make lint-accessibility`
Expected: all PASS, including both schemes at 375px on every route.

Also add one browser check in the phone block, `code-titled cards show their column name at 375px`,
on `/standard-boms` (its stub has rows): the first row's first `td::before` content contains
`کد MI`. If `/standard-boms` has no stubbed rows, use `/materials` and its code header's text.

- [ ] **Step 5: Look at it**

With the `run` skill at 375px in both schemes, look at:
- `/orders`, `/boms`, `/standard-boms`, the MIs page, `/materials`;
- a product's MI tab with its history;
- `/products`, `/equipment`, `/users`, which must have no label.

At 1280px they must be unchanged tables. Decide `white-space: nowrap` on the label by eye (spec,
"Left to the builder"). If you add it, re-run `make lint-styles && make lint-accessibility`.

- [ ] **Step 6: Docs**

- `frontend/CLAUDE.md` "Phones", the "Tables fold into cards" bullet: a table whose first column is
  an identifier number or code, a date or a time adds `table--labelled-title`, and its card title
  then shows the column name small beside the value. Name-titled tables don't.
- `cablan-design-system` SKILL, "Tables on a phone fold into cards": the same rule in one line.

- [ ] **Step 7: Lint, format, commit**

Run: `make lint-styles && make format && make lint`
Expected: green. If not, run `make fix-violations`.

```bash
git add frontend
git commit -m "feat(stacked-table): number-, code- and date-titled lists label their phone card titles"
```

### Task 3: Guardrails

**Files:** none.

- [ ] **Step 1: Run the guardrails**

Run: `make acceptance-scope`, then `make run-guardrails`, or a full CI run on the wip branch.
Expected: the floor (probably `all`, because of the shared styles) is reported, and all ten checks
are green. Report the inventory from Task 2 step 1 too.
