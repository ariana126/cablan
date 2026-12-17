# Paginate Long Lists Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nine list pages show 20 rows at a time, with a paginator, while their search still covers every row.

**Architecture:** The lists are already read whole and filtered in the browser, so paging happens there too. A small signal class, `PagedRows`, holds the page, and a small component, `app-rows-paginator`, draws Material's paginator for it. Each page puts the two between its filtered rows and its table.

**Tech Stack:** Angular 21 (signals, zoneless), Angular Material 21 (`mat-paginator`), Vitest, Playwright.

**Spec:** [design](../specs/2026-12-17-paginate-long-lists-design.md)

## Global Constraints

- The root `CLAUDE.md` assigns work under `frontend/` to the `frontend-engineer` agent. Read `frontend/CLAUDE.md` and the `cablan-design-system` skill first.
- Page sizes are exactly 10, 20 and 50, starting at 20.
- No paginator for 10 rows or fewer, counted after search and filters.
- Search and filters cover every row, and changing one returns to the first page.
- Row order, permissions, the «N نتیجه» count, empty states and error messages don't change.
- `TableView` and the QC dashboard are not touched. No API, Gherkin or dependency changes.

## Review Focus

Each line is covered by a test below.

- Editing a row on page 2, after which the list is read again: the visitor stays on page 2 (Tasks 1 and 2).
- Deleting the only row of the last page: the page before it is shown, not an empty table (Task 1).
- Searching from page 2 for something on page 1: it is found and shown (Tasks 1 and 2).
- Filtering the PM activities by «تخصص» from page 2: the result starts from the first page (Task 2).
- A read that fails after the list was shown: only the error is left, with no paginator (Task 2).

---

### Task 1: `PagedRows` and its paginator

**Files:**
- Create: `frontend/src/app/ui/paged-rows/paged-rows.ts`
- Create: `frontend/src/app/ui/paged-rows/rows-paginator.ts`
- Test: `frontend/src/app/ui/paged-rows/paged-rows.spec.ts`
- Test: `frontend/src/app/ui/paged-rows/rows-paginator.spec.ts`

**Interfaces:**
- Consumes: `MatPaginator` and `PageEvent` from `@angular/material/paginator`.
- Produces:

```ts
export class PagedRows<T> {
  constructor(rows: Signal<readonly T[]>, restartOn?: Signal<unknown>);
  readonly pageSizes: readonly number[]; // [10, 20, 50]
  readonly length: Signal<number>;       // every row, not the page's
  readonly pageSize: Signal<number>;     // starts at 20
  readonly pageIndex: Signal<number>;    // never past the last page that exists
  readonly pageRows: Signal<readonly T[]>;
  readonly paged: Signal<boolean>;       // length > 10
  onPage(event: PageEvent): void;
}
```

  and `RowsPaginator`, selector `app-rows-paginator`, with the required input `rows: PagedRows<unknown>`.

- [ ] **Step 1: Write the failing tests**

`paged-rows.spec.ts` uses `signal`s of numbers for the rows and a `signal('')` for `restartOn`. `go(index, size = 20)` calls `onPage({ pageIndex: index, pageSize: size, length: 0 })`.

| Name | Arrange and act | Assert |
| --- | --- | --- |
| shows the first 20 in the order given | rows 1–45 | `pageRows()` is 1–20, `length()` is 45 |
| shows the rest on the last page | `go(2)` | `pageRows()` is 41–45 |
| changes how many it shows | `go(0, 50)` | `pageRows()` is all 45 |
| needs no paginator for 10 rows, but does for 11 | 10 rows, then 11 | `paged()` is `false`, then `true` |
| returns to the first page when the search changes | `go(1)`, then set `restartOn` | `pageIndex()` is 0 |
| keeps the page size when the search changes | `go(1, 10)`, then set `restartOn` | `pageSize()` is 10 |
| keeps the page when the rows are read again | `go(1)`, then set the rows to a new array of 45 | `pageIndex()` is 1 |
| falls back to the last page left | 21 rows, `go(1)`, then 20 rows | `pageIndex()` is 0, `pageRows()` has 20 |
| has one empty page for no rows | no rows | `pageIndex()` is 0, `pageRows()` is empty |

