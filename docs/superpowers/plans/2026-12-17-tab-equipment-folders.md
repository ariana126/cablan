# Tabs in the Equipment Folders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An equipment's technical and QC folders show one section per tab, open on the history, and show the history in pages.

**Architecture:** Both folder pages put their existing section components in a `mat-tab-group` with ordinary content, so the sections stay alive while another tab is open. The two history components page their rows in the browser through `PagedRows` and `app-rows-paginator`. The acceptance suite opens the tab it needs.

**Tech Stack:** Angular 21 (signals, zoneless), Angular Material 21 (`mat-tab-group`, `mat-paginator`), Vitest, Playwright, Cucumber with Serenity/JS.

**Spec:** [design](../specs/2026-12-17-tab-equipment-folders-design.md)

## Global Constraints

- The root `CLAUDE.md` assigns `frontend/` to the `frontend-engineer` agent and `acceptance-tests/` to `qa-engineer`. Read the project's own `CLAUDE.md` first, and for the frontend also the `cablan-design-system` skill.
- Technical tabs, in order: «سابقه PM», «برنامه PM», «فعالیت‌های غیرفعال». QC tabs: «سوابق انجام فعالیت‌ها», «فعالیت‌های QC تجهیز». Labels equal the section headings, ZWNJ included, with no counts.
- Histories show 10 rows at first and offer 10, 20 and 50. No paginator for 10 rows or fewer, counted after filtering.
- No `matTabContent`: it destroys a closed section, and its filters with it.
- Section headings, columns, row order, permissions, counts and messages don't change. Nor do the API, the routes and `TableView`.
- Frontend code and docs never mention the acceptance-tests project.

## Review Focus

Each line is covered by a test below.

- Filtering the history, opening another tab and coming back: filter and result are still there (Tasks 2 and 3).
- Changing the plan: its tab stays open while the equipment is read again (Task 2).
- Moving from one equipment's folder to another: it opens on the history, whatever tab was open (Tasks 2 and 3).
- A failed read after a long history was shown: the error stands alone, with no paginator under it (Task 1).
- Deleting executions from the plan while the history's tab is closed: the history is read again (Task 2).

---

### Task 1: Page both histories

**Files:**
- Create, or modify if they exist: `frontend/src/app/ui/paged-rows/paged-rows.ts`, `rows-paginator.ts` and their `.spec.ts` files
- Modify: `frontend/src/app/features/pm-plans/pm-history-section.ts` and its spec
- Modify: `frontend/src/app/features/qc-executions/qc-execution-history.ts` and its spec
- Modify: `frontend/CLAUDE.md`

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

The task "paginate-long-lists" creates the same two files without `initialPageSize`. If they exist, add only that parameter and the last row of the table below. Otherwise create everything here.

- [ ] **Step 1: Write the failing tests for the shared piece**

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

- [ ] **Step 2: Write the failing tests for the histories**

Add a `describe('pages')` to both specs. Each answers the read with 25 records, unique by name or time.

| Spec | Name | Assert |
| --- | --- | --- |
| both | shows 10 at a time | first 10 records; after two clicks on next, the last 5 |
| both | counts every record | `.data-sheet__count` reads «۲۵ نتیجه» |
| both | has no paginator for 10 records | no `mat-paginator` |
| both | shows only the error when a later read fails | `reload()`, answer 500: the error banner, no `mat-paginator` |
| PM | searches every page | from page 2, search the first record's name: only that row |
| PM | keeps the page after a deletion | from page 2, delete with the dialog stubbed to `true`, answer with 24: records 11–20 of the answer |
| QC | starts from the first page for a new filter | from page 2, choose an activity, answer with 25: the first 10 |
| QC | leaves the counts whole | 25 records and 12 counted activities: 12 count rows, 10 record rows |

- [ ] **Step 3: Run them and see them fail**

