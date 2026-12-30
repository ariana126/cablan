# QC recording: each checked activity is «مشکلی نبود» or «ایراد داشت»

Plan: [2026-12-30-qc-record-result-ok-or-issue.md](../plans/2026-12-30-qc-record-result-ok-or-issue.md).
Agreed scenarios: [recording-qc-execution.feature](../../../acceptance-tests/specs/quality-control/recording-qc-execution.feature)
(tag `@task-qc-record-result-ok-or-issue`).

Builds on [2026-11-24-qc-scan-only-recording-design.md](2026-11-24-qc-scan-only-recording-design.md) and
[2026-11-16-production-qc-design.md](2026-11-16-production-qc-design.md).

## Intent and why

After scanning an equipment's QR on «بازرسی حین تولید», the line inspector today ticks the activities they did,
and may write optional notes beside each ticked one. A record therefore says only "done". Nobody can tell an
activity that was fine from one where a problem was found, and a problem may be recorded with no description.

The business wants every checked activity to carry a clear result, and every problem to be described. This
task is the first of two: a later task (`qc-dashboard-reported-issues`) lists the reported issues for the
inspection manager on «پایش بازرسی حین تولید». This task only records the result and shows it in the records.

## What the inspector sees and does

In the recording dialog that a scan opens, each activity row has a three-way choice instead of a checkbox:

| Choice | Meaning | Recorded | Notes field |
| --- | --- | --- | --- |
| «بررسی نشد» (default) | not checked this time | nothing | not shown |
| «مشکلی نبود» | checked, fine | a record with result `ok` | not shown |
| «ایراد داشت» | checked, problem found | a record with result `issue` | shown, required |

- «ثبت انجام» with every activity on «بررسی نشد» keeps today's message «دست کم یک فعالیت باید انتخاب شود.»
  and opens nothing.
- «ثبت انجام» while any activity is «ایراد داشت» with blank notes (whitespace counts as blank) opens nothing
  and records **nothing at all**, not even the «مشکلی نبود» activities. The notes field of each such activity
  shows the error «برای ایراد، توضیحات لازم است.» (the scenario's «برای ایراد "بازرسی ظاهری" توضیحات لازم است»
  is this error, under that activity's field, which is labelled with the activity's name).
- Changing an activity from «ایراد داشت» to another choice drops its notes, as unticking does today.
- Everything else of recording is unchanged: scan-only, one tracking number per submission, the submission
  dialog, per-activity acceptance or refusal, safe resend under the same submission id.

In the records of QC executions (the equipment's history table and the record's details dialog), each record
shows its result, «مشکلی نبود» or «ایراد داشت», beside its notes.

Every record made before this change counts as «مشکلی نبود», and keeps its notes. Nothing is guessed from old
notes text: the stakeholder chose this explicitly.

## Goals, non-goals, anti-goals

- Goals: a result on every new record; notes mandatory for an issue; the result visible in the records; old
  records read as «مشکلی نبود».
- Non-goals: the issues list on the dashboard (next task); following up an issue («رسیدگی شد»); any change to
  PM recording, which shares QC's scanner and stylesheet but not its checklist.
- Anti-goals: an issue recorded without a description; a record for an activity left on «بررسی نشد»; an old
  record shown as an issue; losing any old notes.

## Constraints

