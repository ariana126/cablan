# The receipts table's row actions stay in view: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a customer account's page, the «دریافت‌ها» table keeps its actions column pinned to its inline-end (left) edge while the table scrolls sideways, as «مرجوعی‌ها» already does.

**Architecture:** One attribute, Material's `stickyEnd`, on the receipts table's `actions` column definition in `customer-account-page.ts`. A unit test pins both tables' pinned actions. The page's class comment records it. No DOM order, column, style, backend, API or Gherkin change.

**Tech Stack:** Angular 21 (zoneless), Angular Material `mat-table`, Vitest with jsdom.

**Spec:** `docs/superpowers/specs/2026-12-28-customer-account-receipt-actions-pinned-design.md`

## Global Constraints

- The task belongs to `frontend/` alone. Its implementer is `frontend-engineer`, who reads `frontend/CLAUDE.md`, `frontend/src/app/ui/CLAUDE.md` and `frontend/src/app/features/finance/CLAUDE.md` first.
- The buttons, which ones show, their labels, the table's columns and their order don't change.
- The actions stay in a `.cell-actions` `<div>` inside the `<td>`. The page's markup contract (its class comment) stays as it is otherwise.
- The phone view (container below 40rem, cards) must look as it does today.
- No selector on Material's own classes and no physical CSS property (`make lint-styles`).
- No `.feature` file or step definition changes. No backend change.

## Review Focus

1. **The phone's cards (375px).** A sticky cell inside a card must not float, overlap or leave a gap. Expected: the card looks exactly like today's. «مرجوعی‌ها» on the same page is the reference. Checked by hand in Task 1, step 6.
2. **Desktop scroll in RTL.** The column must stick to the left edge, not the right. Expected: when the table is scrolled, the other columns pass under the actions column on the left. Checked by hand in Task 1, step 6.
3. **A receipt with no action** (fully allocated). Its pinned cell is empty, but it must still cover what scrolls under it. Expected: an empty pinned cell with the table's background, and the row line unbroken. Checked by hand in Task 1, step 6. The existing test "puts each row's actions in a wrapper…" keeps the structure.
4. **Rows of a set-aside receipt** (`.receipt--aside`, muted). Expected: the pinned cell matches the row's muted text. Checked by hand.
5. **A regression that drops `stickyEnd` from either table.** Expected: a unit test fails. That is Task 1's new test.

---

### Task 1: Pin the receipts table's actions column

**Files:**
- Modify: `frontend/src/app/features/finance/customer-account-page.ts` (the `matColumnDef="actions"` of the «دریافت‌ها» table, near line 370; the class comment above `@Component`)
- Test: `frontend/src/app/features/finance/customer-account-page.spec.ts`

**Interfaces:**
- Consumes: the spec file's existing `setUp()`, which returns `answer` and `table(name)`. `table(name).element` is the `<table>` named `name`.
- Produces: nothing other tasks use.

- [ ] **Step 1: Write the failing test** in `customer-account-page.spec.ts`, beside "puts each row's actions in a wrapper inside a real table cell…". Give the returns fixture a row, as the `its sales returns` describe does, so that «مرجوعی‌ها» renders its table. If that fixture lives only inside the describe, put this test there and keep the receipts assertion in it.

```ts
it('keeps every receipt’s and return’s actions in view when the table is wider than its sheet', async () => {
  // set up and answer with at least one receipt and one return, as the neighbouring tests do
  for (const name of ['دریافت‌ها', 'مرجوعی‌ها']) {
    const cells = [...(table(name).element?.querySelectorAll('.mat-column-actions') ?? [])];
    expect(cells.length).toBeGreaterThan(0);
    // Pinned to the table's inline-end edge, so a sideways-scrolled sheet never hides it.
    expect(cells.every((cell) => cell.classList.contains('mat-mdc-table-sticky'))).toBe(true);
  }
});
```

- [ ] **Step 2: Run it and see it fail**

Run: `make frontend/run-unit-tests`
Expected: this test FAILS on «دریافت‌ها» (its action cells lack `mat-mdc-table-sticky`). Every other test passes.

- [ ] **Step 3: Add `stickyEnd`** to `<ng-container matColumnDef="actions">` of the «دریافت‌ها» table, so that it reads `<ng-container matColumnDef="actions" stickyEnd>`, the same as the «مرجوعی‌ها» table's. Touch nothing else in the template, and add no SCSS.

- [ ] **Step 4: Record it in the class comment.** Add to the markup contract paragraph of `CustomerAccountPage`'s comment one sentence: the «دریافت‌ها» and «مرجوعی‌ها» tables pin their actions column with `stickyEnd`, since both are wider than their sheet on a computer.

- [ ] **Step 5: Run the tests and see them pass**

Run: `make frontend/run-unit-tests`
Expected: all PASS.

- [ ] **Step 6: Look at it in a browser** (`frontend/CLAUDE.md`: templates can't be judged by reading them). Use the dev stack with finance on and an account with receipts (a stubbed account from `a11y/accessibility.spec.ts` works too).
  - At a desktop width where the receipts table overflows: without scrolling, the actions column shows at the table's left edge. Scrolling sideways, the other columns pass under it, and its cells have an opaque background, including the empty cell of a receipt with no action. The row lines run unbroken. A set-aside row stays muted. «مرجوعی‌ها» behaves the same way.
  - At 375px: the receipts are cards that look as they did before the change, with their buttons at the card's foot.
  - If the pinned column is hard to read as pinned, see the spec's "What's left to the builder". Any edge goes on both tables alike, with tokens and logical properties, and the report says so.

- [ ] **Step 7: Run the frontend's light checks**

Run: `make frontend/lint`, `make frontend/lint-styles`, `make frontend/format`
Expected: all clean.

- [ ] **Step 8: Check the `CLAUDE.md` files.** `frontend/CLAUDE.md` already states the rule ("A wide table's row actions take `stickyEnd`"), so expect "none needed". Say so in the report.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/app/features/finance/customer-account-page.ts frontend/src/app/features/finance/customer-account-page.spec.ts
git commit -m "fix(finance): pin the receipts table's row actions on a customer account"
```

---

## After the task

The definition of done in the root `CLAUDE.md` applies: whole-branch review, then `make run-guardrails` (or a scoped CI run per its rules; `make acceptance-scope` gives the floor, and finance covers this page), and the run record.
