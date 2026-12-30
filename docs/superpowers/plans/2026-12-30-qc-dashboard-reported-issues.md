# «ایرادهای گزارش‌شده» on the QC dashboard: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** List the QC records whose result is «ایراد داشت» on «پایش بازرسی حین تولید», newest first, filtered like the rest of the page.

**Architecture:** The existing dashboard response gets a new `issues` array, built in the same query handler from the records it has already filtered. The frontend shows it in a new fourth tab.

**Tech Stack:** NestJS + Prisma (backend), Angular + Material (frontend), Cucumber + Serenity/JS (acceptance-tests).

**Spec:** [docs/superpowers/specs/2026-12-30-qc-dashboard-reported-issues-design.md](../specs/2026-12-30-qc-dashboard-reported-issues-design.md)

**Must be finished first: #201** (`qc-record-result-ok-or-issue`). It adds `result` (`'ok' | 'issue'`) to every QC record. Don't start this plan until #201 is on `main`.

## Global Constraints

- Each task belongs to one project and is done by that project's agent, which reads its project's `CLAUDE.md` files and these nested ones:
  - `backend/src/modules/maintenance/CLAUDE.md`
  - `frontend/src/app/features/qc-executions/CLAUDE.md`
  - `frontend/src/app/ui/CLAUDE.md`
  - `acceptance-tests/screenplay/quality-control/CLAUDE.md`
- The text of `.feature` files is agreed. Change none of it except removing this task's tags.
- Response field `QcDashboardReadModel.issues` is **new**: required, non-nullable, an array, newest first (`performedAt` descending, then `sequence` descending).
- Each item, a **new** `QcDashboardIssueReadModel`, has these fields, all non-null:

  | Field | Type |
  | --- | --- |
  | `executionId` | `string` |
  | `equipmentId` | `string` |
  | `equipmentName` | `string` |
  | `activityId` | `string` |
  | `activityName` | `string` |
  | `performedById` | `string` |
  | `performedByName` | `string` |
  | `performedAt` | `string` (ISO) |
  | `trackingNumber` | `string` |
  | `notes` | `string` |

- No request change and no new problem type.
- A record is in `issues` when all three hold:
  - it lies in the range;
  - it matches every filter, with the activity filter applied to the record's own activity;
  - `result === 'issue'`.
- Visit counts, intervals and the summary are unchanged.
- Frontend copy, exactly:
  - tab and sheet heading: «ایرادهای گزارش‌شده»
  - columns: «تجهیز», «فعالیت», «بازرس», «زمان ثبت», «شماره ردیابی», «توضیحات»
  - empty state: «در این بازه ایرادی گزارش نشده است.»
- Display rules:
  - times on Tehran's clock;
  - no warning colours;
  - no `matTabContent`;
  - no `*matNoDataRow`.

## Review Focus

1. **A visit where one activity is an issue and another is ok, with the activity filter set to the ok one.** No issue is listed. Test: Task 2 handler spec.
2. **Two issues recorded at the same instant**, as in one submission, or under the test stack's frozen clock. Their order is deterministic, the later `sequence` first. Test: Task 2.
3. **An issue whose notes have line breaks.** The sheet keeps the breaks. Test: Task 4 sheet spec.
4. **A range with no issue at all.** The sheet shows the empty state, and the tab still shows count 0. Test: Task 4.
5. **A tracking-number filter.** Only issues whose record matches it are listed, matched the same way the dashboard matches visits. Test: Task 2.

---

### Task 1: Acceptance automation (qa-engineer, red)

**Files:**
- Modify: `acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature`. Remove `@planned @task-qc-dashboard-reported-issues` from the new rule.
- Delete (write empty): `acceptance-tests/step-definitions/quality-control/qc-dashboard-reported-issues.planned.steps.ts`
- Modify: `acceptance-tests/step-definitions/quality-control/inspection-monitoring-dashboard.steps.ts`
- Modify: the dashboard screenplay in `acceptance-tests/screenplay/quality-control/` (where `ViewTheInspectionDashboard` and `QcDashboardView` live).

