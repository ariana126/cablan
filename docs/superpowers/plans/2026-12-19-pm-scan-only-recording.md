# PM recording only after a QR scan — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PM work is recorded only after scanning the equipment's QR. The scan opens a checklist of
that equipment's due and overdue work, with notes and operating hours per item, recorded together
and idempotently. The daily list and the technical dashboard no longer record anything. The PM
inspector gets a home shortcut that opens the camera.

**Architecture:** Mirror QC's scan-only flow (issue #119/#127) and its multi-activity submission
(issue #132). The backend gets a group route `POST /equipment/:id/pm-executions` with a client
`submissionId` and per-item results, backed by a nullable `submission_id` and a unique key. The
frontend gets a scan dialog, a recording dialog and a submission dialog on the daily list, and
removes every other «ثبت انجام».

**Tech Stack:** NestJS + Prisma (backend, Jest unit + integration), Angular + Material (frontend,
Vitest + a11y audit), Serenity/JS + Cucumber + Playwright (acceptance-tests).

**Spec:** [docs/superpowers/specs/2026-12-19-pm-scan-only-recording-design.md](../specs/2026-12-19-pm-scan-only-recording-design.md)
— read it first. Its "Technical decisions" are binding. For the precedent it mirrors, read
`docs/superpowers/specs/2026-11-24-qc-scan-only-recording-design.md`,
`docs/superpowers/specs/2026-11-23-multi-activity-qc-recording-design.md` and the backend
maintenance `CLAUDE.md` section "Several activities in one submission (issue #132)".

## Global Constraints

- Follow the root `CLAUDE.md`. The main session orchestrates: `backend/` goes to `backend-engineer`,
  `frontend/` to `frontend-engineer` and `acceptance-tests/` to `qa-engineer`. Each agent reads its
  own project's `CLAUDE.md`.
- Roles that may record are unchanged: `PM_SCHEDULE_ROLES` (pm_inspector, technical_manager,
  factory_manager, system_admin).
- Group route: `POST /equipment/:id/pm-executions`. Body `{ submissionId, items: { planItemId,
  notes?, operatingHours? }[] }`, 1–200 items, each `planItemId` once, notes ≤ 2000 (blank → none),
  operatingHours ≥ 0 (decimals allowed). Response **200** `{ results: { planItemId, activityName,
  outcome: 'recorded' | 'refused', executionId, dueDate, problemType }[] }` in submitted order.
  Mismatch → 409 `pm-submission-mismatch`.
- One `clock.now()` per submission. Each item is its own `save()`, with one audit entry each
  (ADR 0007). The submission id is in no event and no audit line.
- The single-record route `POST /equipment/:id/pm-plan-items/:itemId/executions` stays as it is.
- The scan dialog lists exactly the scanned equipment's rows of `GET /pm-schedule/daily`.
- Copy: «اسکن QR تجهیز» (button and shortcut), «ثبت انجام», «پایان», «بستن», «توضیحات {activity}»,
  «ساعت کارکرد {activity}», «برای این تجهیز کار سررسیده یا عقب افتاده ای نیست».
- One «اسکن QR تجهیز» button on the daily list, pinned to the bottom of the scroller below 40rem of
  container. Phone = 375×812 in the suite.
- PM inspector shortcuts: exactly `فنی: اسکن QR تجهیز` (primary, `/pm-schedule/daily?scan=true`),
  then `فنی: برنامه روزانه PM`. No other role's shortcuts change.

## Review Focus

1. **A resend while the first sending is still in flight.** Both hit the unique key, the second
   gets the first's record, and there is still one record. Covered by Task 2, Step 1, test
   `two concurrent sendings of one submission make one record per item`.
2. **A rescan of the same equipment after an unanswered submission** resumes the same
   `submissionId` and ticks. Covered by Task 3, Step 1, test
   `a rescan of the same equipment reopens its pending submission`.
3. **Invalid operating hours on one ticked row** (`-5`, `abc`). The form refuses before sending,
   naming that row, and nothing is sent. Covered by Task 3, Step 1, test
   `refuses to send while a ticked row's operating hours are invalid`.
4. **Scan of retired or unknown equipment, or of equipment with nothing due.** No recording dialog
   opens, and the message reads «برای این تجهیز کار سررسیده یا عقب افتاده ای نیست». A code that
   isn't ours keeps the scan dialog open with its error. Covered by Task 3, Step 1, tests
   `shows nothing-due for an equipment without rows` and `keeps the scan dialog open on a foreign code`.
5. **An item of another equipment's plan in the body.** It is refused as `pm-plan-item-not-found`
   and never recorded against the URL's equipment. Covered by Task 2, Step 1, test
   `refuses a plan item of another equipment`.

---

### Task 1: Acceptance scenarios (acceptance-tests, `qa-engineer`)

Outside-in: done first. Afterwards the new scenarios fail until Tasks 2–4 land, and none is
undefined or ambiguous.

**Files:**
- Modify: `acceptance-tests/specs/maintenance-management/recording-maintenance-execution.feature`.
  Remove the `@planned @task-pm-scan-only-recording` line above each of its five new rules.
- Modify: `acceptance-tests/specs/maintenance-management/daily-pm-schedule.feature`.
  **Delete** the rule «فعالیت های هر تجهیز با انتخاب آن تجهیز در برنامه روزانه باز می شوند و پس از ثبت
  انجام باز می مانند» with its two examples. Remove the tag line above «فعالیت های هر تجهیز با انتخاب
  آن تجهیز در برنامه روزانه برای مشاهده باز می شوند» and above «دکمه اسکن QR تجهیز در برنامه روزانه
  همیشه در دید است».
- Modify: `acceptance-tests/specs/home/role-based-home-page.feature`. **Delete** the example
  «میانبرهای بازرس PM» (the one whose table holds only `فنی | برنامه روزانه PM`). Remove the tag line
  above «میانبرهای بازرس PM با اسکن QR تجهیز» and above the rule «میانبر اسکن QR تجهیز فنی، اسکن را
  مستقیماً در برنامه روزانه آغاز می کند».
- Delete: `acceptance-tests/step-definitions/maintenance-management/pm-scan-only-recording.planned.steps.ts`.
- Modify: `acceptance-tests/step-definitions/maintenance-management/recording-maintenance-execution.steps.ts`,
  `daily-pm-schedule.steps.ts`, `acceptance-tests/step-definitions/home/role-based-home-page.steps.ts`.
  Add the real definitions, and remove the definition of «{actor} انجام {string} را از برنامه
  روزانه ثبت می کند» (or however the deleted example's When is defined) if nothing else uses it.
- Modify: `acceptance-tests/screenplay/maintenance-management/pm-executions.ts`.
  `RecordMaintenanceExecution.using(task, { notes?, operatingHours? })` now records through the scan
  flow, not the old daily-list dialog.
- Create: `acceptance-tests/screenplay/maintenance-management/pm-scan.ts` and
  `acceptance-tests/screenplay/ui/pm-recording-dialogs.ts`.

**Interfaces:**
- Produces (in `pm-scan.ts`):
  - `ScanThePmQr.using(equipmentName: string): Task`. Installs the fake camera, opens
    `/pm-schedule/daily`, clicks «اسکن QR تجهیز», shows `qrPayloadOf(id)` and waits for the scan
    dialog to close.
  - `RecordPmWorkAfterScan(equipmentName: string, items: { activity: string; notes?: string;
    operatingHours?: string }[]): Task`. Scans, ticks each item, fills its fields, clicks «ثبت
    انجام» and waits for «بستن».
  - `SendPmSubmissionViaApi(equipmentName, activities: string[], submissionId: string): Task`
    (passive Givens; the id goes on the actor's notepad so «همان ثبت را دوباره می فرستد» can resend it).
  - `ThePmRecordableRows(equipmentName): Question<Promise<{ activity; dueDate; status }[]>>`. Reads
    the recording dialog.
- Consumes: `InstallTheFakeCamera`, `ShowTheCameraTheQrOf` (`screenplay/common/fake-camera.ts`).
  `qrPayloadOf` (`screenplay/quality-control/qc-api.ts`). From the QC task, if it is already built,
  `UseAPhoneScreen()` and the "in view" check (`screenplay/common/phone-screen.ts`). If not, create
  them here as that plan describes (375×812; bounding box in the viewport and `elementFromPoint`
  hits the element).

**Shared steps, not redefined:**
- «{actor} همان ثبت را دوباره می فرستد» (`quality-control/recording-qc-execution.steps.ts`).
  Generalise it so it resends whichever submission the actor last made, QC or PM (keep a note of
  the kind on the notepad).
- «دکمه اسکن QR تجهیز در دید او باشد» and «… با گوشی وارد سیستم شده باشد». If the QC task
  (`qc-scan-button-always-reachable`) is built, reuse its definitions and make the in-view check
  page-agnostic. If it is not, they are still pending in
  `step-definitions/quality-control/qc-scan-button-always-reachable.planned.steps.ts`. Then move
  «دکمه اسکن QR تجهیز در دید او باشد» out of that file into a real, page-agnostic definition here,
  and define «{actor} با گوشی وارد سیستم شده باشد», removing the literal «نیکروش با گوشی …»
  pending line from that file, so no step is ambiguous.

**New definitions** (UI unless noted):
- `{actor} بدون اسکن QR تجهیز {string} را در برنامه روزانه انتخاب می کند`
- `{maintenanceTask} در برنامه روزانه به او نشان داده شود`
- `امکان ثبت انجام کارهای تجهیز {string} به او داده شود` / `… داده نشود` (the daily list has no
  «ثبت انجام» for it, and after a scan the recording dialog is named by that equipment, or not)
- `{maintenanceTask} در فعالیت های نیازمند پیگیری باشد`
- `امکان ثبت انجام {maintenanceTask} در داشبورد مدیریتی فنی به او داده نشود`
- `{actor} QR تجهیز {string} را در برنامه روزانه اسکن می کند` and the Given
  `{actor} QR تجهیز {string} را در برنامه روزانه اسکن کرده باشد`
- `کارهای قابل ثبت {equipmentName} به صورت زیر باشد` (table compare on فعالیت/موعد/وضعیت)
- `{maintenanceTask} در کارهای قابل ثبت {equipmentName} نباشد`. The scenario text
  («تعویض روغن در کارهای قابل ثبت اکسترودر 1 نباشد») is unquoted. Check that no existing
  `{maintenanceTask} … نباشد` expression also matches it.
- `{actor} پس از اسکن QR تجهیز {string} انجام کارهای زیر را با هم ثبت می کند` (table; `-` = none)
- `{actor} پس از اسکن QR تجهیز {string} فقط انجام {string} را ثبت می کند`
- `{actor} پس از اسکن QR تجهیز {string} تلاش می کند بدون انتخاب هیچ کاری انجام کارها را ثبت کند`
- `به او گفته شود که دست کم یک کار باید انتخاب شود`
- `پس از آن فعالیت {string} در برنامه تجهیز {string} غیرفعال شده باشد` (API, as the planner, after
  the scan dialog has loaded its rows)
- `{actor} تلاش می کند انجام {string} و {string} {equipmentName} را با هم ثبت کند` (in the open
  recording dialog)
- `به او گفته شود که {string} ثبت شد و {string} ثبت نشد چون در برنامه {string} فعال نیست`
- `{actorName} انجام {string} و {string} {equipmentName} را پس از اسکن با هم ثبت کرده باشد اما نتیجه آن به او نرسیده باشد`
  (API group route, notepad keeps the submission)
- `{actorName} انجام {string} و {string} {equipmentName} را پس از اسکن با هم ثبت کرده باشد و فقط {string} ثبت شده باشد`
  (API: send a submission that holds only the first item under a new `submissionId`, and keep that
  id together with both items on the notepad, so the resend sends both under the same id. PM rows
  have no reactivation route, so "the second was refused" can't be produced by deactivating it.)
- `{int} سابقه انجام {maintenanceTask} ثبت شده باشد` (API read as the system admin)
- `اینکه {int} تجهیز با کار سررسیده در سیستم ثبت شده باشد` (API: N equipment, each with one
  activity first due today)
- `{actor} در برنامه روزانه تا انتهای فهرست تجهیزات پایین می رود`
- `{actor} میانبر اسکن QR تجهیز گروه فنی را در صفحه اصلی می زند` and `برنامه روزانه با دوربین اسکن
  باز به او نشان داده شود` (path `/pm-schedule/daily`, scan dialog present)

Before adding each one, grep `step-definitions/` for collisions, especially the unquoted
`{maintenanceTask}` and `{equipmentName}` expressions and the regex in `daily-pm-schedule.steps.ts`.

- [ ] **Step 1: Edit the three feature files as listed, delete the planned steps file, write the definitions and screenplay**
- [ ] **Step 2:** Run `make acceptance-tests/check-steps`. Expected: nothing undefined or ambiguous.
- [ ] **Step 3:** Run `make -C acceptance-tests run ACCEPTANCE_PATHS="specs/maintenance-management specs/home/role-based-home-page.feature"`.
  Expected: the new and changed scenarios FAIL (the features aren't built), and scenarios that
  record "how" through `RecordMaintenanceExecution.using` also fail until Task 3. Every other
  scenario passes.
- [ ] **Step 4:** Run `make -C acceptance-tests lint format typecheck`. Expected: clean.
- [ ] **Step 5: Commit** `test(pm-schedule): record PM work only after a QR scan`

### Task 2: Group recording route (backend, `backend-engineer`)

**Files:**
- Create: `backend/src/modules/maintenance/application/commands/record-maintenance-executions/`
  (`record-maintenance-executions.command.ts`, `.handler.ts`, `.handler.spec.ts`,
  `pm-item-recording-result.ts`)
- Modify: the maintenance execution entity/repository (`submissionId`, `ofSubmission(id)`, P2002 →
  `PmPlanItemAlreadyRecordedInSubmission`), the equipment controller (new route), the DTO
  `RecordMaintenanceExecutionsDto`, `maintenance-schemas.ts`, the Prisma schema with a migration
  `…_maintenance_execution_submission` (nullable `submission_id`, unique
  `(submission_id, pm_plan_item_id)`)
- Test: `backend/test/integration/` (extend the PM recording integration spec, or add
  `pm-group-recording.int-spec.ts`)
- Regenerate: `backend/docs/openapi.*` (`make lint-swagger` / `generate-swagger`), then
  `make sync-api-contract`
- Docs: add a section "Several items in one PM submission" to `backend/src/modules/maintenance/CLAUDE.md`
  and the route to its table.

**Interfaces:**
- Produces: the route and response exactly as in Global Constraints. `problemType`s are the ones
  the single route maps the same domain errors to, plus `pm-plan-item-not-found`.

- [ ] **Step 1: Write the failing tests**, unit (handler, against in-memory fakes) and integration:
  - `records each item with one shared instant and its own notes and hours`
  - `answers 400 on an empty list, a repeated planItemId or more than 200 items`
  - `returns refused for an inactive row and still records the others`
  - `refuses a plan item of another equipment` (`pm-plan-item-not-found`, nothing recorded)
  - `a resend reports the earlier records and records nothing new`
  - `a resend after a partial result records only what was refused`
  - `answers 409 pm-submission-mismatch when the submission was sent for another equipment or performer`
  - `two concurrent sendings of one submission make one record per item` (integration)
  - `answers 403 for roles outside PM_SCHEDULE_ROLES`
  - `writes one audit entry per recorded item and none mentions the submission id` (integration)
- [ ] **Step 2:** Run `make run-unit-tests` and `make run-integration-tests`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement the handler in the order of checks from the spec's "Group route"
  decision, the migration, the repository and the route.
- [ ] **Step 4:** Run both again, then `make lint-architecture lint-swagger lint-api-contract`. Expected: green.
- [ ] **Step 5: Commit** `feat(pm-executions): record several PM items of one equipment in one submission`

### Task 3: Scan-to-record on the daily list (frontend, `frontend-engineer`)

**Files:**
- Create: `frontend/src/app/features/pm-schedule/pm-scan-dialog.ts`, `pm-recording-dialog.ts`,
  `pm-submission-dialog.ts`, `pm-checklist.ts` (per-equipment pending submission state with its
  `submissionId`), each with its `.spec.ts`
- Modify: `frontend/src/app/features/pm-schedule/daily-pm-schedule-page.ts` (+ scss, spec). Make it
  view-only: no «ثبت انجام». Add the «اسکن QR تجهیز» button as a single button pinned on phones,
  `?scan=true`, re-read after recording, keep the opened equipment open.
- Modify: the PM schedule gateway in `frontend/src/app/core/maintenance/` to add
  `recordExecutions(equipmentId: string, body: { submissionId: string; items: { planItemId: string;
  notes?: string; operatingHours?: number }[] }): Observable<{ results: PmItemRecordingResult[] }>`
- Delete: `features/pm-schedule/record-execution-dialog.ts` and its spec, once unused. Keep
  `server-errors.ts` mappings that the new dialogs use.
- Modify: `frontend/a11y/accessibility.spec.ts`. Grade the recording dialog (fake camera, as for
  QC) and the daily list scrolled to the end at 375×812, in both schemes.
- Docs: `frontend/CLAUDE.md`, the PM schedule section.

**Interfaces:**
- Consumes: Task 2's route and response. `QrCameraScanner` and `equipmentIdInQrPayload` from
  `core/qc/`.
- Produces: accessible names the suite (Task 1) relies on. The scan dialog is a `role=dialog` named
  «اسکن QR تجهیز». The recording dialog is a `role=dialog` named exactly the equipment's name, with
  one `mat-checkbox` per row named «{activity} {dueDate}», the fields «توضیحات {activity}» and
  «ساعت کارکرد {activity}», and the buttons «ثبت انجام» and «پایان». The submission dialog lists
  per-item results and has «بستن».

- [ ] **Step 1: Write the failing tests**
  - page: `offers no «ثبت انجام» on the daily list`, `has exactly one «اسکن QR تجهیز» button`,
    `puts the scan button in the pinned scan bar`, `starts a scan from ?scan=true and drops the parameter`
  - scan → dialog: `opens the recording dialog with only the scanned equipment's rows`,
    `shows nothing-due for an equipment without rows`, `keeps the scan dialog open on a foreign code`
  - recording dialog: `refuses to send with nothing ticked` («دست کم یک کار باید انتخاب شود»),
    `sends notes and operating hours per ticked row only`,
    `refuses to send while a ticked row's operating hours are invalid`
  - checklist: `a rescan of the same equipment reopens its pending submission` (same `submissionId`,
    same ticks), `a new submission after a full answer gets a new submissionId`
  - submission dialog: `lists recorded and refused items with the reason`
- [ ] **Step 2:** Run `make run-unit-tests`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement, following `features/qc-inspection/` (`QcScanDialog`,
  `QcRecordingDialog`, `QcChecklist`, `QcSubmissionDialog`) for structure, focus return and
  pending-submission behaviour.
- [ ] **Step 4:** Run `make run-unit-tests`, the a11y audit and `make lint-styles`. Expected: green. Look at the
  daily list at 375px and at 1280px.
- [ ] **Step 5: Commit** `feat(pm-schedule): record PM work from a QR scan only`

### Task 4: Dashboard without recording, and the PM inspector's scan shortcut (frontend, `frontend-engineer`)

**Files:**
- Modify: `frontend/src/app/features/pm-dashboard/pm-follow-up-sheet.ts` (+ spec). Remove the
  «ثبت انجام» button, its dialog and the `recorded` output. Remove the page's handler for it in
  `pm-dashboard-page.ts` (+ spec).
- Modify: `frontend/src/app/core/identity/navigation.ts` (+ spec). Add a shortcut rule
  `SCAN_PM_EQUIPMENT_QR` (label «اسکن QR تجهیز», link `/pm-schedule/daily?scan=true`, primary).
  `SHORTCUTS[Role.pm_inspector] = [SCAN_PM_EQUIPMENT_QR, to('pm-schedule/daily')]`.
- Modify: `frontend/src/app/features/home/home-page.spec.ts`.

- [ ] **Step 1: Write the failing tests**: `offers no «ثبت انجام» in the follow-up table`. For the PM
  inspector, shortcuts are `['فنی: اسکن QR تجهیز', 'فنی: برنامه روزانه PM']`, «اسکن QR تجهیز» is
  primary and links to `/pm-schedule/daily?scan=true`. Every other role's shortcut list is unchanged
  (the existing specs stay green).
- [ ] **Step 2:** Run `make run-unit-tests`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `make run-unit-tests` and the a11y audit. Expected: green.
- [ ] **Step 5: Commit** `feat(pm-dashboard): no recording from the dashboard; PM inspector scans from home`

### Task 5: Definition of done (orchestrator)

- [ ] **Step 1:** Run `make -C acceptance-tests run ACCEPTANCE_PATHS="specs/maintenance-management specs/home/role-based-home-page.feature specs/quality-control"`.
  Expected: all pass (quality-control too, because «همان ثبت را دوباره می فرستد» was generalised).
- [ ] **Step 2:** Check that no `@planned` or `@task-pm-scan-only-recording` is left, that the
  replaced rule and example are gone, and that the planned steps file is deleted.
- [ ] **Step 3:** Run `make run-guardrails`. Expected: green (use `make fix-violations` and re-run if not).
- [ ] **Step 4:** Run the acceptance suite in full, since this touches shared steps and three areas, and put its link
  in the final report and the `feat` commit body.