- The acceptance suite reaches the product only through the API and the browser (root `CLAUDE.md`, "The
  dependency runs one way"). The scenario «سابقه ای که پیش از امکان ثبت نتیجه ثبت شده …» needs a record that
  looks like an old one (result «مشکلی نبود», with notes), so the API must still be able to create one.
- Who may view the records is unchanged: the inspection manager, the factory manager and the System Admin, not the
  line inspector (`qc-execution-history.feature`). So in that same scenario the inspection manager, مصطفی, views
  the records. The business agreed to this wording while the task was being built; it first named نیکروش, against
  the older rule.
- Records in use: the result is a plain attribute of `QcExecution`; it references nothing, so the records-in-use
  rule is untouched.
- The single-record route and the submission route both stay.

## Approaches

1. **A `result` column on `qc_execution`, `ok | issue`, defaulting to `ok` (chosen).** One additive migration;
   every existing row becomes `ok` by the default, which is exactly the agreed reading. Reads and the next
   task's filter are a plain column. Undoing it is dropping the column.
2. **Derive the result from the notes** (an issue is a record with notes). No migration, but it contradicts the
   agreement: old notes such as «قطر در حد مجاز» would become issues, and an «مشکلی نبود» can never be told
   from an old record with notes. Rejected.
3. **A separate `qc_issue` table** holding the issue's description, linked to its record. It would prepare for
   follow-up, which the stakeholder explicitly left out for now, and it splits one fact over two aggregates.
   Rejected as speculative; a later follow-up feature can still add its own aggregate keyed by the record id.

## Technical decisions

- **Storage.** New Postgres enum `QcExecutionResult` (`ok`, `issue`) and column
  `qc_execution.result QcExecutionResult NOT NULL DEFAULT 'ok'`, Prisma field `result` mapped to `result`.
  The default is what migrates existing rows; no data migration script.
- **Domain.** A value `QcResult` (`'ok' | 'issue'`) in `domain/value/`. `QcExecutionReport` gains
  `result: QcResult`. `QcExecution.record()` keeps trimming notes and enforces the invariant *an issue has
  non-blank notes* by throwing a domain exception `QcIssueNotesRequired` (the DTO validation below makes it
  unreachable over HTTP; it guards other callers). `QcExecution.result()` exposes it.
- **Notes on an `ok` record stay allowed in the API.** The rule "no notes when nothing was wrong" is the
  screen's: the field isn't offered. Keeping the API permissive is what lets the acceptance precondition create
  an old-style record (result `ok` with notes) through the API, and old records have exactly that shape. The
  frontend never sends notes for `ok`.
- **Contract (requests).** `result` is **new**, optional, `'ok' | 'issue'`, default `'ok'` when absent, on
  `RecordQcExecutionDto` and on each item of `RecordQcExecutionsDto.activities` (`QcActivityToRecordDto`).
  Optional so that every existing caller and acceptance precondition keeps meaning "a record as before".
  When `result` is `'issue'`, `notes` must be present and non-blank after trimming, else a **400 validation
  error** on `notes` (`activities.<i>.notes` for the submission route), and for the submission route **the whole
  sending is refused**: nothing recorded. This is ordinary request validation (`ValidationErrorSchema`), no new
  problem type.
- **Contract (responses).** `result` is **new**, required, non-nullable `'ok' | 'issue'` on each record of the
  QC execution history read model (`qc-execution-history.read-model.ts`, its schema in `qc-schemas.ts`). Other
  read models are unchanged in this task.
- **Event and audit.** `QcExecutionRecorded` carries the result, and its audit line names it where it names
  the notes today. No new audit record type or action, so no new frontend label.
- **Frontend state.** `QcChecklist` holds, per activity, its choice and notes instead of a tick: absent means
  «بررسی نشد». The pending-submission comparison includes the result, so a changed result is a new submission,
  as changed notes are today. `QcActivityToRecord` in `core/qc/qc-inspections-gateway.ts` gains `result`.
- **Frontend controls.** The choice is a `mat-button-toggle-group` per activity (already used on
  `/qc-executions`), named by the activity, with the three toggles named exactly «بررسی نشد», «مشکلی نبود»,
  «ایراد داشت». The notes field appears only under «ایراد داشت», labelled «توضیحات {activity}», required. The
  dialog's subtitle becomes «نتیجه هر فعالیتی را که بررسی کردید انتخاب کنید و ثبت کنید.» The blank-notes
  refusal is shown under each offending field (`mat-error`), not in a banner, and nothing is sent.
- **Acceptance automation.** The browser recording (`RecordQcExecutionsTogether.using`) chooses results instead
  of ticking. A table row with a «نتیجه» column chooses that result, and without one (existing scenarios)
  chooses «مشکلی نبود»; a row's notes are written only for «ایراد داشت». The scenario «ایراد بدون توضیحات ثبت
  نمی شود» runs in the browser, because the refusal it pins is the dialog's. «… را با نتیجه … ثبت می کند» and the
  old-record precondition go through the API. `EnsureTheQcRecordsOfEquipmentAre` compares a «نتیجه» column when
  the table has one.

## Decided by the technical person

None.

## What's left to the builder

- Names of private helpers, test files and the exact migration name.
- Whether the details dialog shows the result as its own fact row or beside the notes, so long as it reads
  «نتیجه» → «مشکلی نبود» / «ایراد داشت».
- Styling of the toggle group within the design tokens; at 360 px the three toggles must fit one row without
  horizontal scrolling.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/quality-control/recording-qc-execution.feature | scenario | "ثبت ایراد همراه با توضیحات" | changed | - | "ثبت انجام همراه با توضیحات" |
| acceptance-tests/specs/quality-control/recording-qc-execution.feature | scenario | "ثبت دو فعالیت با نتیجه های مختلف در یک نوبت با شماره ردیابی مشترک" | changed | "فعالیت هایی که در یک نوبت انجام شده اند با یک شماره ردیابی ثبت می شوند و هر کدام سابقه جدای خود را می گیرند" | "ثبت دو فعالیت در یک نوبت با شماره ردیابی مشترک" in rule "فعالیت هایی که در یک نوبت انجام شده اند با یک شماره ردیابی ثبت می شوند و هر کدام سابقه جدای خود را می گیرند" |
| acceptance-tests/specs/quality-control/recording-qc-execution.feature | rule | "هر فعالیت بررسی شده یا مشکلی نبود یا ایراد داشت، و فقط ایراد توضیحات دارد که اجباری است" | new | - | - |
