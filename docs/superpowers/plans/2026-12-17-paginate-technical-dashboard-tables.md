# Paginate the Technical Dashboard's Tables Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/pm-dashboard`, «بیشترین عقب افتادگی» and «برنامه هفت روز آینده» show 10 rows at a time, with a paginator.

**Architecture:** One request already brings every row, so paging happens in the browser. Each table gets its own `PagedRows` over the dashboard's answer and an `app-rows-paginator` in its panel.

**Tech Stack:** Angular 21 (signals, zoneless), Angular Material 21 (`mat-paginator`), Vitest, Playwright.

**Spec:** [design](../specs/2026-12-17-paginate-technical-dashboard-tables-design.md)

## Global Constraints

- The root `CLAUDE.md` assigns `frontend/` to the `frontend-engineer` agent. Read `frontend/CLAUDE.md` and the `cablan-design-system` skill first.
- Both tables start at 10 rows and offer exactly 10, 20 and 50. No paginator for 10 rows or fewer.
- The two tables page independently.
- `PmFollowUpSheet` («فعالیت های نیازمند پیگیری») isn't touched.
- Figures, charts, row order, empty messages, «پیگیری», links, the API and the Gherkin don't change.
- Frontend code and docs never mention the acceptance-tests project.

## Review Focus

Each line is covered by a test in Task 2, the first also in Task 1.

- The dashboard is refreshed while a table is on page 2: it stays there.
- Another equipment is chosen from page 2: both tables start from the first page.
- A refresh brings so few rows that page 2 is gone: the rows left are shown, not an empty table.
- «پیگیری» on a row of page 2: the follow-up table shows that row's equipment, not the one in its place on page 1.
- Paging one table: the other one and the figures don't move.

---

### Task 1: `PagedRows` that starts at 10

**Files:**
- Create, or modify if they exist: `frontend/src/app/ui/paged-rows/paged-rows.ts`, `rows-paginator.ts` and their `.spec.ts` files

**Interfaces:**
- Consumes: `MatPaginator` and `PageEvent` from `@angular/material/paginator`.
- Produces:

```ts
export class PagedRows<T> {
  constructor(rows: Signal<readonly T[]>, restartOn?: Signal<unknown>, initialPageSize?: number); // 20
  readonly pageSizes: readonly number[]; // [10, 20, 50]
  readonly length: Signal<number>;       // every row, not the page's
  readonly pageSize: Signal<number>;
  readonly pageIndex: Signal<number>;    // never past the last page that exists
  readonly pageRows: Signal<readonly T[]>;
  readonly paged: Signal<boolean>;       // length > 10
  onPage(event: PageEvent): void;
}
```

  and `RowsPaginator`, selector `app-rows-paginator`, with the required input `rows: PagedRows<unknown>`.

Other tasks create the same files: "paginate-long-lists" without `initialPageSize`, "tab-equipment-folders" with it. Look first:

| What is there | Do |
| --- | --- |
| both, with `initialPageSize` | skip this task |
| both, without `initialPageSize` | only the last row of the test table, and the parameter |
| nothing | everything below |

- [ ] **Step 1: Write the failing tests**

`go(index, size = 20)` calls `onPage({ pageIndex: index, pageSize: size, length: 0 })`.

| Name | Arrange and act | Assert |
| --- | --- | --- |
| shows the first 20 in the order given | rows 1–45 | `pageRows()` is 1–20, `length()` is 45 |
| shows the rest on the last page | `go(2)` | `pageRows()` is 41–45 |
| changes how many it shows | `go(0, 50)` | `pageRows()` is all 45 |
| needs no paginator for 10 rows, but does for 11 | 10 rows, then 11 | `paged()` is `false`, then `true` |
| returns to the first page, at the same size, when the filter changes | `go(1, 10)`, then set `restartOn` | `pageIndex()` is 0, `pageSize()` is 10 |
| keeps the page when the rows are read again | `go(1)`, then a new array of 45 | `pageIndex()` is 1 |
| falls back to the last page left | 21 rows, `go(1)`, then 20 rows | `pageIndex()` is 0 |
| starts with the size it is given | rows 1–25, `initialPageSize` 10 | `pageRows()` is 1–10 |

