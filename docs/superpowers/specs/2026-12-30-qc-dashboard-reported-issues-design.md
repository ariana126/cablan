# «ایرادهای گزارش‌شده» on the inspection monitoring dashboard

Plan: [2026-12-30-qc-dashboard-reported-issues.md](../plans/2026-12-30-qc-dashboard-reported-issues.md).
Agreed scenarios: [inspection-monitoring-dashboard.feature](../../../acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature)
(tag `@task-qc-dashboard-reported-issues`).

**Must be finished first: #201** (`qc-record-result-ok-or-issue`,
[its design](2026-12-30-qc-record-result-ok-or-issue-design.md)). That task gives every QC record a `result`
(`ok` or `issue`, old records `ok`) and makes an issue's notes required. This task reads that result and doesn't
work or test without it.

Builds on [2026-12-06-inspection-monitoring-dashboard-design.md](2026-12-06-inspection-monitoring-dashboard-design.md).

## Intent and why

The inspection manager wants to see which problems the line inspectors ran into, without opening visits one
by one. Today a record's notes show only in a visit's details, and issues are never listed together. Once #201
records «ایراد داشت» with a required description, this task lists those issues on «پایش بازرسی حین تولید».

## What the manager sees

- A fourth tab on `/qc-executions`, «ایرادهای گزارش‌شده», after «آخرین بازدیدها و سوابق».
- It lists every record whose result is `issue`, **newest first**. Each one shows equipment, activity,
  inspector, time recorded (Tehran, as elsewhere in QC), tracking number and the issue's notes.
- The page's range and its filters (equipment, inspector, QC activity, tracking number) apply to it as they
  do to the rest of the page.
- Records with result `ok`, and every record from before #201 (which read as `ok`), never appear.
- A visit that had an issue counts like any other visit in the counts and intervals. Nothing about the
  existing figures changes.
- With no issue in the range: an empty state «در این بازه ایرادی گزارش نشده است.»
- The tab's heading shows the count, as the other sheets do.
- Who sees it is unchanged: the page's existing roles (`MANAGERS` in `navigation.ts`, `QC_MANAGER_ROLES` in the
  API).

## Goals, non-goals, anti-goals

- Goals: one list of the reported issues, filtered like the page, newest first, with their description.
- Non-goals: following up an issue or marking it «رسیدگی شد» (explicitly left out by the stakeholder); issue
  counts in the summary tiles; colouring visits with issues; any change to recording.
- Anti-goals: an `ok` or old record shown as an issue; an issue missing from the list while its record is in
  the range and matches the filters; issues changing the visit counts or intervals.

## Constraints

- Acceptance steps look at the dashboard over the API (`ViewTheInspectionDashboard.viaApiUsing`), like the
  rest of this feature file. The screen is covered by the frontend's unit specs.
- QC times are on Tehran's clock, and the range is the dashboard's own (`frontend/src/app/features/qc-executions/CLAUDE.md`).
- The dashboard filters first, then measures (`backend/src/modules/maintenance/CLAUDE.md`, "Production QC").
  The issues are records, so they are filtered record by record and not by visit.
- **A shared pending step.** The step «اینکه پیش از امکان ثبت نتیجه، انجام … روی … در … ساعت … با توضیحات … ثبت
  شده باشد» is pending in both tasks' `.planned.steps.ts` files, each with its own literal date. #201's real
  definition with parameters matches this task's text too. So when #201 lands, this task's pending literal for
  that step must be removed in the same change, or the step becomes ambiguous. This task then reuses #201's
  definition.

## Approaches

1. **A new `issues` array on the existing dashboard response (chosen).** It is built in the same handler from
   the records it has already read and filtered, so the range and filters are the same by construction, and it
   costs one response, no new route and no new permission.
2. **Derive the issues in the frontend from `visits[].executions`.** No backend change beyond adding `result`
   to the visit executions. But a visit's executions follow visit-level filtering (a visit matching the activity
   filter may carry its other activities), so the list would differ from the agreed record-level rule. The
   ordering and filtering would also live in the browser, out of reach of the acceptance steps, which read the
   API. Rejected.
3. **A separate `GET /qc-executions/issues` route.** It is clean and pageable, but it repeats the range and
   filter parsing and the role checks, and the page would need a second request kept in step with the first.
   It would pay off only with paging, which a day's or a week's issues don't need. Rejected.

## Technical decisions

- **Response contract.** `QcDashboardReadModel.issues` is **new**: required, non-nullable, an array, newest first
  (`performedAt` descending, then insertion `sequence` descending). Each item, a **new**
  `QcDashboardIssueReadModel`, has:
  - `executionId: string`
  - `equipmentId: string`
  - `equipmentName: string` (the current name)
  - `activityId: string`
  - `activityName: string` (the current name)
  - `performedById: string`
  - `performedByName: string`
  - `performedAt: string` (ISO)
  - `trackingNumber: string`
  - `notes: string` (non-null, since #201 makes an issue's notes required)

  No other field of the dashboard changes, and no new problem type.
- **Filtering.** The handler takes the issues from the same filtered records it uses for visits, before they
  are grouped into visits. A record is in `issues` when it is in the range, matches every filter (the activity
  filter on the record's own activity), and has `result === 'issue'`. It reads #201's `result` from the
  records `visitRecords` returns; if that reader doesn't select `result` yet, it is added there.
- **Request.** Unchanged. The equipment filter already exists in the API (`QcDashboardCriteria.equipmentId`). The
  acceptance view `QcDashboardView` gains `equipment` (resolved to the equipment's id), as `inspector` and
  `activity` are today.
- **Frontend.** A new standalone component `qc-issues-sheet.ts` in `features/qc-executions/`, an
  `app-data-sheet` headed «ایرادهای گزارش‌شده» with `[count]`, holding a `mat-table` with the columns «تجهیز»,
  «فعالیت», «بازرس», «زمان ثبت», «شماره ردیابی» and «توضیحات» (notes keep their line breaks; phone width uses the
  sheets' card layout), and an empty state outside the table (`ui/CLAUDE.md`: never `*matNoDataRow`). The page adds
  a fourth `mat-tab` labelled «ایرادهای گزارش‌شده» with plain content, not `matTabContent`.
- **No colour of warning.** QC never colours a gap as late; the issues are shown plainly too, with no red rows.
  The issue text itself is what the manager reads.

## Decided by the technical person

None.

## What's left to the builder

- Private helper names, test names.
- Whether the sheet gets its own search box. Not required, but allowed if it matches the other sheets.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature | rule | "ایرادهای گزارش شده داخل بازه و منطبق با فیلترها، جدیدترین اول، فهرست می شوند" | new | - | - |
