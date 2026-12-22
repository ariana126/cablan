# Customer account: unbroken row lines — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a customer's account page at desktop widths, every row of the «دریافت‌ها» and «تسویه‌های فعال» tables has one unbroken bottom line, with the row's buttons vertically centred, however tall another cell grows.

**Architecture:** Today the actions `<td mat-cell class="cell-actions">` is `display: flex` (global helper in `frontend/src/styles/_layout.scss`), so it stops being a table cell and its bottom border sits at the height of its buttons, not of the row. The fix leaves the `<td>` a plain table cell and moves `class="cell-actions"` onto a `<div>` inside it that holds the buttons. The change is page-local: nothing global changes behaviour, only the helper's comment.

**Tech Stack:** Angular 21 (zoneless, Material 21 `mat-table`), Vitest on jsdom for structure, Playwright (`frontend/a11y/`) for layout.

**Spec:** [the design](../specs/2026-12-22-customer-account-table-row-lines-design.md)

## Global Constraints

- Frontend only. The root `CLAUDE.md` says the orchestrator dispatches `frontend-engineer` for `frontend/`, and that agent reads `frontend/CLAUDE.md` and the `cablan-design-system` skill first.
- No change to any text, column, button, `aria-label`, `can*` gating, table `aria-label` or DOM order of the buttons.
- The phone layout (container under 40rem, `_stacked-table.scss`) must look as it does today: the actions cell is the card's footer under its divider, buttons at the end.
- `make lint-styles`: logical properties only, no `.mat-*` selectors, no literal values.
- Do not touch the other pages that use `.cell-actions`. That is out of scope.
- No Gherkin or acceptance-tests change.
- Zoneless specs: act, `await fixture.whenStable()`, assert. Never `fixture.detectChanges()`.

## Review Focus

- **A settlement whose text wraps** (a long receipt label and pro-forma title) must not break the settlements row line either. The layout check covers both tables.
- **A row with no buttons at all**: a receipt with every `can*` false. Its actions cell holds an empty wrapper and must still span the row with no stray height. The layout check runs over every row, so a stub row with no buttons is checked if present. The existing third receipt has only «بازگرداندن». Leave this as is unless the check reveals a problem.
- **Phone cards**: the actions footer keeps its divider and end-aligned buttons. The existing 375px audit of `ACCOUNT_ROUTE` must stay green. Look at it by hand too.
- **Set-aside (muted) rows** (`receipt--aside`) keep their colour. The wrapper must not reset `color`.
- **Material overriding `vertical-align`**: if the rendered buttons are not centred, add `vertical-align: middle` on a page class on the `<td>` (spec: "Technical decisions"). The centring assertion in Task 1 catches this.

---

### Task 1: Actions in a wrapper inside a real table cell, proven in the browser

**Files:**
- Modify: `frontend/src/app/features/finance/customer-account-page.ts` (template: the `actions` column of «دریافت‌ها», around lines 338–392, and of «تسویه‌های فعال», around lines 487–503)
- Modify (only if needed, see Step 5): `frontend/src/app/features/finance/customer-account-page.scss`
- Modify: `frontend/src/styles/_layout.scss` (comment above `.cell-actions` only)
- Modify: `frontend/CLAUDE.md` (finance area 4, the «The page» bullet: one sentence)
- Test: `frontend/src/app/features/finance/customer-account-page.spec.ts`
- Test: `frontend/a11y/accessibility.spec.ts`

**Interfaces:**
- Consumes: the existing `setUp()` helpers in the page spec (`answer`, `table`, `root`). In the a11y spec it consumes `seedAuthenticatedPage`, `waitForRenderToSettle`, `ACCOUNT_ROUTE` (declared around line 3070) and the `SAMPLE_CUSTOMER_ACCOUNT` stub, whose third receipt (`rcp-410-1`, set aside, `inNosa: false`, `receipt-mismatch`) has the long «شرح» «rcp-410-1 (در نوسا یافت نشد)» and «هشدار» «مغایرت دریافت — در نوسا یافت نشد».
- Produces: markup `<td mat-cell *matCellDef="…"><div class="cell-actions">…buttons…</div></td>` in both actions columns. The `<td>` has no `cell-actions` class.

- [ ] **Step 1: Write the failing layout check** in `frontend/a11y/accessibility.spec.ts`, placed after the finance area 4 dialog audits (so after `ACCOUNT_ROUTE` is declared), with a doc comment naming the bug.

```ts
/**
 * A customer account's row actions sit in a wrapper inside a real table cell: on the `<td>` itself
 * `.cell-actions`' flex stopped it being a cell, so when «شرح» or «هشدار» wrapped, the line under
 * that row broke beside «هشدار». Every cell of a row ends where the row ends; the buttons are centred.
 */
test("a customer account's row lines run unbroken under a wrapped receipt", async ({ page }) => {
  await seedAuthenticatedPage(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(ACCOUNT_ROUTE);
  await expect(page.getByRole('table', { name: 'دریافت‌ها' })).toBeVisible();
  await waitForRenderToSettle(page);

  for (const name of ['دریافت‌ها', 'تسویه‌های فعال']) {
    const rows = await page.getByRole('table', { name }).evaluate((table) =>
      [...table.querySelectorAll('tbody tr')].map((row) => {
        const box = row.getBoundingClientRect();
        const actions = row.querySelector('td:last-child .cell-actions')?.getBoundingClientRect();
        return {
          rowBottom: box.bottom,
          rowCentre: box.top + box.height / 2,
          cellBottoms: [...row.querySelectorAll('td')].map((cell) => cell.getBoundingClientRect().bottom),
          actionsCentre: actions ? actions.top + actions.height / 2 : null,
          rowHeight: box.height,
        };
      }),
    );
    expect(rows.length, `«${name}» has rows`).toBeGreaterThan(0);
    for (const [index, row] of rows.entries()) {
      for (const bottom of row.cellBottoms) {
        expect(Math.abs(bottom - row.rowBottom), `«${name}» row ${index + 1}: a cell ends above its row`).toBeLessThanOrEqual(1);
      }
      expect(row.actionsCentre, `«${name}» row ${index + 1}: actions wrapper`).not.toBeNull();
      expect(Math.abs((row.actionsCentre ?? 0) - row.rowCentre)).toBeLessThanOrEqual(2);
    }
  }
});
```