`rows-paginator.spec.ts`: no `mat-paginator` for 10 rows; one for 25, whose next button (`button.mat-mdc-paginator-navigation-next`) shows the next page.

- [ ] **Step 2: Run them and see them fail**

From `frontend/`: `make run-unit-tests`
Expected: FAIL, because the modules or the third parameter are missing.

- [ ] **Step 3: Implement**

- `PagedRows`: the requested page is a `linkedSignal` with `restartOn` alone as its source, returning 0. The rows must not be part of the source: that is what keeps the page after a re-read. `pageIndex` limits it to the last existing page.
- `RowsPaginator`: `OnPush`; draws a `mat-paginator` bound to `length`, `pageIndex`, `pageSize`, `pageSizes` and `onPage`, only when `rows().paged()`.

- [ ] **Step 4: Run them and see them pass**

`make run-unit-tests`, then `make lint`. Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/ui/paged-rows
git commit -m "feat(paged-rows): let a list choose its first page size"
```

If you created the files here, use the message `feat(paged-rows): page rows that are already in the browser`.

### Task 2: Page the two tables

**Files:**
- Modify: `frontend/src/app/features/pm-dashboard/pm-dashboard-page.ts`, `.html` and `.spec.ts`
- Modify, only if the spacing needs it: `frontend/src/app/features/pm-dashboard/pm-dashboard-page.scss`
- Modify: `frontend/a11y/accessibility.spec.ts`
- Modify: `frontend/CLAUDE.md`

**Interfaces:**
- Consumes: `PagedRows` and `RowsPaginator` from Task 1.
- Produces: in `PmDashboardPage`, `protected readonly mostOverdue` and `protected readonly upcoming`, both `PagedRows`.

- [ ] **Step 1: Write the failing tests**

In `pm-dashboard-page.spec.ts`, add a fixture `LONG_DASHBOARD`: `DASHBOARD` with 25 `mostOverdueEquipment` («دستگاه 1» to «دستگاه 25», ids `m1` to `m25`) and 25 `upcoming` («فعالیت 1» to «فعالیت 25», unique `planItemId`s). Add one overdue occurrence of `m11` to its `occurrences`. The helper `nextPage(context, title)` clicks `button.mat-mdc-paginator-navigation-next` in `region(root, title)` and awaits `fixture.whenStable()`.

Add a `describe('pages of the two short tables')`. The first two tests run for both regions:

| Name | Act | Assert |
| --- | --- | --- |
| shows 10 at a time, in the API's order | open, then `nextPage` twice | rows 1–10; after the two clicks, rows 21–25 |
| has no paginator for 10 rows, but does for 11 | answer with 10, and in a second test with 11 | no `mat-paginator` in the region; then one |
| pages one table without the other | `nextPage` on «بیشترین عقب افتادگی» | «برنامه هفت روز آینده» still shows rows 1–10; the cards' texts are unchanged |
| keeps the page on a refresh | `nextPage` on both, «به‌روزرسانی», answer with `LONG_DASHBOARD` | both show rows 11–20 |
| shows what is left when its page is gone | `nextPage` on both, «به‌روزرسانی», answer with `DASHBOARD` | both show their one row |
| starts over for another equipment | `nextPage` on both, choose «اکسترودر 2», answer with `LONG_DASHBOARD` | both show rows 1–10 |
| follows up a row of the second page | `nextPage`, «نمایش کارهای عقب افتاده دستگاه 11» | `followUpRowTexts` holds only the occurrence of «دستگاه 11» |

- [ ] **Step 2: Run them and see them fail**

From `frontend/`: `make run-unit-tests`
Expected: FAIL. The tables show 25 rows, and there is no next button in their regions.

- [ ] **Step 3: Implement**

| Field | Rows | `restartOn` | `initialPageSize` |
| --- | --- | --- | --- |
| `mostOverdue` | a `computed` of `this.dashboard()?.mostOverdueEquipment ?? []` | `this.query` | 10 |
| `upcoming` | a `computed` of `this.dashboard()?.upcoming ?? []` | `this.query` | 10 |

- Declare both after `dashboard`. Bind each table's `[dataSource]` to its `pageRows()`.
- Put `<app-rows-paginator [rows]="mostOverdue" />`, and the same for `upcoming`, right after the panel's `.pm-panel__table`, inside its `<section>`. Keep it outside `.pm-panel__table`, which folds the table into cards on a phone.
- The empty messages keep reading the whole lists of `current`.
- Say in the class comment that the two tables page in the browser, 10 rows at first.

- [ ] **Step 4: Run the tests and see them pass**

`make run-unit-tests` and `make lint`. Expected: all pass, the existing tests included.

- [ ] **Step 5: Grade the paginators in the browser**

The stub has one row in each table, so it shows no paginator. In `accessibility.spec.ts`:

- Give `stubPmDashboard` a second parameter, `rows = 1`, that repeats the row of `mostOverdueEquipment` and of `upcoming` that many times, with the number in `equipmentId`, `planItemId` and the names when `rows` is above 1.
- After the `on a phone, portrait` block, add a test for each of `colourSchemes` at 1280×720 and at `phone`, named `/pm-dashboard's paged tables have no violations at …`. It calls `seedAuthenticatedPage`, then `stubPmDashboard(page, 25)`, and runs `auditRoute`. Its `reachState` clicks «صفحه بعد» in the regions «بیشترین عقب افتادگی» and «برنامه هفت روز آینده», and waits until each shows its 11th row. Then it runs `expectNoSidewaysScroll`.

