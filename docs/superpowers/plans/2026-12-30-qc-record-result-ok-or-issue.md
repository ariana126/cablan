# QC recording result («مشکلی نبود» / «ایراد داشت») Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every QC record made after a scan carries a result, `ok` or `issue`. An issue needs notes, an activity left on «بررسی نشد» gets no record, the records show the result, and old records read as `ok`.

**Architecture:** An additive `result` column on `qc_execution` (enum, default `ok`) and a `QcResult` value on the `QcExecution` aggregate. An optional `result` on both recording request bodies, defaulting to `ok`, and a required `result` on the history read model. In the frontend, a three-way toggle per activity in the recording dialog replaces the checkbox.

**Tech Stack:** NestJS + Prisma + Postgres (backend), Angular + Material (frontend), Cucumber + Serenity/JS (acceptance-tests).

**Spec:** [docs/superpowers/specs/2026-12-30-qc-record-result-ok-or-issue-design.md](../specs/2026-12-30-qc-record-result-ok-or-issue-design.md)

## Global Constraints

- Each task belongs to one project and is done by that project's agent (`qa-engineer`, `backend-engineer`, `frontend-engineer`), which reads its project's `CLAUDE.md` files and the nested ones of what it touches: `backend/src/modules/maintenance/CLAUDE.md`, `frontend/src/app/features/qc-executions/CLAUDE.md`, `frontend/src/app/features/qc-inspection/CLAUDE.md`, `acceptance-tests/screenplay/quality-control/CLAUDE.md`.
- The text of `.feature` files is agreed. Change none of it except what Task 1 lists.
- Result values on the wire: `'ok' | 'issue'`. Persian labels: `ok` → «مشکلی نبود», `issue` → «ایراد داشت». The default choice is «بررسی نشد», which is never sent.
- Request field `result`: **new**, optional, `'ok' | 'issue'`, default `'ok'`. It goes on `RecordQcExecutionDto` and on `QcActivityToRecordDto` (each item of `RecordQcExecutionsDto.activities`).
- `result: 'issue'` with `notes` absent or blank after trimming → 400 validation error on `notes` (`activities.<i>.notes` on the submission route). The whole request is refused, nothing is recorded, and there is no new problem type.
- Notes stay allowed with `ok` in the API. The frontend never sends notes for `ok`.
- Response field `result`: **new**, required, non-nullable `'ok' | 'issue'`, on each record of the QC execution history read model. No other read model changes.
- Storage: Postgres enum `QcExecutionResult` (`ok`, `issue`), column `qc_execution.result` `NOT NULL DEFAULT 'ok'`, Prisma field `result`. The default carries old rows; there is no data migration script.
- Frontend copy, exactly:
  - toggles «بررسی نشد», «مشکلی نبود», «ایراد داشت»
  - notes label «توضیحات {activity}»
  - error «برای ایراد، توضیحات لازم است.»
  - dialog subtitle «نتیجه هر فعالیتی را که بررسی کردید انتخاب کنید و ثبت کنید.»
  - history fact or column «نتیجه»
- PM recording is untouched. It shares QC's scanner and stylesheet, so a change to `qc-recording-dialog.scss` or the scan dialog must not change the PM dialogs.

## Review Focus

1. **Notes made only of spaces or newlines with «ایراد داشت».** These count as blank: the frontend refuses before sending, and the API answers 400. Tests: Task 2 (DTO validation and the domain invariant) and Task 4 (checklist).
2. **«ایراد داشت» with notes, then switching to «مشکلی نبود» and sending.** No notes are sent for that activity. Switching back shows an empty field. Test: Task 4.
3. **A send with no answer, a result change, then «ثبت انجام» again.** This is a new submission id, not a resend. Test: Task 4 (`QcChecklist.pendingSubmission`).
4. **A resend of the same submission with the same results.** It records nothing twice. The result plays no part in `wasSentAs`, so an unchanged resend stays safe. Test: Task 2 (handler: a resend returns the earlier records).
5. **Records that existed before the migration.** They read as `ok` in the history API and on screen, with their notes intact. Test: Task 2 (repository round trip of a row inserted without `result`).

---

### Task 1: Acceptance automation for the agreed scenarios (qa-engineer, red)

**Files:**
- Modify: `acceptance-tests/specs/quality-control/recording-qc-execution.feature`
  - Remove the tags `@planned @task-qc-record-result-ok-or-issue` from the three blocks.
  - Delete the scenario «ثبت انجام همراه با توضیحات».
  - Delete the scenario «ثبت دو فعالیت در یک نوبت با شماره ردیابی مشترک» in the rule «فعالیت هایی که در یک نوبت انجام شده اند با یک شماره ردیابی ثبت می شوند و هر کدام سابقه جدای خود را می گیرند».