`rows-paginator.spec.ts`: with 10 rows there is no `mat-paginator`; with 25 there is one; clicking its next button (`button.mat-mdc-paginator-navigation-next`) makes `pageRows()` rows 21–25.

- [ ] **Step 2: Run them and see them fail**

From `frontend/`: `make run-unit-tests`
Expected: FAIL, because the two modules can't be resolved.

- [ ] **Step 3: Implement both**

- `PagedRows`: the requested page is a `linkedSignal` whose source is `restartOn` alone and whose computation returns 0. The rows must not be part of the source: that is what keeps the page after an edit. `pageIndex` limits it to the last page that exists. Say in the class comment how this differs from `TableView`, which starts over on new rows.
- `RowsPaginator`: `OnPush`; when `rows().paged()`, a `mat-paginator` bound to `length`, `pageIndex`, `pageSize`, `pageSizes` and `onPage`. The condition is inside the component, so a page can place it in the sheet's footer unconditionally.

- [ ] **Step 4: Run them and see them pass**

`make run-unit-tests`, then `make lint`. Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/ui/paged-rows
git commit -m "feat(paged-rows): page rows that are already in the browser"
```

### Task 2: Page the nine lists

**Files:**
- Modify, each with its `.spec.ts` beside it, under `frontend/src/app/features/`:
  - `materials/materials-page.ts`
  - `components/components-page.ts`
  - `manufacturing-instructions/manufacturing-instructions-page.ts`
  - `equipment/equipment-page.ts`
  - `maintenance-activities/maintenance-activities-page.ts`
  - `qc-activities/qc-activities-page.ts`
  - `users/users-page.ts`
  - `orders/orders-page.ts`
  - `finance/proformas-page.ts`
- Modify: `frontend/a11y/accessibility.spec.ts`
- Modify: `frontend/CLAUDE.md`

**Interfaces:**
- Consumes: `PagedRows` and `RowsPaginator` from Task 1.
- Produces: in each page, `protected readonly paged`, a `PagedRows` of that page's rows:

| Page | Rows | `restartOn` |
| --- | --- | --- |
| materials, components, manufacturing instructions, equipment, QC activities, users | `this.rows` | `this.query` |
| maintenance activities | `this.rows` | a `computed` of `{ query, specialty }` |
| orders | `this.visible` | `this.query` |
| pro-formas | `this.rows` | none |

- [ ] **Step 1: Write the failing tests**

In **each** of the nine specs, add a `describe('pages')` that answers the list request with 25 records, named so that each is unique, and asserts:

1. `shows the first 20 in the API's order, and the rest on the next page`: 20 `tr.mat-mdc-row` with the first 20 records; after the next button, the other 5.
2. `counts every result`: `.data-sheet__count` reads «۲۵ نتیجه».
3. `has no paginator for 10 records`: no `mat-paginator`.

In the eight with a search, add:

4. `searches every page and shows the result from the first`: go to page 2, search for the first record's unique name (the order number on `/orders`), and only that record's row is shown.

In `materials-page.spec.ts`, add:

5. `stays on the page after an edit`: go to page 2, edit a row with the dialog stubbed to close with `true` as the existing tests do, answer the second request with the 25 records, and the same 5 rows are shown.
6. `leaves only the error when a later read fails`: as above, but answer with a 500; the error banner is shown and there is no `mat-paginator`.

In `maintenance-activities-page.spec.ts`, add:

7. `starts from the first page when the specialty changes`: 25 activities of «برق», go to page 2, choose «برق» in the specialty filter as the existing tests do, and the first 20 are shown.

- [ ] **Step 2: Run them and see them fail**

`make run-unit-tests`
Expected: FAIL. The tables show 25 rows and there is no next button. The tests for 10 records and for the count already pass: they guard behaviour that must stay.

- [ ] **Step 3: Page each list**

In each page:

