# In-production Inspection, Closed Equipment Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/qc-inspection` opens as a closed list of equipment. Each card shows the time since that equipment's last visit, and a click opens its activities, each with the time since its last execution.

**Architecture:** Frontend only. The last visit is the latest `lastPerformedAt` among the equipment's activities, which the page derives from what `GET /qc-inspections` returns today. Two pure formatters in `core/qc/qc-time.ts` turn an instant and "now" into «همین الان» / «N دقیقه پیش» / «N ساعت پیش» / «N روز پیش». The page draws a `mat-accordion multi` like `/pm-schedule/daily`, holds the open equipment in a signal, and holds a `now` signal that ticks every minute. The acceptance suite opens an equipment's panel before it reads its table.

**Tech Stack:** Angular 21 (signals, zoneless), Angular Material 21 (`mat-expansion-panel`), Vitest, Playwright, Cucumber with Serenity/JS.

**Spec:** [design](../specs/2026-12-21-collapse-qc-inspection-by-equipment-design.md)

## Global Constraints

- The root `CLAUDE.md` assigns `frontend/` to the `frontend-engineer` agent and `acceptance-tests/` to `qa-engineer`. Read the project's own `CLAUDE.md` first, and for the frontend also the `cablan-design-system` skill.
- Elapsed time is shown in its largest whole unit only, rounded down, in Persian digits: under 60 s «همین الان»; under 60 min «N دقیقه پیش»; under 24 h «N ساعت پیش»; otherwise «N روز پیش». A day is 24 hours.
- Card with no record on any activity: «بدون بازدید». Activity with no record: «بدون سابقه».
- Card header: one line with the name, a clock icon (`appIcon="clock"`, decorative) and the elapsed text, then Material's arrow. No «از آخرین بازدید» label.
- Nothing is open at first. Several can be open at once. What is open isn't remembered after leaving the page.
- The times refresh every minute while the page is open.
- Don't change: the order of equipment, the sheet's title and count, the loading, empty, error and forbidden states, the pinned «اسکن QR تجهیز», the scan, recording and submission dialogs, the recording dialog's checklist (it keeps `qcLastExecution`), the API and the permissions.
- Frontend code and docs never mention the acceptance-tests project.

## Review Focus

Each line is covered by a test below.

- A record a few seconds in the future of the browser's clock (clock skew): «همین الان», never a negative number (Task 1).
- Exactly 60 s, 60 min and 24 h: the next unit starts there («۱ دقیقه پیش», «۱ ساعت پیش», «۱ روز پیش») (Task 1).
- An equipment open when a recording re-reads the list: it stays open, and its card's time changes to «همین الان» (Task 2).
- The page left open for a minute: the texts move on without a reload (Task 2).
- A long equipment name on a phone: the name wraps, the time stays whole on the line's end edge, and nothing scrolls sideways (Task 2).

---

### Task 1: Relative QC times

**Files:**
- Modify: `frontend/src/app/core/qc/qc-time.ts`
- Test: `frontend/src/app/core/qc/qc-time.spec.ts`

**Interfaces:**
- Produces, for Task 2:
  - `export const NO_VISIT = 'بدون بازدید';`
  - `export function qcTimeAgo(iso: string | null, nowMs: number): string`: `null` gives `NO_EXECUTION` («بدون سابقه»), unreadable text gives `NO_TIME`, otherwise the relative wording.
  - `export function qcLastVisit(lastPerformedAts: readonly (string | null)[], nowMs: number): string`: the relative wording of the latest readable instant, or `NO_VISIT` when there is none.

- [ ] **Step 1: Write the failing tests**

With `const AT = Date.parse('2026-09-23T04:30:00Z')` (1405/07/01 08:00 Tehran) and `const later = (ms: number) => AT + ms`:

