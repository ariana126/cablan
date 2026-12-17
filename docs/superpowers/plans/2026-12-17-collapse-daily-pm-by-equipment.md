# The Daily PM List, Equipment First Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/pm-schedule/daily` opens as a closed list of equipment with its numbers of activities, overdue equipment first, and shows an equipment's activities on a click.

**Architecture:** The page keeps its grouping by equipment and draws each equipment as a panel of a `mat-accordion multi`. The ids of the open equipment live in a signal of the page, so they survive a re-read. The acceptance suite opens an equipment before it reads or records its work.

**Tech Stack:** Angular 21 (signals, zoneless), Angular Material 21 (`mat-expansion-panel`), Vitest, Playwright, Cucumber with Serenity/JS.

**Spec:** [design](../specs/2026-12-17-collapse-daily-pm-by-equipment-design.md)

## Global Constraints

- The root `CLAUDE.md` assigns `frontend/` to the `frontend-engineer` agent and `acceptance-tests/` to `qa-engineer`. Read the project's own `CLAUDE.md` first, and for the frontend also the `cablan-design-system` skill.
- Header of an equipment: its name, «N فعالیت برای انجام», «M عقب افتاده», in Persian digits. The overdue number is always written, also «۰».
- Equipment with overdue work comes first. Otherwise the API's order is kept.
- Nothing is open at first, and several can be open at once. What is open isn't remembered after leaving the page.
- The tables, the specialty order, «ثبت انجام», the record dialog, the snackbar, the sheet's title and count, the messages, the API and the permissions don't change.
- Frontend code and docs never mention the acceptance-tests project.

## Review Focus

Each line is covered by a test below.

- Recording one of several activities: the equipment stays open, also when it moves down because nothing on it is overdue any more (Task 1).
- The re-read after a recording fails: after «تلاش دوباره» the same equipment is open (Task 1).
- Recording an equipment's last activity: it leaves the list, and the others stay as they were (Task 1).
- A phone: an open equipment doesn't scroll sideways (Task 1).
- A check that work is absent from the list, made while an equipment is closed: it fails instead of passing unseen (Task 2).

---

### Task 1: Equipment as panels

**Files:**
- Modify: `frontend/src/app/features/pm-schedule/daily-pm-schedule-page.ts` and `.spec.ts`
- Modify: `frontend/src/app/features/pm-schedule/pm-schedule-page.scss`
- Modify: `frontend/src/app/ui/specialty-group/specialty-group.ts` and `.spec.ts`
- Modify: `frontend/a11y/accessibility.spec.ts`
- Modify: `frontend/CLAUDE.md`

**Interfaces:**
- Produces, for Task 2: one `mat-expansion-panel` per equipment inside `app-data-sheet`. Its header has the role `button` and `aria-expanded`, and holds `.equipment-tasks__title`, `.equipment-tasks__count` and `.equipment-tasks__overdue`. The last one is always there, and also has `.equipment-tasks__overdue--any` when the number is above zero.

- [ ] **Step 1: Write the failing tests**

In `daily-pm-schedule-page.spec.ts`, add these helpers:

- `panel(root, equipmentName)`: the `mat-expansion-panel` whose `.equipment-tasks__title` reads that name.
- `toggle(context, equipmentName)`: clicks its `mat-expansion-panel-header` and awaits `fixture.whenStable()`.
- `openNames(root)`: the titles of the panels whose header has `aria-expanded="true"`.

Add a fixture `MIXED`, in this order: e1 «اکسترودر 1» one due; e2 «کشش 2» one overdue and one due; e3 «کشش 3» one due; e4 «کشش 4» one overdue.

| Name | Arrange and act | Assert |
| --- | --- | --- |
| opens as a closed list of equipment | `GROUPED` | titles are «اکسترودر 1», «کشش 2»; `openNames` is empty; no `table` |
| puts equipment with overdue work first, in the API's order otherwise | `MIXED` | titles are «کشش 2», «کشش 4», «اکسترودر 1», «کشش 3» |
| sums up the work in the header | `TASKS` | «۲ فعالیت برای انجام» and «۱ عقب افتاده», with `.equipment-tasks__overdue--any` and a `mat-icon` |
| writes the overdue number when it is zero, unmarked | `GROUPED`, «کشش 2» | «۱ فعالیت برای انجام» and «۰ عقب افتاده», no `--any`, no `mat-icon` |
| shows an equipment's activities on a click, and hides them on another | toggle «اکسترودر 1» twice | `openNames` is that one, then empty |
| keeps several open at once | toggle both of `GROUPED` | both are in `openNames` |
| keeps the equipment open after a recording | `MIXED`, open «کشش 2», record its overdue activity with the dialog stubbed to `true`, answer without it | titles are «کشش 4», «اکسترودر 1», «کشش 2», «کشش 3»; `openNames` is «کشش 2»; one row in it |
| drops equipment with no work left | open «کشش 2» and «کشش 4», record the one activity of «کشش 4», answer without it | «کشش 4» is gone; `openNames` is «کشش 2» |
| keeps it open through a failed re-read | open «کشش 2», record, answer 500, click «تلاش دوباره», answer with rows | `openNames` is «کشش 2» |