From `frontend/`:

```bash
docker compose up --build -d --wait app
docker compose run --rm --build a11y npm run lint:accessibility -- -g "pm-dashboard"
```

Expected: all pass, with four new tests. If `CABLAN_HEAVY_CHECKS_IN_CI` is set, push to your `wip/*` branch and run `gh workflow run ci.yml --ref wip/<slug>` instead.

- [ ] **Step 6: Look at it**

Use the `run` skill. Open the dashboard at 1280px and 375px with more than 10 rows in a table. The paginator sits inside its panel, and the follow-up table looks as before.

- [ ] **Step 7: Check the bundle budget**

From `frontend/`: `docker compose run --rm --no-deps app npx ng build`, then delete `dist/`.
Expected: no error about the initial bundle's budget. Never raise the budget; find the eager import instead.

- [ ] **Step 8: Update `frontend/CLAUDE.md`**

In the `/pm-dashboard` entry, say that the two tables show 10 rows at first through `PagedRows`, that a new period or equipment starts them over, and that a re-read keeps the page. If the list of `ui/` components doesn't describe `ui/paged-rows/` yet, add it: it pages a list that was read whole; give it the filtered rows and the signal of what they were filtered by; it starts at 20 unless told otherwise.

- [ ] **Step 9: Run the checks**

From the repository root:

```bash
make fix-violations
make run-guardrails
```

Expected: every check passes, `technical-management-dashboard.feature` included. The root `CLAUDE.md` ("Definition of done") says when a scoped acceptance run is enough; `make acceptance-scope` prints the areas. With `CABLAN_HEAVY_CHECKS_IN_CI` set, run the light checks locally and take the rest from CI.

- [ ] **Step 10: Commit**

```bash
git add frontend/src/app/features/pm-dashboard frontend/a11y/accessibility.spec.ts frontend/CLAUDE.md
git commit -m "feat(pm-dashboard): show the two short tables in pages"
```