| Name | Call | Expected |
| --- | --- | --- |
| says «همین الان» under a minute | `qcTimeAgo(iso(AT), later(59_000))` | `'همین الان'` |
| says «همین الان» for a time ahead of the clock | `qcTimeAgo(iso(AT), later(-5_000))` | `'همین الان'` |
| counts whole minutes under an hour | `later(25 * MIN + 59_000)` | `'۲۵ دقیقه پیش'` |
| starts minutes at one minute | `later(60_000)` | `'۱ دقیقه پیش'` |
| counts whole hours under a day | `later(2 * H + 50 * MIN)` | `'۲ ساعت پیش'` |
| starts hours at one hour | `later(60 * MIN)` | `'۱ ساعت پیش'` |
| counts whole days from a day on | `later(3 * DAY + 4 * H + 30 * MIN)` | `'۳ روز پیش'` |
| starts days at 24 hours | `later(24 * H)` | `'۱ روز پیش'` |
| says «بدون سابقه» for no record | `qcTimeAgo(null, AT)` | `'بدون سابقه'` |
| says «—» for unreadable text | `qcTimeAgo('nope', AT)` | `NO_TIME` |
| takes the latest record as the last visit | `qcLastVisit([iso(AT), null, iso(later(2 * H))], later(4 * H + 30 * MIN))` | `'۲ ساعت پیش'` |
| says «بدون بازدید» when nothing was recorded | `qcLastVisit([null, null], AT)` and `qcLastVisit([], AT)` | `'بدون بازدید'` |

- [ ] **Step 2: Run them and see them fail**

From `frontend/`: `make run-unit-tests`
Expected: FAIL, `qcTimeAgo` is not exported.

- [ ] **Step 3: Implement** `qcTimeAgo` and `qcLastVisit` in `qc-time.ts`, with digits from `formatPersianNumber` (`core/i18n/persian-numerals.ts`), as `qc-interval.ts` does. Round down with `Math.floor`. Treat negative elapsed time as zero. Update the file's comments.

- [ ] **Step 4: Run the tests and see them pass**

