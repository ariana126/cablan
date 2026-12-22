# Finance lists: whole row opens — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/finance/proformas` and `/finance/customer-accounts`, a click or tap anywhere on a row
or card opens that pro-forma or customer account, the same way `/orders` does.

**Architecture:** Frontend only, and mostly CSS. Each row's existing link gets its hit area stretched
over the row (`tr[mat-row] { position: relative; cursor: pointer }` plus the link's
`::after { position: absolute; inset: 0 }`). A decorative `next` chevron shows at the card's end
edge in the phone layout. No click handler on the `tr`, no new control, no change to accessible
names. This is a copy of the `/orders` pattern (`frontend/src/app/features/orders/orders-page.scss`).

**Tech Stack:** Angular 21, Angular Material 21 (`mat-table`, `mat-icon`), SCSS with design tokens,
Vitest + jsdom, Playwright (`frontend/a11y/accessibility.spec.ts`).

**Spec:** [2026-12-22-finance-lists-whole-row-opens-design.md](../specs/2026-12-22-finance-lists-whole-row-opens-design.md)

## Global Constraints

- All work is in `frontend/`. Per the root `CLAUDE.md` it goes to the `frontend-engineer` agent,
  which reads `frontend/CLAUDE.md` and the `cablan-design-system` skill first.
- No backend, API contract, gateway or acceptance-tests change. No Gherkin change.
- Styles use tokens only (`make lint-styles`), with logical properties only, and no `.mat-*`
  selectors. The values are copied from `orders-page.scss`: chevron `inset-inline-end:
  var(--cablan-space-4)`, card `padding-inline-end: calc(var(--cablan-space-4) +
  var(--cablan-space-6) + var(--cablan-space-2))`, colour `var(--mat-sys-on-surface-variant)`.