**Interfaces:**
- Consumes:
  - #201's `RecordQcExecution.viaApiUsing` with `result` option.
  - #201's real step «اینکه پیش از امکان ثبت نتیجه، انجام {string} روی {string} در {string} ساعت {string} با توضیحات {string} ثبت شده باشد», in `recording-qc-execution.steps.ts`. Reuse it; don't define it again.
  - The contract above.
- Produces: nothing for later tasks.

- [ ] **Step 1: Make the rule live.** Remove the tags and empty the pending file.
- [ ] **Step 2: Records precondition.** Write «اینکه سوابق زیر ثبت شده باشند» with a table of columns بازرس, تجهیز, زمان ثبت, شماره ردیابی, فعالیت, نتیجه and توضیحات.
  - Each row is one record over the API, by that persona, at that Tehran time.
  - The result comes from the Persian label.
  - `-` means no notes.
  - Each row is its own visit.
- [ ] **Step 3: Equipment filter.** Write «{actor} داشبورد پایش بازرسی را با بازه {string} تا {string} و تجهیز {string} مشاهده می کند». `QcDashboardView` gains `equipment?: string`, resolved to the equipment's id as `inspector` and `activity` are today.
- [ ] **Step 4: Questions.** Two questions read the last dashboard response:
  - «ایرادهای گزارش شده به صورت زیر باشد» compares `issues`, in order, with the table's columns تجهیز, فعالیت, بازرس, زمان ثبت (Tehran, `yyyy/MM/dd HH:mm`), شماره ردیابی and توضیحات.
  - «هیچ ایرادی در ایرادهای گزارش شده نباشد» expects `issues` to be empty.
- [ ] **Step 5: Verify red.**
  - Run `make acceptance-tests/check-steps`. Expected: all defined, none ambiguous. If #201 left its pending copy of the old-record step, remove it.
  - Run the project's lint.
  - Running `specs/quality-control/inspection-monitoring-dashboard.feature` should fail only the new rule's examples that read `issues`.
- [ ] **Step 6: Commit.** Commit as `test(qc): agreed scenarios for reported issues on the dashboard`.

### Task 2: Backend: `issues` on the dashboard (backend-engineer)

**Files:**
- Modify: `backend/src/modules/maintenance/application/queries/get-qc-dashboard/qc-dashboard.read-model.ts`. Add `QcDashboardIssueReadModel` and `issues`.
- Modify: the `get-qc-dashboard` handler, and `domain/qc-dashboard.ts` if the dashboard is assembled there.
- Modify: `infrastructure/persistence/qc-execution.reader.ts` and `application/support/in-memory-qc-execution-reader.ts`. The `visitRecords` rows must carry `result` and `sequence`, if #201 didn't already add them.
- Modify: `infrastructure/http/controllers/qc-execution/dto/qc-dashboard.dto.ts` and `infrastructure/http/qc-schemas.ts`. Add the response schema.
- Test: the handler and domain specs beside them.

**Interfaces:**
- Consumes: #201's `QcExecution.result()` and the `result` column.
- Produces: the contract in Global Constraints, through `make generate-swagger`.

- [ ] **Step 1: Failing tests.** Write these in the handler or domain spec, over the in-memory reader:
  - Records recorded in this order: (A, ok, 09:00), (B, issue, 08:00), (A, issue, 10:00), (A, issue, 1405/06/31 20:00, outside the range). `issues` maps to `['A 10:00', 'B 08:00']`.
  - The equipment filter on A keeps only A's.
  - Activity filter (Review Focus 1). One submission holds an issue for «بازرسی ظاهری» and an ok for «بازرسی ابعادی»:
    - filtered on «بازرسی ابعادی», `issues` is `[]`;
    - filtered on «بازرسی ظاهری», `issues` has one item.
  - Two issues at the same instant come with the higher `sequence` first (Review Focus 2).
  - The tracking-number filter (Review Focus 5) keeps only matching records.
  - `summary`, `equipment[].visitCount` and the intervals are the same with or without issues: a visit with an issue counts once.