- Delete (write empty): `acceptance-tests/step-definitions/quality-control/qc-record-result-ok-or-issue.planned.steps.ts`
- Modify: `acceptance-tests/step-definitions/quality-control/recording-qc-execution.steps.ts`
  - Add the real step definitions with parameters. Group them under the new rule's comment, like the file's other rules.
  - Remove «… و توضیحات {string} ثبت می کند» and «توضیحات آخرین سابقه انجام …» if no scenario uses them any more.
- Modify: `acceptance-tests/screenplay/quality-control/qc-execution.ts`: `RecordQcExecution.viaApiUsing` options gain `result?: 'ok' | 'issue'`. Add a question for the latest record's result and notes, and a precondition for an old-style record.
- Modify: `acceptance-tests/screenplay/quality-control/qc-submission.ts`: `chosenActivitiesFrom` reads the «نتیجه» column. `RecordQcExecutionsTogether.using` chooses results in the dialog instead of ticking.
- Modify: `acceptance-tests/screenplay/ui/qc-inspection-page.ts`: locate the toggle group per activity, its toggles and the notes field with its `mat-error`.
- Modify: wherever `EnsureTheQcRecordsOfEquipmentAre` lives (`screenplay/quality-control/`): compare the «نتیجه» column when the table has one.

**Interfaces:**
- Consumes: the contract in Global Constraints. The frontend markup comes from Task 4:
  - one `mat-button-toggle-group` per activity row, its accessible name exactly the activity's name
  - toggles named exactly «بررسی نشد», «مشکلی نبود», «ایراد داشت»
  - a textarea labelled «توضیحات {activity}», present only under «ایراد داشت»
  - its error «برای ایراد، توضیحات لازم است.» in the field's `mat-error`
- Produces: `chosenActivitiesFrom(rows)` returns `{ activityName: string; result: 'ok' | 'issue'; notes?: string }[]`. A row without «نتیجه» is `'ok'`. A `-` in «توضیحات» means no notes.

- [ ] **Step 1: Make the scenarios live.** Edit the feature file as listed under Files. Run `make acceptance-tests/check-steps`. Expected: no parse error, and the steps listed in Steps 2–5 are undefined until written.
- [ ] **Step 2: API steps.**
  - «{actor} انجام {string} روی {string} را با نتیجه {string} و شماره ردیابی {string} و توضیحات {string} ثبت می کند» records through `RecordQcExecution.viaApiUsing` with `result` mapped from the Persian label.
  - «نتیجه آخرین سابقه انجام {string} روی {string} {string} و توضیحات آن {string} باشد» reads the history as the system admin.