Remove `leaves the overdue count out when nothing is overdue`, `collapses nothing…`, `gives each piece of equipment a section…` and `sums up how many tasks are due…`, which these replace. Every other test that reads a table, a row or a «ثبت انجام» opens its equipment first. The specialty headings in them are `h3`, no longer `h4`.

In `specialty-group.spec.ts`, remove the `level` input from the host and the tests of level 4.

- [ ] **Step 2: Run them and see them fail**

From `frontend/`: `make run-unit-tests`
Expected: FAIL, because there is no `mat-expansion-panel`.

- [ ] **Step 3: Implement**

- `byEquipment` ends with a stable partition: equipment with `overdueCount > 0`, then the rest.
- `protected readonly openEquipment = signal<ReadonlySet<string>>(new Set());` and `protected setOpen(equipmentId: string, open: boolean): void`, which sets a new set.
- Replace the `.equipment-boxes` block. Follow `features/products/product-mis.ts`, and keep `&ngsp;` between the spans:

```html
<mat-accordion class="equipment-list" multi>
  @for (equipment of equipmentTasks(); track equipment.equipmentId) {
    <mat-expansion-panel
      [expanded]="openEquipment().has(equipment.equipmentId)"
      (opened)="setOpen(equipment.equipmentId, true)"
      (closed)="setOpen(equipment.equipmentId, false)"
    >
```

- The specialty groups and their tables move, unchanged, into `<ng-template matExpansionPanelContent>`, without `[level]`. No other page uses level 4, so remove the `level` input and its branch from `SpecialtyGroup`, and correct its comment.
- Styles: the header height through `mat.expansion-overrides`, as in `features/products/product-records.scss`. The header wraps on a phone. The red pill's colours move to `.equipment-tasks__overdue--any`; without it the number is plain secondary text. Remove the rules that nothing uses any more.
- Rewrite the class comment and the `.scss` comments that say the boxes never collapse or follow the API's order.

- [ ] **Step 4: Run the tests and see them pass**

`make run-unit-tests` and `make lint`. Expected: all pass.

- [ ] **Step 5: Keep the accessibility gate looking at the tables**

In `accessibility.spec.ts`:

- Add `openDailyEquipment(page: Page, name: string): Promise<void>`: clicks the header of the panel with that title, and waits until its first table is visible.
- Both record dialog tests call it with «اکسترودر نمونه» before they click «ثبت انجام».
- Add a test of `/pm-schedule/daily` with «اکسترودر نمونه» open, in each of `colourSchemes`, at the default size and in the `on a phone, portrait` block. It runs `auditRoute`, then `expectNoSidewaysScroll`.

From `frontend/`:

```bash
docker compose up --build -d --wait app
docker compose run --rm --build a11y npm run lint:accessibility -- -g "pm-schedule/daily"
```

Expected: all pass. If `CABLAN_HEAVY_CHECKS_IN_CI` is set, push to your `wip/*` branch and run `gh workflow run ci.yml --ref wip/<slug>` instead.

- [ ] **Step 6: Look at it**

Use the `run` skill. At 1280px and 375px, in both colour schemes: the closed list reads at a glance, a long equipment name wraps without pushing the numbers out, and an equipment stays open after a recording.

- [ ] **Step 7: Update `frontend/CLAUDE.md`**