`make run-unit-tests` and `make lint`. Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/core/qc/qc-time.ts frontend/src/app/core/qc/qc-time.spec.ts
git commit -m "feat(qc): relative QC times and an equipment's last visit"
```

---

### Task 2: Equipment as closed cards on `/qc-inspection`

**Files:**
- Modify: `frontend/src/app/features/qc-inspection/qc-inspection-page.ts` and `qc-inspection-page.spec.ts`
- Modify: `frontend/src/app/features/qc-inspection/qc-inspection-page.scss`
- Modify: `frontend/a11y/accessibility.spec.ts`
- Modify: `frontend/CLAUDE.md` (the `/qc-inspection` bullet, and the QC time bullet)

**Interfaces:**
- Consumes: `qcTimeAgo`, `qcLastVisit` from Task 1.
- Produces, for Task 3: inside `app-data-sheet`, one `mat-accordion.qc-equipment-list[multi]` with one `mat-expansion-panel` per equipment, in the API's order. Its `mat-expansion-panel-header` (role `button`, `aria-expanded`) holds `.qc-equipment__title` (exactly the name) and `.qc-equipment__last-visit` (icon + text). Its content is drawn only when it is opened (`matExpansionPanelContent`) and is today's table «فعالیت» | «آخرین انجام», with no `<section>` or `h3` any more.

- [ ] **Step 1: Write the failing tests**

In `qc-inspection-page.spec.ts`, use Vitest fake timers with the system time at `AT` (as in Task 1). Add helpers `panel(root, name)`, `toggle(fixture, name)` (clicks its header and awaits `fixture.whenStable()`) and `openNames(root)`. Use the fixture e1 «اکسترودر 1» (activities: «بازرسی ابعادی» at AT−2h30m, «بازرسی ظاهری» at AT−4h30m) and e2 «اکسترودر 2» (one activity, never recorded).

| Name | Arrange and act | Assert |
| --- | --- | --- |
| opens as a closed list of equipment | load | titles «اکسترودر 1», «اکسترودر 2»; `openNames` empty; no `table` |
| shows the time since the last visit on each card | load | e1 `.qc-equipment__last-visit` reads «۲ ساعت پیش» and holds a `mat-icon`; e2 reads «بدون بازدید» |
| shows an equipment's activities on a click, and hides them on another | toggle e1 twice | `openNames` is e1 and one table, then empty |
| keeps several open at once | toggle e1 and e2 | both in `openNames` |
| writes each last execution as time ago | open e1 | cells «۲ ساعت پیش», «۴ ساعت پیش»; open e2: «بدون سابقه» |
| moves the times on every minute | open e1, `vi.advanceTimersByTime(60 * 60_000)`, `whenStable` | e1 card «۳ ساعت پیش» |
| keeps the equipment open after a recording | open e1, scan e1 with the dialogs stubbed to `true`, answer with e1's «بازرسی ابعادی» at the current time | `openNames` is e1; its card reads «همین الان» |
| keeps it open through a failed re-read | open e1, record, answer 500, click «تلاش دوباره», answer with rows | `openNames` is e1 |

Update or remove the existing tests that look for `section`/`h3` or a table without opening its equipment first.

- [ ] **Step 2: Run them and see them fail**

From `frontend/`: `make run-unit-tests`
Expected: FAIL, there is no `mat-expansion-panel`.

- [ ] **Step 3: Implement**

- `protected readonly now = signal(Date.now())`, set every 60 000 ms by a `setInterval` that `inject(DestroyRef).onDestroy` clears.
- `protected readonly openEquipment = signal<ReadonlySet<string>>(new Set())` and `protected setOpen(equipmentId: string, open: boolean): void`, as in `daily-pm-schedule-page.ts`.
- Replace `.inspection-boxes` with the accordion (follow `daily-pm-schedule-page.ts`): `[expanded]="openEquipment().has(item.id)"`, `(opened)`/`(closed)` → `setOpen`. Header: `<span class="qc-equipment__title">{{ item.name }}</span>` then `<span class="qc-equipment__last-visit"><mat-icon appIcon="clock" aria-hidden="true" />{{ lastVisit(item) }}</span>`. Content: the existing table, its cell now `timeAgo(activity.lastPerformedAt)` with `[class.qc-equipment__none]` when `null`.
- `lastVisit(item)` = `qcLastVisit(item.activities.map((a) => a.lastPerformedAt), this.now())`, and `timeAgo(iso)` = `qcTimeAgo(iso, this.now())`.
- Styles: copy the header height override and the list frame from `pm-schedule-page.scss` (`.equipment-list`, `mat-expansion-panel-header`). The header is a non-wrapping flex row: the title `flex: 1 1 auto; min-inline-size: 0; overflow-wrap: anywhere`, and `.qc-equipment__last-visit` `white-space: nowrap; margin-inline-start: auto`, secondary text in `--cablan-meta`, with a fixed end padding before the arrow. «بدون بازدید» is neutral secondary text, never a warning colour. Remove the rules nobody uses any more.
- Rewrite the class comment: the list is closed equipment cards with the last visit, and `section`/`h3` are gone.

- [ ] **Step 4: Run the tests and see them pass**

`make run-unit-tests` and `make lint`. Expected: all pass.

- [ ] **Step 5: Keep the accessibility gate looking at the cards and the table**

In `accessibility.spec.ts`, add `openQcEquipment(page: Page, name: string): Promise<void>`: it clicks the header of the panel with that title and waits until its table is visible. Add a test of `/qc-inspection` with «اکسترودر نمونه» open, in each of `colourSchemes`, at the default size and in the `on a phone, portrait` block (`auditRoute`, then `expectNoSidewaysScroll`). In the phone test with a long list, give one stubbed equipment a long name. The test «scrolled to the end of a long list» keeps scrolling to the last panel.

From `frontend/`:

```bash
docker compose up --build -d --wait app
docker compose run --rm --build a11y npm run lint:accessibility -- -g "qc-inspection"
```

Expected: all pass. If `CABLAN_HEAVY_CHECKS_IN_CI` is set, push to your `wip/*` branch and run `gh workflow run ci.yml --ref wip/<slug>` instead.

- [ ] **Step 6: Look at it**

Use the `run` skill. At 1280px and 375px, in both colour schemes, check:
- the closed list reads at a glance;
- the time stays on the name's line;
- a long name wraps without pushing the time out;
- an equipment stays open after a recording.

- [ ] **Step 7: Update `frontend/CLAUDE.md`**

Rewrite the `/qc-inspection` bullet: panels instead of `section`/`h3`, the header's two classes, and the relative times. Add `qcTimeAgo`/`qcLastVisit` to the QC time bullet.

- [ ] **Step 8: Commit**

```bash
git add frontend/
git commit -m "feat(qc-inspection): closed equipment cards with the time since the last visit"
```

---

### Task 3: Acceptance suite

**Files:**
- Modify: `acceptance-tests/specs/quality-control/recording-qc-execution.feature`
- Modify: `acceptance-tests/screenplay/ui/qc-inspection-page.ts`
- Modify: `acceptance-tests/screenplay/quality-control/qc-inspection.ts`, and whatever else `grep -rn "QcInspectionPage\." acceptance-tests/screenplay` lists (`qc-pages.ts`)
- Modify: `acceptance-tests/step-definitions/quality-control/recording-qc-execution.steps.ts`
- Remove: `acceptance-tests/step-definitions/quality-control/collapse-qc-inspection-by-equipment.planned.steps.ts`
- Modify: `acceptance-tests/CLAUDE.md` if it describes the page's structure

**Interfaces:**
- Consumes: the panel structure from Task 2's Interfaces.

- [ ] **Step 1: Make the scenarios live**

In the feature file:
- Remove `@planned @task-collapse-qc-inspection-by-equipment` from the three new rules («بازرسی حین تولید در نگاه اول …», «فعالیت های هر تجهیز با انتخاب آن تجهیز در بازرسی حین تولید …», «زمان گذشته فقط با بزرگ ترین واحدش …») and from the scenario «آخرین انجام فعالیت ها به صورت زمان گذشته از آن، وقتی یکی سابقه ندارد».
- Delete the scenario it replaces, «آخرین انجام فعالیت هایی که یکی از آن ها سابقه ندارد», in the rule «آخرین انجام هر فعالیت تجهیز برای زمان بندی بازرسی دیده می شود».

Empty `collapse-qc-inspection-by-equipment.planned.steps.ts`, so the file is removed. Run the suite for this feature and see the five new steps undefined.

- [ ] **Step 2: Page object**

In `qc-inspection-page.ts`, follow `daily-pm-schedule-page.ts`:
- `equipmentPanels()`: `app-data-sheet mat-expansion-panel`;
- `equipmentPanel(name)`: the panel whose `.qc-equipment__title` equals the name;
- `equipmentHeaderOf(panel)`, `equipmentNameOf(panel)`, `lastVisitOf(panel)` (`.qc-equipment__last-visit`);
- `activitiesTableOf(name)`: the `table` inside that panel.

Rewrite `equipmentSection` and `lastEquipmentSection` on panels. Update the comment block: the structure, and that the last-visit and last-execution texts are relative in Persian digits.

- [ ] **Step 3: Tasks and questions** in `qc-inspection.ts`

- `OpenQcEquipment(name)`: opens the panel if `aria-expanded` isn't `true`, then waits for its table.
- `ViewTheQcActivitiesOf.using` calls it before it waits for rows.
- `EnsureTheQcInspectionEquipmentIs(rows)` reads every panel's name and last visit through `asTheGherkinWritesIt` (`maintenance-pages.ts`), and compares them with the «تجهیز» | «آخرین بازدید» table in order.
- `EnsureNoQcEquipmentIsOpen()`, `EnsureOnlyTheQcEquipmentOpenIs(name)`, and `EnsureTheLastVisitShownFor(name, expected)`.

Check every other use of the old section locators (the scan-only rule's "no checkbox / no «ثبت انجام»" checks open the panel first, so they can't pass on a closed one, and the pinned-button scroll goes to the last panel).

- [ ] **Step 4: Real step definitions** in `recording-qc-execution.steps.ts`, under one comment per new rule:

- `When('{actor} صفحه بازرسی حین تولید را باز می کند', …)`: `LocateQcInspectionPage()`, then wait until the loading indicator is gone.
- `Then('تجهیزات بازرسی حین تولید به صورت زیر باشند', (table) => …EnsureTheQcInspectionEquipmentIs(table.hashes()))`
- `Then('فعالیت های هیچ تجهیزی در بازرسی حین تولید باز نباشد', …)`
- `When('{actor} تجهیز {string} را در بازرسی حین تولید انتخاب می کند', …)`: locate the page and `OpenQcEquipment`.
- `Then('فقط فعالیت های تجهیز {string} در بازرسی حین تولید باز باشد', …)`
- `Then('آخرین بازدید {string} در بازرسی حین تولید {string} باشد', …)`

None of these may collide with an existing expression (`grep -rn "بازرسی حین تولید" acceptance-tests/step-definitions`).

- [ ] **Step 5: Run the QC acceptance scenarios**

Run the `quality-control` area as `acceptance-tests/CLAUDE.md` describes. Expected: every scenario of `recording-qc-execution.feature` passes, and the home page's scan shortcut scenario too (`role-based-home-page.feature`).

- [ ] **Step 6: Commit**

```bash
git add acceptance-tests/
git commit -m "test(qc-inspection): closed equipment cards and relative times"
```

---

### Task 4: Done

- [ ] From the repo root: `make run-guardrails`. Expected: all green. Fix with `make fix-violations` and re-run if not.
- [ ] `make acceptance-scope`. Then either run the full suite, or run a scoped CI run whose areas cover the floor plus `quality-control` and `home` (the home page's QC shortcut opens this page). List the floor, the added areas with reasons, and the run's link in the final `feat` commit body.