- The phone layout is `@container stacked-table (width < 40rem)`, never a media query.
- Unchanged: the link named by the pro-forma number alone (`href /finance/proformas/<reference>`);
  the link named by the customer's name, or the code when there is no name (`href
  /finance/customer-accounts/<encoded code>`); every `td`'s text; the column order; the `«وضعیت»`
  filter; paging. No hint sentence above the list.
- Icons: `<mat-icon appIcon="next" … />` (the `Icon` directive from `ui/icon/`, plus `MatIcon`). It
  renders an `aria-hidden` SVG with no text.
- Zoneless specs: act, `await fixture.whenStable()`, assert. Never `detectChanges()`.

## Review Focus

1. **The arrow swallowing the tap.** A tap on the chevron itself must still open the record
   (`pointer-events: none`). Pinned by the a11y "tapping the arrow" tests in Task 3.
2. **The arrow on a desktop row.** It must be hidden when the table is a table. Pinned by the a11y
   desktop test in Task 3.
3. **A customer with no name.** The «مشتری» link reads the code. The chevron must not change that
   text or the link's name. Pinned by the unchanged existing link/rows tests plus Task 2's assertion
   that the chevron is outside the link.
4. **The far edge of the row.** A click at the end opposite the link, and in RTL that is the row's
   left, must navigate. Pinned by the a11y click tests in Task 3. On pro-formas that edge holds the
   «هشدار» pills. If a pill or the status badge is positioned, it paints over the overlay and takes
   the click. The far-edge test catches that. Fix it in the page's stylesheet without changing the
   pill components: give the overlay `z-index: 1`.
5. **Keyboard.** Still one Tab stop per row, the link, and no `tabindex` on the `tr`. Pinned in
   Tasks 1 and 2.

---

### Task 1: Pro-formas list — row opens its pro-forma

**Files:**
- Modify: `frontend/src/app/features/finance/proformas-page.ts`
- Modify: `frontend/src/app/features/finance/proformas-page.scss`
- Test: `frontend/src/app/features/finance/proformas-page.spec.ts`

**Interfaces:**
- Produces: class `proforma-chevron` on a `mat-icon` in each `td.mat-column-number`, and the existing
  `a.proforma-link` with a stretched `::after`. Task 3 locates `.proforma-chevron`.

- [ ] **Step 1: Write the failing test** in `proformas-page.spec.ts`, beside «links each number to
  its pro-forma's page…»:

```ts
it('lets the number link stand for its whole row, with a card arrow beside it', async () => {
  const root = await answered({ items: PROFORMAS });

  for (const row of table(root)!.querySelectorAll('tbody tr')) {
    expect(row.getAttribute('tabindex')).toBeNull();
    expect(row.querySelectorAll('a')).toHaveLength(1);
    const cell = row.querySelector('td.mat-column-number')!;
    expect(cell.querySelector('a.proforma-link')).not.toBeNull();
    const arrows = cell.querySelectorAll('mat-icon.proforma-chevron');
    expect(arrows).toHaveLength(1);
    expect(arrows[0].getAttribute('aria-hidden')).toBe('true');
    expect(arrows[0].closest('a')).toBeNull();
  }
  expect(rows(root).map((cells) => cells[0])).toEqual(['1405091401', '1405090801']);
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `docker compose run --rm app npm test` (from `frontend/`) or `make run-unit-tests`.
Expected: the new test FAILS (no `mat-icon.proforma-chevron`). All others pass.

- [ ] **Step 3: Implement.**
  - Template: in the `number` cell, after the `</a>`, add `<mat-icon appIcon="next"
    class="proforma-chevron" />` with a short comment (decoration, card layout only, taps go through
    to the link's stretched hit area). Add `Icon` and `MatIcon` to `imports`.
  - SCSS: add `tr[mat-row] { position: relative; cursor: pointer; }` (keep the hover tint). Add
    `.proforma-link::after { position: absolute; inset: 0; content: ''; }` with a comment that the link
    stays static so the row anchors the overlay. Add `.proforma-chevron { display: none; }`. Inside
    `@container stacked-table (width < 40rem)`, add the row's `padding-inline-end` and the chevron's
    `display: block; position: absolute; inset-block-start: 50%; inset-inline-end:
    var(--cablan-space-4); translate: 0 -50%; color: var(--mat-sys-on-surface-variant);
    pointer-events: none;`. These are the values from `orders-page.scss`.
  - Class doc comment: in the markup contract, say that the number link's hit area covers its row
    (never a click handler on the `tr`), and that the card shows a decorative `next` arrow at its end
    edge.

- [ ] **Step 4: Run the tests and see them pass**

Run: `make run-unit-tests`. Expected: PASS, including the existing `rows`/links/columns tests,
unchanged.

- [ ] **Step 5: Lint and commit**

Run: `make lint-styles && make lint && make format` (`make fix-format` if needed). Expected: clean.

```bash
git add frontend/src/app/features/finance/proformas-page.ts frontend/src/app/features/finance/proformas-page.scss frontend/src/app/features/finance/proformas-page.spec.ts
git commit -m "feat(finance): a click anywhere on a pro-forma row opens it"
```

### Task 2: Customer-accounts list — row opens its account

**Files:**
- Modify: `frontend/src/app/features/finance/customer-accounts-page.ts`
- Modify: `frontend/src/app/features/finance/customer-accounts-page.scss`
- Test: `frontend/src/app/features/finance/customer-accounts-page.spec.ts`

**Interfaces:**
- Produces: class `account-chevron` on a `mat-icon` in each `td.mat-column-customer`, and the existing
  `a.account-link` with a stretched `::after`. Task 3 locates `.account-chevron`.

- [ ] **Step 1: Write the failing test** in `customer-accounts-page.spec.ts`, after «links each
  customer to its account…»:

```ts
it('lets the customer link stand for its whole row, with a card arrow beside it', async () => {
  const { root } = await loaded();

  for (const row of table(root).element!.querySelectorAll('tbody tr')) {
    expect(row.getAttribute('tabindex')).toBeNull();
    expect(row.querySelectorAll('a')).toHaveLength(1);
    const cell = row.querySelector('td.mat-column-customer')!;
    expect(cell.querySelector('a.account-link')).not.toBeNull();
    const arrows = cell.querySelectorAll('mat-icon.account-chevron');
    expect(arrows).toHaveLength(1);
    expect(arrows[0].getAttribute('aria-hidden')).toBe('true');
    expect(arrows[0].closest('a')).toBeNull();
  }
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `make run-unit-tests`. Expected: the new test FAILS. The others pass.

- [ ] **Step 3: Implement**, the same way as Task 1's Step 3. Put the chevron in the `customer` cell
  after the `</a>`. Name the classes `.account-link::after` and `.account-chevron`. Import `Icon` and
  `MatIcon`, and update the class doc comment.

- [ ] **Step 4: Run the tests and see them pass**

Run: `make run-unit-tests`. Expected: PASS. «lists each account in the contract's columns…» and
«links each customer…» still pass unchanged (the arrow adds no text and no link).

- [ ] **Step 5: Lint and commit**

Run: `make lint-styles && make lint && make format`. Expected: clean.

```bash
git add frontend/src/app/features/finance/customer-accounts-page.ts frontend/src/app/features/finance/customer-accounts-page.scss frontend/src/app/features/finance/customer-accounts-page.spec.ts
git commit -m "feat(finance): a click anywhere on a customer-account row opens it"
```

### Task 3: Browser checks — far-edge click, arrow on cards only, arrow lets taps through

**Files:**
- Test: `frontend/a11y/accessibility.spec.ts`

**Interfaces:**
- Consumes: `.proforma-chevron` (Task 1) and `.account-chevron` (Task 2). It also uses the file's
  existing `seedAuthenticatedPage`, `waitForRenderToSettle`, `boxOf`, the `phone` viewport, and the
  `test.describe('on a phone, portrait', …)` block. The stubs already list pro-forma `1405091401`
  (reference `1`) first, and account `02/1/001` first.

- [ ] **Step 1: Write the tests.** Model them on the orders tests "orders list is unchanged on a
  desktop", "orders card is tappable across its width", and "tapping the arrow opens the order's
  details". Assert on the URL with `await expect(page).toHaveURL(…)`, not on the detail page's content.
  - Desktop, at top level beside the orders desktop test, light scheme, one test per list:
    - `finance lists: no arrow on a desktop row`: `.proforma-chevron` / `.account-chevron` first is
      hidden.
    - `pro-forma row opens from its far edge on a desktop`: click at `box.x + 10`, the row's vertical
      centre, on the first `tbody tr` of `/finance/proformas`. Expect URL `/\/finance\/proformas\/1$/`.
    - `customer-account row opens from its far edge on a desktop`: the same on
      `/finance/customer-accounts`. Expect URL `/\/finance\/customer-accounts\/02%2F1%2F001$/`.
  - Inside `on a phone, portrait`:
    - `pro-forma card is tappable across its width at ${phone.width}px` and the customer-account twin:
      the same click and URLs as above.
    - `finance cards show an arrow at the end edge at ${phone.width}px`, for each list: the chevron is
      visible and inside the card, `arrow.left - card.left < 48` (RTL end edge), and it is vertically
      centred within 4px.
    - `tapping a finance card's arrow opens it at ${phone.width}px`, for each list:
      `document.elementFromPoint` at the arrow's centre, `.closest('a')`, has `href` equal to the
      expected path (`/finance/proformas/1`, `/finance/customer-accounts/02%2F1%2F001`). Then click it
      and expect the URL.

- [ ] **Step 2: Run them**

Run: `make lint-accessibility` (heavy; if `CABLAN_HEAVY_CHECKS_IN_CI` is set it refuses, so leave it
to CI and say so in the report). Expected: the new tests PASS, and every route audit stays green in
both schemes.

- [ ] **Step 3: Commit**

```bash
git add frontend/a11y/accessibility.spec.ts
git commit -m "test(finance): whole-row opening of the pro-forma and customer-account lists in a browser"
```

### Task 4: Docs and guardrails

**Files:**
- Modify: `frontend/CLAUDE.md` (the Finance section's list bullets)
- Modify: `frontend/src/styles/_stacked-table.scss` (header comment only)

- [ ] **Step 1: Update the docs.** In `frontend/CLAUDE.md`, area 1's list bullet and area 4's «The
  list» bullet: say that the link's hit area covers its row (the `/orders` pattern) and that the card
  shows a decorative `next` arrow. In `_stacked-table.scss`'s header, extend "(`/orders`,
  `/products`)" with the two finance lists.

- [ ] **Step 2: Run the guardrails**

Run: `make run-guardrails` from the repo root, or the scoped CI route the root `CLAUDE.md` allows
(`make acceptance-scope` for the floor, then a green `ci-scoped.yml` run that covers it). Expected:
all green. Report the floor and the run link if scoped.

- [ ] **Step 3: Commit**

```bash
git add frontend/CLAUDE.md frontend/src/styles/_stacked-table.scss
git commit -m "docs(frontend): finance lists open from anywhere on a row"
```