From `frontend/`: `make run-unit-tests`
Expected: FAIL. The shared modules or the third parameter are missing, and 25 rows are drawn. The count test and the one for 10 records may already pass.

- [ ] **Step 4: Implement**

- `PagedRows`: the requested page is a `linkedSignal` with `restartOn` alone as its source, returning 0. The rows must not be part of the source: that is what keeps the page after a deletion. `pageIndex` limits it to the last existing page.
- `RowsPaginator`: `OnPush`; draws `mat-paginator` only when `rows().paged()`.
- Both histories: a `protected readonly paged`, with size 10, and the table's `[dataSource]` bound to `paged.pageRows()`:

| Component | Rows | `restartOn` |
| --- | --- | --- |
| `PmHistorySection` | `this.rows` | a `computed` of `{ query, specialty, range }` |
| `QcExecutionHistory` | `this.executions` | `this.filters` |

- In both, as the last child of `app-data-sheet`:

```html
<!-- The last rows are kept through a failed read, so the paginator has to leave by itself. -->
@if (!historyResource.error()) {
  <app-rows-paginator sheetFooter [rows]="paged" />
}
```

- `[count]`, the counts table and the empty states stay on the whole list.

- [ ] **Step 5: Run the tests and see them pass**

`make run-unit-tests` and `make lint`. Expected: all pass, the existing tests included.

- [ ] **Step 6: Document it in `frontend/CLAUDE.md`**

In the list of `ui/` components, describe `ui/paged-rows/` if it isn't there yet: it pages a list that was read whole; give it the filtered rows and the signal of what they were filtered by; a new filter starts from the first page, rows read again keep the page; it starts at 20 unless told otherwise. Say in the paragraphs on `PmHistorySection` and `QcExecutionHistory` that they show 10 rows at a time.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/app/ui/paged-rows frontend/src/app/features/pm-plans frontend/src/app/features/qc-executions frontend/CLAUDE.md
git commit -m "feat(equipment-folders): show the PM and QC histories in pages"
```

### Task 2: Tabs in the technical folder

**Files:**
- Modify: `frontend/src/app/features/pm-plans/equipment-folder-page.ts`, `.scss` and `.spec.ts`
- Modify: `frontend/src/app/features/pm-plans/pm-inactive-items-section.ts`, `.scss` (comments only) and `.spec.ts`
- Modify: `frontend/src/app/features/pm-plans/testing/pm-plans-queries.ts`
- Modify: `frontend/a11y/accessibility.spec.ts`
- Modify: `frontend/CLAUDE.md`

**Interfaces:**
- Consumes: the sections as they are.
- Produces: in `pm-plans-queries.ts`, `tabNamed(root: Element, name: string): HTMLElement | undefined`, which finds a `[role="tab"]` by its exact squeezed text; in `accessibility.spec.ts`, `openFolderTab(page: Page, name: string): Promise<void>`.

- [ ] **Step 1: Write the failing tests**

In `equipment-folder-page.spec.ts`, add `openTab(name)`, which clicks `tabNamed(root, name)` and awaits `fixture.whenStable()`. Replace the test on stacked sections with the first row, and add the others:

| Name | Act | Assert |
| --- | --- | --- |
| has the three sections in tabs, the history first | open | tabs are the three labels in order; the first has `aria-selected="true"`; the only `section h2` is «سابقه PM» |
| keeps the identity and the summary above every tab | open the plan's tab | `h1`, the status and «خلاصه پرونده» are still there |
| keeps the history's filter while another tab is open | search, open the plan, come back | the search box holds the text, the rows are still narrowed |
| stays on the plan after it changed | «افزودن فعالیت» with the dialog stubbed to `true`, answer the re-read | «برنامه PM» is selected |
| re-reads the history after the plan's executions were deleted | as System Admin, «حذف همه سوابق» from the row menu, stubbed to `true` | both the equipment and the history are requested |
| opens another folder on the history | open the plan's tab, set `equipmentId` to `e2`, answer its reads | «سابقه PM» is selected |

Existing tests that look into «برنامه PM» or «فعالیت‌های غیرفعال» call `openTab` first. Remove `showInactive`.

In `pm-inactive-items-section.spec.ts`, replace the `collapsed as it opens` block with one test, `shows its rows at once, with no toggle`: two rows and no `button[aria-expanded]`. Drop the `expanded` parameter and `toggle()` from the helpers.

- [ ] **Step 2: Run them and see them fail**

`make run-unit-tests`. Expected: FAIL, because there are no tabs and the inactive rows are behind a toggle.

- [ ] **Step 3: Implement**

- Replace the three stacked sections with the tab group, below the summary. Keep every input and output binding. Follow `product-profile-page.ts` and its `.scss`:

```html
<mat-tab-group
  class="tabs"
  mat-stretch-tabs="false"
  animationDuration="0ms"
  [selectedIndex]="tab()"
  (selectedIndexChange)="tab.set($event)"