Also assert that the wrap the test depends on really happens: the `rcp-410-1` row's `rowHeight` is greater than the first row's. If it is not, see Step 2.

- [ ] **Step 2: Run it and see it fail for the right reason**

Run: `make lint-accessibility` (the CI-only guard `CABLAN_HEAVY_CHECKS_IN_CI` may refuse it. If so, say so, and run it through a `wip/*` CI dispatch instead).
Expected: FAIL in this test with «a cell ends above its row» on the `rcp-410-1` row of «دریافت‌ها», or with the actions wrapper `null`, since today the `.cell-actions` element *is* the `<td>`. If the failure is only the wrapper-null one and no row is taller than the others, the stub doesn't wrap at 1280. Retry at `{ width: 1024, height: 720 }`, which still gives the sheet over 40rem. If that does not wrap either, give this test a test-local `page.route` for `/api/finance/customer-account` (pathname predicate, registered after `seedAuthenticatedPage`) returning `SAMPLE_CUSTOMER_ACCOUNT` with a longer `rcp-410-1` description. Never edit the shared stub for this.

- [ ] **Step 3: Write the failing structure spec** in `customer-account-page.spec.ts`:

```ts
it('puts each row’s actions in a wrapper inside a real table cell, so the row’s line runs unbroken', async () => {
  const { answer, table } = await setUp();
  await answer();

  for (const name of ['دریافت‌ها', 'تسویه‌های فعال']) {
    const cells = [...(table(name).element?.querySelectorAll('tbody td:last-child') ?? [])];
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      expect(cell.classList.contains('cell-actions')).toBe(false);
      const wrapper = cell.querySelector(':scope > .cell-actions');
      expect(wrapper).not.toBeNull();
      expect(cell.querySelectorAll('button').length).toBe(wrapper?.querySelectorAll('button').length);
    }
  }
});
```

Run: `make -C frontend run-unit-tests`
Expected: FAIL (the `<td>` carries `cell-actions`, and there is no wrapper).

- [ ] **Step 4: Change the template.** In both `actions` columns, remove `class="cell-actions"` from `<td mat-cell>` and wrap the existing `@if`/button content in `<div class="cell-actions">…</div>`. Move nothing else, rename nothing, change no attribute.

- [ ] **Step 5: Run both tests and check centring**

Run: `make -C frontend run-unit-tests`, then `make lint-accessibility`.
Expected: both PASS, and the existing a11y audits of `ACCOUNT_ROUTE` (desktop and 375px, both schemes) stay green. If only the centring assertion fails, add a page class on the two actions `<td>`s (for example `class="account-actions-cell"`) with `vertical-align: middle` in `customer-account-page.scss`, then re-run.

- [ ] **Step 6: Document the pitfall.**
  - `_layout.scss`: extend the comment above `.cell-actions`. Put it on a wrapper inside the cell wherever a row can grow taller than its buttons, because on a `<td>` its `display: flex` stops the cell being a table cell and its border no longer spans the row (the customer account page does this).
  - `frontend/CLAUDE.md`, finance area 4, «The page» bullet: add "Its two actions columns hold their buttons in a `.cell-actions` `<div>` inside the `<td>`, so a wrapped «شرح» or «هشدار» doesn't break the row's line."

  Run: `make format` and `make lint-styles`.
  Expected: clean. Use `make fix-format` if Prettier reflows CLAUDE.md.

- [ ] **Step 7: Look at it.** With `make up`, open `/finance/customer-accounts/<a flagged account>` at 1280px and at 375px (the `run` / chrome-browser skills). At 1280px the set-aside receipt's row line is unbroken and its «بازگرداندن» is centred. At 375px each card's footer still has its divider and end-aligned buttons, as before.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/app/features/finance/customer-account-page.ts \
        frontend/src/app/features/finance/customer-account-page.spec.ts \
        frontend/a11y/accessibility.spec.ts frontend/src/styles/_layout.scss frontend/CLAUDE.md
# plus customer-account-page.scss if Step 5 needed it
git commit -m "fix(finance): a customer account's row lines run unbroken beside a wrapped warning"
```

### Task 2: Definition of done

- [ ] **Step 1:** Run `make run-guardrails` (root). Expected: all ten checks green. If the heavy-checks guard refuses, use a scoped or full CI run on the wip branch, as the root `CLAUDE.md` "Definition of done" describes.
- [ ] **Step 2:** Run `make acceptance-scope` and record the floor. No areas need adding: no role, name or table label moved. List the floor and the run's link in the final report and in the `feat`/`fix` commit body, as the root `CLAUDE.md` requires.