- add `paged` from the table above, declared after the signals it uses;
- bind the table's `[dataSource]` to `paged.pageRows()`;
- add `<app-rows-paginator sheetFooter [rows]="paged" />` as the last child of `app-data-sheet`, outside the `@if` chain;
- leave `[count]`, the empty states and everything else on the whole list. On `/orders`, the details dialog keeps reading `orders()`.

- [ ] **Step 4: Run the tests and see them pass**

`make run-unit-tests` and `make lint`. Expected: all pass, the existing tests included.

- [ ] **Step 5: Grade the paginator in the browser**

No stubbed list is long enough to show one. In `accessibility.spec.ts`, after the `on a phone, portrait` block, add a test for each of `colourSchemes` at 1280×720 and at `phone`:

```ts
/** The nine lists paged in the browser share one paginator, so one of them stands for all. */
async function stubManyMaterials(page: Page): Promise<void> {
  await page.route('**/api/materials', (route) =>
    route.fulfill({
      json: Array.from({ length: 25 }, (_, index) => ({
        id: String(index + 1),
        name: `مادهٔ شمارهٔ ${index + 1}`,
        code: `RM-${index + 1}`,
      })),
    }),
  );
}

for (const viewport of [{ width: 1280, height: 720 }, phone]) {
  for (const colourScheme of colourSchemes) {
    test(`/materials' second page has no violations at ${viewport.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await seedAuthenticatedPage(page);
      await stubManyMaterials(page);
      await auditRoute(page, '/materials', colourScheme, async (opened) => {
        await opened.getByRole('button', { name: 'صفحه بعد' }).click();
        await expect(opened.getByText('RM-25', { exact: true })).toBeVisible();
      });
      await expectNoSidewaysScroll(page);
    });
  }
}
```

From `frontend/`:

```bash
docker compose up --build -d --wait app
docker compose run --rm --build a11y npm run lint:accessibility -- -g "second page"
```

Expected: 4 passed. If `CABLAN_HEAVY_CHECKS_IN_CI` is set, push to your `wip/*` branch and run `gh workflow run ci.yml --ref wip/<slug>` instead.

- [ ] **Step 6: Look at it**

Use the `run` skill. On «مواد اولیه» with more than 20 records, at 1280px and 375px: 20 rows, the paginator inside the sheet's frame, and a search that finds a record from the second page. Open the other eight lists once each.

- [ ] **Step 7: Check the bundle budget**

From `frontend/`: `docker compose run --rm --no-deps app npx ng build`, then delete `dist/`.
Expected: no error about the initial bundle's 1 MB budget. If there is one, find which eagerly loaded file imports the paginator; never raise the budget.

- [ ] **Step 8: Document it in `frontend/CLAUDE.md`**

In the list of `ui/` components, add:

```markdown
**A list read whole is paged in the browser** with `PagedRows` and `app-rows-paginator`
(`ui/paged-rows/`): 20 rows at first, 10/20/50 offered, no paginator for 10 rows or fewer. Give it the
*filtered* rows and the signal of what they were filtered by: a new search starts from the first page,
while rows read again after an edit keep the page. Counts and empty states stay on the whole list.
`/orders`, `/materials`, `/components`, `/manufacturing-instructions`, `/equipment`,
`/maintenance-activities`, `/qc-activities`, `/users` and `/finance/proformas` use it.
```

- [ ] **Step 9: Run the checks**

From the repository root:

```bash
make fix-violations
make run-guardrails
```

Expected: every check passes. The root `CLAUDE.md` ("Definition of done") says when a scoped acceptance run is enough; `make acceptance-scope` prints the areas. If a scenario can't find a row because it is on the second page, its step has to search for it; don't change the page size for it. With `CABLAN_HEAVY_CHECKS_IN_CI` set, run the light checks locally and take the rest from CI.

- [ ] **Step 10: Commit**

```bash
git add frontend/src/app/features frontend/a11y/accessibility.spec.ts frontend/CLAUDE.md
git commit -m "feat(lists): show the nine long lists in pages"
```