>
```

- `protected readonly tab = linkedSignal({ source: this.equipmentId, computation: () => 0 });`
- In `PmInactiveItemsSection`, remove `expanded`, `contentId`, the toggle button and what only they used. With rows, draw the groups; without, the empty message.
- Update the class comments of both components and the comment about stacked sections in the `.scss` files.

- [ ] **Step 4: Run the tests and see them pass**

`make run-unit-tests` and `make lint`. Expected: all pass.

- [ ] **Step 5: Keep the accessibility gate looking at every section**

In `accessibility.spec.ts`:

- `openFolderTab` clicks `getByRole('tab', { name, exact: true })` and waits for the region of the same name to be visible.
- `waitForPmPlanSection` calls `openFolderTab(page, 'برنامه PM')` first, which covers its three callers.
- Replace the test `/pm-plans/e1 with its deactivated rows shown` with a loop over the states below, in each of `colourSchemes`, at 1280×720 and at `phone`. Each runs `auditRoute` with `openFolderTab`, then `expectNoSidewaysScroll`. Put it after `phone` is declared.

```ts
const folderTabs = [
  ['/pm-plans/e1', 'برنامه PM'],
  ['/pm-plans/e2', 'برنامه PM'], // retired: read-only, with its note
  ['/pm-plans/e3', 'برنامه PM'], // empty
  ['/pm-plans/e1', 'فعالیت‌های غیرفعال'],
  ['/pm-plans/e3', 'فعالیت‌های غیرفعال'], // empty
] as const;
```

- Add a test of `/pm-plans/e1` with a 25-record history, stubbed after `seedAuthenticatedPage`, in the same schemes and sizes: click «صفحه بعد», then audit and check for sideways scroll.
- Correct the comment in `stubMaintenance` that says the inactive section is collapsed.

From `frontend/`:

```bash
docker compose up --build -d --wait app
docker compose run --rm --build a11y npm run lint:accessibility -- -g "pm-plans"
```

Expected: all pass. If `CABLAN_HEAVY_CHECKS_IN_CI` is set, push to your `wip/*` branch and run `gh workflow run ci.yml --ref wip/<slug>` instead.

- [ ] **Step 6: Update `frontend/CLAUDE.md`**

In the entry on `/pm-plans/:equipmentId`: the sections are tabs, the history first; a future section is one more tab; the content is never `matTabContent`, and why; the inactive section no longer collapses. Update the line on the folder's specialty groups only if it became wrong.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/app/features/pm-plans frontend/a11y/accessibility.spec.ts frontend/CLAUDE.md
git commit -m "feat(pm-plans): put the technical folder's sections in tabs"
```

### Task 3: Tabs in the QC folder

**Files:**
- Modify: `frontend/src/app/features/qc-equipment/qc-equipment-folder-page.ts`, `.scss` and `.spec.ts`
- Modify: `frontend/a11y/accessibility.spec.ts`
- Modify: `frontend/CLAUDE.md`

**Interfaces:**
- Consumes: `openFolderTab` and `folderTabs` from Task 2.
- Produces: nothing for later tasks.

- [ ] **Step 1: Write the failing tests**

| Name | Act | Assert |
| --- | --- | --- |
| has the two sections in tabs, the records first (replaces `holds two sections`) | open | tabs «سوابق انجام فعالیت‌ها», «فعالیت‌های QC تجهیز»; the first is selected; the only `section h2` is the records' |
| keeps the records' filter while another tab is open | type in «شماره ردیابی», answer the read, open the other tab, come back | the field still holds the text, and no new request was made |
| opens another folder on the records | open the second tab, set `equipmentId` to `e2`, answer its reads | the first tab is selected |

In `keeps the folder, and the records' filters, when a re-read fails`, expect the records' heading alone, and the second tab's section after opening it.

- [ ] **Step 2: Run them and see them fail**

`make run-unit-tests`. Expected: FAIL, because there are no tabs.

- [ ] **Step 3: Implement**

The same tab group and `tab` signal as in Task 2, inside `@if (shownEquipment(); as current)`, so the error banner of a failed re-read stays above the tabs. Keep every binding. Update the class comment and the `.scss` comment.

- [ ] **Step 4: Run the tests and see them pass**

`make run-unit-tests` and `make lint`. Expected: all pass.

- [ ] **Step 5: Extend the accessibility loop**

Add `/qc-equipment/e1` and `/qc-equipment/e2` (retired) with `'فعالیت‌های QC تجهیز'` to `folderTabs`. Run the command from Task 2 with `-g "qc-equipment"`. Expected: all pass, the record details test included.

- [ ] **Step 6: Look at it**

Use the `run` skill. Open both folders of an equipment at 1280px and 375px. Check that the history comes first, that one click opens each other tab, that the tab bar is usable on the phone, and that focus lands on «افزودن فعالیت» after a deactivation. Look at the records on `/qc-executions` too.

- [ ] **Step 7: Check the bundle budget**

From `frontend/`: `docker compose run --rm --no-deps app npx ng build`, then delete `dist/`.
Expected: no error about the initial bundle's budget. Never raise the budget; find the eager import instead.

- [ ] **Step 8: Update `frontend/CLAUDE.md` and commit**

The entry on `/qc-equipment/:id` says two tabs, the records first.

```bash
git add frontend/src/app/features/qc-equipment frontend/a11y/accessibility.spec.ts frontend/CLAUDE.md
git commit -m "feat(qc-equipment): put the QC folder's sections in tabs"
```

### Task 4: The acceptance suite

**Files:**
- Modify: `acceptance-tests/screenplay/ui/pm-plans-page.ts`
- Create: `acceptance-tests/screenplay/ui/qc-equipment-folder-page.ts`
- Modify: `acceptance-tests/screenplay/maintenance-management/pm-plan.ts`, `pm-execution-deletion.ts`, `equipment-lifecycle.ts`
- Modify: `acceptance-tests/screenplay/common/pm-plan-folder-context.ts` (comments)
- Modify: `acceptance-tests/screenplay/quality-control/qc-pages.ts`
- Modify: `acceptance-tests/step-definitions/maintenance-management/planning-preventive-maintenance.steps.ts`
- Modify: `acceptance-tests/step-definitions/quality-control/qc-execution-history.steps.ts`
- Delete: `acceptance-tests/step-definitions/maintenance-management/tab-equipment-folders.planned.steps.ts`
- Modify: `acceptance-tests/specs/maintenance-management/planning-preventive-maintenance.feature`
- Modify: `acceptance-tests/specs/quality-control/qc-execution-history.feature`
- Modify: `acceptance-tests/CLAUDE.md`

**Interfaces:**
- Consumes: the tab labels from Tasks 2 and 3.
- Produces:
  - `PmPlansPage.folderTab(name)` and `openTabPanel()`, and the same two on `QcEquipmentFolderPage`, which also has `heading(equipmentName)`. Only the open tab's panel is exposed to role locators, so `openTabPanel` is the `tabpanel` role without a name; confirm this on the first run.
  - in `pm-plan.ts`: `LocateTheFolderOf(equipmentName): Task`, ready when the folder's heading and its tabs are visible, and `OpenTheFolderTab(name): Task`, modelled on `OpenTheTab` in `bom-registration/product-profile.ts`.
  - in `qc-pages.ts`: `LocateTheQcFolderOf(equipmentName): Task`, using `LocatePage` with `/qc-equipment/<id>` and the id from `theEquipmentNamed`.

- [ ] **Step 1: Turn the planned scenarios on**

- In both feature files, remove the `@planned @task-tab-equipment-folders` line above the new rule. Change nothing else: the spec's "Scenarios" table replaces and removes nothing.
- Delete `tab-equipment-folders.planned.steps.ts`.

Run `make acceptance-tests/check-steps`. Expected: FAIL, with the new steps undefined.

- [ ] **Step 2: Define the steps**

| Step | File | Does |
| --- | --- | --- |
| `{actor} پرونده فنی تجهیز {string} را باز می کند` | planning-preventive-maintenance | `LocateTheFolderOf` |
| `زبانه {string} در پرونده فنی باز باشد` | planning-preventive-maintenance | waits until that tab's `aria-selected` is `true`; clicks nothing |
| `{actor} زبانه {string} را در پرونده فنی باز می کند` | planning-preventive-maintenance | `OpenTheFolderTab` |
| `فعالیت {string} در زبانه باز پرونده فنی دیده شود` | planning-preventive-maintenance | waits for a visible cell with that exact name in `openTabPanel()` |
| the same four with `پرونده QC`, the last one `فعالیت QC {string} در زبانه باز پرونده QC دیده شود` | qc-execution-history | the same on the QC folder |

The Gherkin writes «سوابق انجام فعالیت ها» and «فعالیت های QC تجهیز» with spaces, the page with ZWNJ. Map the Gherkin's names to the page's labels in the page objects, and throw on an unknown name.

- [ ] **Step 3: Open the right tab in the existing tasks**

- `LocateThePlanOf`: `LocateTheFolderOf`, then the tab «برنامه PM», then the wait for `addItemButton`.
- `DeleteMaintenanceExecution.using`: `LocateTheFolderOf` instead of `LocateThePlanOf`. The folder opens on the history.
- `ShowTheInactivePlanItems`: opens the tab «فعالیت‌های غیرفعال». Remove `showInactiveItemsButton` and `hideInactiveItemsButton`.
- `EnsureInactivePlanItemsAre.onThePage`, `EnsureActivityIsAmongInactivePlanItems.onThePage` and `DeletePlanItem.using` (`equipment-lifecycle.ts`) wait for `inactiveItemsSheet` before showing it. Swap the two: the sheet isn't in the page until its tab is open.
- Correct the comments that describe stacked sheets or a collapsed section, also in `pm-plan-folder-context.ts` and in `acceptance-tests/CLAUDE.md`.

- [ ] **Step 4: Run the checks**

From the repository root:

```bash
make acceptance-tests/check-steps
make acceptance-tests/typecheck
make fix-violations
make run-guardrails
```

Expected: every check passes, and both new scenarios are reported as passing, not pending. The root `CLAUDE.md` ("Definition of done") says when a scoped acceptance run is enough; `make acceptance-scope` prints the areas. With `CABLAN_HEAVY_CHECKS_IN_CI` set, run the light checks locally and take the rest from CI.

- [ ] **Step 5: Commit**

```bash
git add -A acceptance-tests
git commit -m "test(equipment-folders): open the folders' tabs, and automate their scenarios"
```