- [ ] **Step 2: Run them.** Use the module's test target from `backend/CLAUDE.md`. Expected: FAIL.
- [ ] **Step 3: Implement.** Derive `issues` from the filtered records before visits are grouped, sort them, and map them to `QcDashboardIssueReadModel`. Names are the current ones, as visits read them.
- [ ] **Step 4: Run tests.** Expected: PASS. Then run `make generate-swagger` and the backend's light checks.
- [ ] **Step 5: Module notes.** Update `backend/src/modules/maintenance/CLAUDE.md` only if a session couldn't learn the fact from the code: issues are filtered per record, unlike visits.
- [ ] **Step 6: Commit.** Commit as `feat(qc-dashboard): reported issues`.

### Task 3: Sync the API contract (main session)

- [ ] **Step 1: Sync.** Run `make sync-api-contract`. Expected: the frontend's spec gains `issues` and `QcDashboardIssueReadModel`.
- [ ] **Step 2: Commit.** Commit as `chore(api): sync contract for dashboard issues`.

### Task 4: Frontend: the «ایرادهای گزارش‌شده» tab (frontend-engineer)

**Files:**
- Create: `frontend/src/app/features/qc-executions/qc-issues-sheet.ts` (+ `.scss`, `.spec.ts`), with input `issues = input.required<readonly QcDashboardIssue[]>()`.
- Modify: `frontend/src/app/features/qc-executions/qc-executions-page.html` and `.ts`. Add a fourth `mat-tab` labelled «ایرادهای گزارش‌شده» after «آخرین بازدیدها و سوابق», holding `<app-qc-issues-sheet [issues]="current.issues" />`.
- Modify: the dashboard gateway or model type in `core/qc/` and `testing/qc-dashboard.ts`, for `issues`.

**Interfaces:**
- Consumes: the synced contract (Task 3).
- Produces: nothing for later tasks.

- [ ] **Step 1: Failing sheet spec** in `qc-issues-sheet.spec.ts`:
  - The heading reads «ایرادهای گزارش‌شده» with count 2.
  - The headers are exactly «تجهیز», «فعالیت», «بازرس», «زمان ثبت», «شماره ردیابی», «توضیحات».
  - Rows keep the given order.
  - «زمان ثبت» is on Tehran's clock (`2026-09-23T06:30:00Z` → `1405/07/01 10:00`).
  - Notes `'خراش\nروی روکش'` keep the break (Review Focus 3).
  - With `[]`: count 0, no row, and the text «در این بازه ایرادی گزارش نشده است.» outside the table (Review Focus 4).
- [ ] **Step 2: Failing page spec** in `qc-executions-page.spec.ts`: the tabs are, in order, «پایش تجهیزات», «پایش بازرسین», «آخرین بازدیدها و سوابق», «ایرادهای گزارش‌شده». Choosing the fourth shows the issues of the response.
- [ ] **Step 3: Run them.** Use the frontend's unit-test target. Expected: FAIL.
- [ ] **Step 4: Implement.**
  - Build the sheet as an `app-data-sheet` with a `mat-table` and the sheets' phone card layout.
  - Use logical CSS and design tokens only, with no warning colour.
  - Use plain tab content, not `matTabContent`.
- [ ] **Step 5: Run tests and checks.** Run the tests, lint and `lint-styles`. Expected: PASS.
- [ ] **Step 6: Commit.** Commit as `feat(qc-executions): «ایرادهای گزارش‌شده» tab`.

### Task 5: Whole-branch verification (main session)

- [ ] **Step 1: Guardrails.** After the whole-branch review, run `make run-guardrails`. Expected: green.
- [ ] **Step 2: Acceptance.** Run the acceptance suite in full, or as a scoped CI run covering `make acceptance-scope`'s floor plus `quality-control` (reason: the dashboard response changed). Expected: green, the new rule of `inspection-monitoring-dashboard.feature` included.
- [ ] **Step 3: Run record.** Write the run record as root `CLAUDE.md` says.