Rewrite the `/pm-schedule/daily` entry: closed panels, overdue equipment first, the overdue number always written, groups as `h3`, the open ids kept in the page and why. Remove "Nothing collapses". In the paragraph on empty and not loaded, say that a loaded list shows equipment, and its tables only once opened.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/app/features/pm-schedule frontend/src/app/ui/specialty-group frontend/a11y/accessibility.spec.ts frontend/CLAUDE.md
git commit -m "feat(pm-schedule): list today's equipment first, its activities on a click"
```

### Task 2: The acceptance suite

**Files:**
- Modify: `acceptance-tests/screenplay/ui/daily-pm-schedule-page.ts`
- Modify: `acceptance-tests/screenplay/maintenance-management/maintenance-pages.ts`, `pm-schedule.ts`, `pm-executions.ts`
- Modify: `acceptance-tests/step-definitions/maintenance-management/daily-pm-schedule.steps.ts`
- Delete: `acceptance-tests/step-definitions/maintenance-management/collapse-daily-pm-by-equipment.planned.steps.ts`
- Modify: `acceptance-tests/specs/maintenance-management/daily-pm-schedule.feature`
- Modify: `acceptance-tests/CLAUDE.md`

**Interfaces:**
- Consumes: the markup that Task 1 produces.
- Produces:
  - in the page object: `equipmentSections()` now finds `app-data-sheet mat-expansion-panel`, and `equipmentNameOf(section)` its `.equipment-tasks__title`. New: `equipmentHeaderOf(section)`, `dueCountOf(section)`, `overdueCountOf(section)`, and `recordButtonOf(activityName)`, a button whose name contains «ثبت انجام {activityName}». A role locator doesn't see closed panels.
  - in `pm-schedule.ts`: `OpenDailyTasksOf(equipmentName: string): Task` and `OpenEveryDailyEquipment(): Task`. Both click only a header whose `aria-expanded` isn't `true`, then wait for the panel's first table to be visible.
  - in `pm-executions.ts`: `RecordMaintenanceExecution.onTheOpenPage(activityName: string): Task`.

- [ ] **Step 1: Turn the planned scenarios on**

- In `daily-pm-schedule.feature`, remove both `@planned @task-collapse-daily-pm-by-equipment` lines. Change nothing else: the spec's "Scenarios" table replaces and removes nothing.
- Delete `collapse-daily-pm-by-equipment.planned.steps.ts`.

Run `make acceptance-tests/check-steps`. Expected: FAIL, with the nine steps undefined.

- [ ] **Step 2: Adapt the existing tasks**

- `LocateDailyPmSchedulePage`: loaded means that nothing is loading, and that there is an equipment or the "no work" message. It opens nothing.
- `ViewDailyPmSchedule.using`: then `OpenEveryDailyEquipment`. On an empty day that does nothing.
- `RecordMaintenanceExecution.using`: `OpenDailyTasksOf(equipmentName)` before it waits for the button. Move everything from the click on the button onwards into a helper that `onTheOpenPage` shares, the latter with `recordButtonOf`.
- `TheDailyPmRows` throws when an equipment is closed, naming it. Otherwise «… در برنامه روزانه نباشد» could pass on a list nobody opened.
- If importing `OpenDailyTasksOf` into `pm-executions.ts` makes an import cycle, put both opening tasks in `maintenance-pages.ts`.

- [ ] **Step 3: Define the steps in `daily-pm-schedule.steps.ts`**

| Step | Does |
| --- | --- |
| `{actor} برنامه روزانه را باز می کند` | `LocateDailyPmSchedulePage` |
| `تجهیزات برنامه روزانه به ترتیب زیر باشند` | reads name, due and overdue number of every equipment, in page order, under the table's three headers; digits through `asTheGherkinWritesIt`; equal to the table |
| `فعالیت های هیچ تجهیزی در برنامه روزانه باز نباشد` | at least one equipment is listed, and none has `aria-expanded="true"` |
| `{actor} تجهیز {string} را در برنامه روزانه انتخاب می کند`, and the same with `انتخاب کرده باشد` as a `Given` | `LocateDailyPmSchedulePage`, then `OpenDailyTasksOf` |
| `فقط فعالیت های تجهیز {string} در برنامه روزانه باز باشد` | the names of the open equipment are exactly that one, and its table is visible |
| `{actor} انجام {string} را از برنامه روزانه ثبت می کند` | `RecordMaintenanceExecution.onTheOpenPage`; doesn't open the page again |
| `فعالیت های تجهیز {string} در برنامه روزانه همچنان باز باشد` | waits until nothing is loading, then the equipment is open; clicks nothing |
| `فقط فعالیت {string} برای تجهیز {string} در برنامه روزانه مانده باشد` | with `WaitUntil`, because the list is read again: the activities of that equipment are exactly that one |

- [ ] **Step 4: Correct the descriptions**

The comments in the files above that describe `section.equipment-tasks`, an `h3` per equipment or tables that are always drawn, and the rows of `acceptance-tests/CLAUDE.md` that describe the daily page.

- [ ] **Step 5: Run the checks**

From the repository root:

```bash
make acceptance-tests/check-steps
make acceptance-tests/typecheck
make fix-violations
make run-guardrails
```

Expected: every check passes. The three new scenarios, the older ones of the daily list and those of `recording-maintenance-execution.feature` are reported as passing, none as pending. The root `CLAUDE.md` ("Definition of done") says when a scoped acceptance run is enough; `make acceptance-scope` prints the areas. With `CABLAN_HEAVY_CHECKS_IN_CI` set, run the light checks locally and take the rest from CI.

- [ ] **Step 6: Commit**

```bash
git add -A acceptance-tests
git commit -m "test(pm-schedule): open the daily list's equipment, and automate its scenarios"
```