- [ ] **Step 3: Old-record precondition.** «اینکه پیش از امکان ثبت نتیجه، انجام {string} روی {string} در {string} ساعت {string} با توضیحات {string} ثبت شده باشد» records through the single-activity API route **without** `result`, at that Tehran time, by the QC inspector, with those notes. Then write:
  - «{actor} سوابق انجام QC تجهیز {string} را مشاهده می کند» (reads the equipment's history over the API and keeps the record)
  - «نتیجه آن سابقه {string} و توضیحات آن {string} باشد».
- [ ] **Step 4: Browser steps.**
  - «{actor} {string} را برای {string} روی {string} انتخاب می کند»: scan, then choose the toggle.
  - «امکان نوشتن توضیحات برای {string} به او داده نشود»: no textarea labelled «توضیحات {activity}».
  - «{actor} {string} را برای {string} روی {string} انتخاب و {string} را بررسی نشده رها کرده و با شماره ردیابی {string} ثبت می کند»: choose the one toggle, leave the other on «بررسی نشد», and send.
  - «{actor} تلاش می کند انجام فعالیت های زیر روی {string} را با شماره ردیابی {string} با هم ثبت کند»: the browser, choosing each row's result and notes and pressing «ثبت انجام».
  - «به او گفته شود که برای ایراد {string} توضیحات لازم است»: the error under that activity's notes field, and no submission dialog open.
- [ ] **Step 5: Existing browser recording.**
  - `RecordQcExecutionsTogether.using` chooses each row's result: «مشکلی نبود» when the row has no «نتیجه».
  - It writes notes only for «ایراد داشت».
  - `EnsureTheQcRecordsOfEquipmentAre` checks «نتیجه» when present.
- [ ] **Step 6: Verify red.** Run `make acceptance-tests/check-steps` (expected: all steps defined, none ambiguous), then `make acceptance-tests/lint`, or the project's lint target named in its `CLAUDE.md`. Running `specs/quality-control/recording-qc-execution.feature` against the current stack fails on the new scenarios only, for want of `result` and the toggles.
- [ ] **Step 7: Commit.** Commit as `test(qc): agreed scenarios for a QC record's result`.

### Task 2: Backend: result on QC records (backend-engineer)

**Files:**
- Modify: `backend/prisma/schema/maintenance.prisma` (enum `QcExecutionResult`, field `result QcExecutionResult @default(ok)` on `QcExecution`). Create the migration with `npx prisma migrate dev --create-only --name qc_execution_result` in `make sh`, read it, then apply it.
- Create: `backend/src/modules/maintenance/domain/value/qc-result.ts` with `export type QcResult = 'ok' | 'issue'` and `export const QC_RESULTS: readonly QcResult[] = ['ok', 'issue']`.
- Create: `backend/src/modules/maintenance/domain/exceptions/qc-issue-notes-required.exception.ts`.
- Modify:
  - `domain/qc-execution.aggregate.ts`: add `QcExecutionReport.result`, `result()`, and the invariant in `record()`.
  - `domain/events/qc-execution-recorded.event.ts`: add `result`, plus its audit line if it names the notes.
  - `domain/equipment.aggregate.ts`: pass the report through unchanged.
  - The commands `record-qc-execution.command.ts` and `record-qc-executions.command.ts` (`QcActivityToRecord.result: QcResult`), and their handlers.
  - `infrastructure/http/controllers/qc-equipment/dto/qc-equipment.dto.ts` and `qc-equipment.controller.ts`: map `body.result ?? 'ok'`.
  - `infrastructure/persistence/qc-execution.repository.ts` and `qc-execution.reader.ts`.
  - `application/queries/get-qc-execution-history/qc-execution-history.read-model.ts` and its handler.
  - `application/support/in-memory-qc-execution-reader.ts`.
  - `infrastructure/http/qc-schemas.ts`: add `result` to the history record schema, and to the request schemas if they are hand-written.
- Test: beside each changed unit, following the module's existing specs, plus an integration test of the repository round trip.

**Interfaces:**
- Consumes: nothing from earlier tasks.
- Produces: the contract in Global Constraints, through the OpenAPI spec that `make generate-swagger` regenerates.

- [ ] **Step 1: Failing domain tests** in the aggregate's spec:
  - `QcExecution.record({..., result: 'issue', notes: '  \n '})` throws `QcIssueNotesRequired`.
  - `result: 'issue', notes: ' خراش '` records `notes() === 'خراش'` and `result() === 'issue'`.
  - `result: 'ok', notes: 'x'` keeps the notes.
  - `QcExecutionRecorded` carries `result`.
- [ ] **Step 2: Failing DTO and handler tests.**
  - A `RecordQcExecutionsDto` whose item has `result: 'issue'` and blank `notes` fails validation on `activities.0.notes`.
  - `result: 'bad'` fails validation on `result`.
  - A missing `result` passes.
  - `RecordQcExecutionsHandler` records each item's result, and a resend of the same submission returns the earlier records, whatever results it carries (Review Focus 4).
- [ ] **Step 3: Failing integration test.** A `qc_execution` row inserted by raw SQL without `result` reads back from the repository and the history reader as `result: 'ok'` with its notes (Review Focus 5).
- [ ] **Step 4: Run them.** Use the module's test target from `backend/CLAUDE.md`. Expected: FAIL.
- [ ] **Step 5: Implement.** Write the schema and migration, then `QcResult`, the invariant, the DTOs (`@IsOptional() @IsIn(QC_RESULTS)` on `result`, plus a conditional non-blank check on `notes` for `issue`), the commands, the controller mapping, persistence, the reader and the history read model.
- [ ] **Step 6: Run the tests.** Expected: PASS. Then run `make generate-swagger` and the backend's light checks from `backend/CLAUDE.md`.
- [ ] **Step 7: Module notes.** Update `backend/src/modules/maintenance/CLAUDE.md` only with a fact a session couldn't learn from the code: notes stay allowed with `ok` on purpose, so old-style records can still be made through the API.
- [ ] **Step 8: Commit.** Commit as `feat(qc): a QC record's result, ok or issue`.

### Task 3: Sync the API contract (main session)

- [ ] **Step 1: Sync.** Run `make sync-api-contract`. Expected: the frontend's copy of the spec gains `result` on both request item types and on the history record.
- [ ] **Step 2: Commit.** Commit as `chore(api): sync contract for QC result`.

### Task 4: Frontend: three-way choice and result in the records (frontend-engineer)

**Files:**
- Modify: `frontend/src/app/core/qc/qc-inspections-gateway.ts`: `QcActivityToRecord` gains `result: QcResult`, where `export type QcResult = 'ok' | 'issue'`, exported from `core/qc/`.
- Modify: `frontend/src/app/features/qc-inspection/qc-checklist.ts`:
  - Replace the tick map with a choice map `activityId → { result: QcResult; notes: string }`, absent meaning «بررسی نشد».
  - `choose(activityId: string, choice: QcResult | null): void` drops the notes on any change away from `issue`.
  - `choiceOf(activityId): QcResult | null`.
  - `writeNotes` acts only on `issue`.
  - `chosenAmong(offered): QcActivityToRecord[]` replaces `tickedAmong`, with notes `''` for `ok`.
  - `blankIssuesAmong(offered): string[]`.
  - `pendingSubmission` compares results too.
- Modify: `qc-equipment-checklist.ts` / `.scss`:
  - Replace the checkbox with a `mat-button-toggle-group` named by the activity.
  - Show the notes field only for `issue`, `required`, with its `mat-error`.
  - `record()` refuses with nothing sent when `blankIssuesAmong` is non-empty, and marks those fields as touched.
- Modify: `qc-recording-dialog.ts`: the subtitle.
- Modify: `qc-submission-dialog.ts`: send `result` per activity.
- Modify: `frontend/src/app/features/qc-executions/qc-execution-history.ts` and `qc-execution-details-dialog.ts`: show «نتیجه» with the Persian label.
- Test: the specs beside each changed file.

**Interfaces:**
- Consumes: the synced contract (Task 3).
- Produces: the markup Task 1 relies on (see Task 1's Interfaces).

- [ ] **Step 1: Failing `qc-checklist.spec.ts` tests.**
  - `choose(a, 'issue'); writeNotes(a, 'x'); choose(a, 'ok')` → `chosenAmong([a])` equals `[{ activityId: a, result: 'ok', notes: '' }]`, and `choose(a, 'issue')` then gives notes `''` (Review Focus 2).
  - `choose(a, 'issue'); writeNotes(a, ' \n')` → `blankIssuesAmong([a])` equals `[a]`.
  - With a submission held for `[{a, ok}]`, `choose(a, 'issue')` makes `pendingSubmission([a])` `undefined` (Review Focus 3).
  - `choose(a, null)` removes `a` from `chosenAmong`.
- [ ] **Step 2: Failing component specs.**
  - In `qc-equipment-checklist.spec.ts`, each row has a toggle group named by its activity, with exactly the toggles «بررسی نشد», «مشکلی نبود», «ایراد داشت», and «بررسی نشد» pressed at first.
  - No textarea shows under «مشکلی نبود».
  - Under «ایراد داشت» a textarea «توضیحات {activity}» shows.
  - «ثبت انجام» with that textarea blank opens no dialog and shows «برای ایراد، توضیحات لازم است.» under it.
  - With everything on «بررسی نشد» it still shows «دست کم یک فعالیت باید انتخاب شود.».
  - In `qc-submission-dialog.spec.ts`, the request carries `result` per activity and no notes for `ok`.
  - In the history and details specs, «نتیجه» reads «ایراد داشت» for `issue` and «مشکلی نبود» for `ok`.
- [ ] **Step 3: Run them.** Use the frontend's unit-test target from `frontend/CLAUDE.md`. Expected: FAIL.
- [ ] **Step 4: Implement.** Make the changes listed under Files. At 360 px the three toggles fit one row without horizontal scroll, using design tokens only and logical CSS properties.
- [ ] **Step 5: Run the tests and checks.** Run the tests and the frontend's light checks (lint, `lint-styles`). Expected: PASS.
- [ ] **Step 6: Feature notes.** Update `frontend/src/app/features/qc-executions/CLAUDE.md` ("Recording after a scan") where its words say "ticks": the pending submission is reused only for the same results and notes. Update `qc-inspection/CLAUDE.md` only if its markup notes change.
- [ ] **Step 7: Commit.** Commit as `feat(qc-inspection): choose «مشکلی نبود» or «ایراد داشت» per activity`.

### Task 5: Whole-branch verification (main session)

- [ ] **Step 1: Review.** After the whole-branch review, run `make run-guardrails`. Expected: all green.
- [ ] **Step 2: Acceptance.** Run the acceptance suite in full, or as a scoped CI run whose areas cover `make acceptance-scope`'s floor plus `quality-control` (reason: the recording dialog's markup changed). Expected: green, including the tagged scenarios of `recording-qc-execution.feature` and the rest of `specs/quality-control/`.
- [ ] **Step 3: Run record.** Write the run record as root `CLAUDE.md` says.
