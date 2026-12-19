# PM recording only after a QR scan — design

Implementation plan: [the plan](../plans/2026-12-19-pm-scan-only-recording.md).

## Intent

Today anyone allowed to record PM work can mark it done from the office: from the daily list
(`/pm-schedule/daily`, «برنامه روزانه PM») or from the technical dashboard's «فعالیت های نیازمند
پیگیری» table (`/pm-dashboard`). So work that was never done can be marked done. The stakeholder
wants PM recording to work the way QC recording already does
([QC scan-only design](2026-11-24-qc-scan-only-recording-design.md)). Recording happens only after
scanning the equipment's QR sticker, which means standing at the machine. The stickers are the ones
already printed for QC (`CABLAN-EQ:<equipment uuid>`). No new sticker is needed.

## Goals

- Everyone allowed to record PM work today records only after a scan, and only for the scanned
  equipment. That is the PM inspector, the Technical Manager, the Factory Manager and the System
  Admin (`PM_SCHEDULE_ROLES`). Who may record does not change.
- The daily list becomes view-only. It gains a «اسکن QR تجهیز» button that, on a phone, stays pinned
  at the bottom of the screen however far the list scrolls.
- The technical dashboard's follow-up table loses its «ثبت انجام» button. «جزئیات» and «خروجی
  اکسل» stay.
- After a scan, a recording dialog lists only that equipment's **due** (سررسیده) and **overdue**
  (عقب افتاده) occurrences, exactly the daily list's rows for it. Something already recorded today
  is no longer listed. The operator ticks what they did. Each ticked row gets its own optional notes
  and optional operating hours, and they record them all at once.
- In a group recording each item is accepted or refused on its own. The operator is told which ones
  were recorded and, for each refusal, why.
- Sending the same recording again (the answer never arrived) creates no duplicate. A partly
  accepted recording that is sent again records only what is missing.
- The PM inspector's home page gets a primary shortcut «اسکن QR تجهیز», first in the «فنی» group,
  that opens the daily list with the camera already open.

## Non-goals

- No change to who may record, to how an occurrence becomes on time, late or missed, or to the
  operating-hours rules (zero or more, decimals allowed, optional).
- No early recording from the scan dialog: only due and overdue occurrences are offered. Today no
  screen offers early recording either. The daily list and the dashboard only offer due and overdue
  rows. The backend's existing rule for a recording made before the due date stays, still reachable
  through the single-record API.
- No «اسکن دستگاه بعدی» (scan next) button.
- No shortcut changes for any role other than the PM inspector.
- No server-side proof of the scan (see Approaches).

## Anti-goals

- A way to record PM work from any screen without a scan.
- A scan of one equipment that offers another equipment's work.
- A resend that doubles a record, which would make a missed occurrence look done twice and skew the
  dashboard.

## Constraints and known limits

- A damaged sticker or a broken camera means the work can't be recorded until it is fixed. There is
  no fallback. The stakeholder accepted this.
- A photo of a sticker scanned in the office defeats the rule. QC has the same limit, and the
  stakeholder accepted it.
- The rule is enforced by the app, as QC's is. The single-record route
  `POST /equipment/:id/pm-plan-items/:itemId/executions` stays, for the acceptance suite's API
  doors («… انجام … را ثبت می کند», «تلاش …») and for backend rules that are not about the screen.
- RTL, logical CSS, design tokens, the phone rules in [frontend CLAUDE.md](../../../frontend/CLAUDE.md).
- Records in use, the audit trail (ADR 0007, one audit entry per record) and the existing
  per-record domain rules (`Equipment.recordExecutionOf`) are untouched. The group route calls them
  once per item.

## Approaches

1. **Mirror QC's scan-only flow and multi-activity submission (chosen).** Front end: the daily list
   loses its record buttons and gains a scan button (pinned on phones). A recognised scan opens a
   recording dialog with the scanned equipment's due and overdue rows as a checklist (notes and
   operating hours per ticked row). A submission dialog reports per-item results, as QC's
   `QcSubmissionDialog` does. Back end: a new group route
   `POST /equipment/:id/pm-executions` with a client `submissionId`, recording each item through
   the existing `recordExecutionOf` in its own `save()`, with idempotency through a nullable
   `submission_id` on executions and a unique key on `(submission_id, pm_plan_item_id)`. It reuses
   a design already proven in production (issue #132), and the stakeholder asked for "exactly like
   QC".
2. **Front-end loop over the single-record route.** No backend change: the dialog posts one request
   per ticked row. *Trade-off:* a lost answer leaves the client unable to tell recorded from not
   recorded, so a resend doubles records. That breaks the agreed "no duplicate on resend" rule.
   Rejected.
3. **Server-side scan proof** (a signed scan token the API demands). *Trade-off:* real enforcement,
   but a new security mechanism nobody asked for, which QC also rejected. Since a photo of the
   sticker defeats a static QR anyway, it would add complexity without real proof. Out of scope.

## Technical decisions

- **Group route.** `POST /equipment/:id/pm-executions`, roles `PM_SCHEDULE_ROLES`, body
  `{ submissionId: uuid, items: { planItemId: uuid, notes?: string (≤ 2000, blank → none),
  operatingHours?: number ≥ 0 }[] }` with 1–200 items, each `planItemId` once. An empty list, a
  repeat or a malformed id gives 400 `validation-error` on `items`. Response **200**
  `{ results: { planItemId, activityName, outcome: 'recorded' | 'refused', executionId, dueDate,
  problemType }[] }`, in the order submitted. Same shape and order of checks as
  `RecordQcExecutionsHandler`: unknown equipment → 404; earlier records of this `submissionId` made
  for another equipment or performer → 409 `pm-submission-mismatch`; nothing recorded on either.
  Then, per item: already recorded in this submission → `recorded` with that execution (no new
  record, no event); an unknown plan item → `refused` (`pm-plan-item-not-found`); otherwise
  `Equipment.recordExecutionOf` → `recorded`, or `refused` with the problem type the single route
  already maps its domain error to (e.g. the inactive-row refusal). One `clock.now()` for the whole
  submission, so every record shares the instant.
- **Each item is its own `save()`**, not one unit of work, for the same reasons as QC: a refusal
  never undoes another item, and the duplicate recovery needs its own transaction.
- **Idempotency storage.** A Prisma migration adds a nullable `submission_id` to the PM execution
  table with a unique index on `(submission_id, pm_plan_item_id)`. NULLs don't collide, so every
  existing record and the single-record route are unaffected. It is additive and reversible, and
  no existing data is rewritten. A P2002 on save becomes `PmPlanItemAlreadyRecordedInSubmission`,
  and the handler re-reads the submission and reports the first sending's record. The submission id
  is in no event and no audit line.
- **What the scan dialog lists.** The scan resolves `CABLAN-EQ:<id>` with the existing
  `equipmentIdInQrPayload` (`frontend/src/app/core/qc/equipment-qr.ts`), then re-reads
  `GET /pm-schedule/daily` and keeps that equipment's rows. Those are exactly its due and overdue
  occurrences, without what was recorded today. No new read endpoint. If the code is not ours, the
  scan dialog says so and stays open, as QC's does. A recognised equipment with no rows says «برای
  این تجهیز کار سررسیده یا عقب افتاده ای نیست» and opens no recording dialog.
- **Front-end structure.** Reuse `QrCameraScanner` (`core/qc/qr-camera-scanner.ts`) and the payload
  parser. Add `PmScanDialog`, `PmRecordingDialog` (accessible name = the equipment's name, one
  `mat-checkbox` per row named by the activity and its due date, «توضیحات {activity}» and «ساعت
  کارکرد {activity}» fields for each ticked row, «ثبت انجام», footer «پایان»), and
  `PmSubmissionDialog` (per-item results, «بستن»), under `features/pm-schedule/`. The pending
  submission is kept per equipment on the page, as QC's `QcChecklist` is, so a rescan of the same
  equipment resumes it under the same `submissionId`. The old `RecordExecutionDialog` is removed
  once nothing opens it.
- **Daily list.** No «ثبت انجام» anywhere. Equipment rows still expand to show their activities
  (view only). The «اسکن QR تجهیز» filled button sits in the page header on wide screens and pins
  to the bottom of the scroller below 40rem of container. It is a single button, using the same
  technique as the QC page (task `qc-scan-button-always-reachable`). `?scan=true` starts a scan on
  arrival and then drops the parameter, as `/qc-inspection` does. After a recording, the list is
  read again and the opened equipment stays open.
- **Dashboard.** `PmFollowUpSheet` drops the «ثبت انجام» button, the dialog it opened and the
  `recorded` output. The read model's `recordable` field may stay (harmless) or go. Keep it unless
  removing it is free. The OpenAPI contract is regenerated if it changes.
- **Home shortcut.** `SHORTCUTS[Role.pm_inspector]` becomes
  `[SCAN_PM_EQUIPMENT_QR, to('pm-schedule/daily')]`, where the new rule links to
  `/pm-schedule/daily?scan=true`, labelled «اسکن QR تجهیز», marked primary.
- **Acceptance suite.** UI-voiced steps go through the scan with the existing fake camera
  (`screenplay/common/fake-camera.ts`). The scenarios that record "how" (with notes, without notes,
  with operating hours) through `RecordMaintenanceExecution.using` move from the daily list's old
  dialog to the scan flow. API-voiced steps stay on the single route, and the passive "sent but the
  answer never arrived" Givens call the group route directly. «دکمه اسکن QR تجهیز در دید او باشد»
  and «{actor} همان ثبت را دوباره می فرستد» already exist (QC), so they are generalised, not
  redefined. The same goes for «{actor} با گوشی وارد سیستم شده باشد» when the QC task built it
  first.

## Decided by the technical person

None.

## What is left to the builder

- The exact per-item problem types (beyond following the single route's mapping) and the copy of
  the results dialog, following QC's.
- Whether `recordable` leaves the dashboard read model.
- Order of the rows in the recording dialog: the daily list's (overdue first). Keep it.

## Scenarios

Planned in [recording-maintenance-execution.feature](../../../acceptance-tests/specs/maintenance-management/recording-maintenance-execution.feature),
[daily-pm-schedule.feature](../../../acceptance-tests/specs/maintenance-management/daily-pm-schedule.feature)
and [role-based-home-page.feature](../../../acceptance-tests/specs/home/role-based-home-page.feature),
tagged `@planned @task-pm-scan-only-recording`.

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/maintenance-management/recording-maintenance-execution.feature | rule | "انجام فعالیت PM فقط پس از اسکن QR تجهیز ثبت می شود" | new | - | - |
| acceptance-tests/specs/maintenance-management/recording-maintenance-execution.feature | rule | "پس از اسکن QR فقط کارهای سررسیده و عقب افتاده همان تجهیز برای ثبت نشان داده می شوند" | new | - | - |
| acceptance-tests/specs/maintenance-management/recording-maintenance-execution.feature | rule | "کارهایی که در یک نوبت انجام شده اند با هم ثبت می شوند و هر کدام توضیحات و ساعت کارکرد خود را دارند" | new | - | - |
| acceptance-tests/specs/maintenance-management/recording-maintenance-execution.feature | rule | "در ثبت گروهی هر کار جداگانه پذیرفته یا رد می شود و نتیجه هر کدام به ثبت کننده گفته می شود" | new | - | - |
| acceptance-tests/specs/maintenance-management/recording-maintenance-execution.feature | rule | "فرستادن دوباره همان ثبت گروهی سابقه تکراری نمی سازد" | new | - | - |
| acceptance-tests/specs/maintenance-management/daily-pm-schedule.feature | rule | "فعالیت های هر تجهیز با انتخاب آن تجهیز در برنامه روزانه برای مشاهده باز می شوند" | changed | - | "فعالیت های هر تجهیز با انتخاب آن تجهیز در برنامه روزانه باز می شوند و پس از ثبت انجام باز می مانند" |
| acceptance-tests/specs/maintenance-management/daily-pm-schedule.feature | rule | "دکمه اسکن QR تجهیز در برنامه روزانه همیشه در دید است" | new | - | - |
| acceptance-tests/specs/home/role-based-home-page.feature | rule | "میانبر اسکن QR تجهیز فنی، اسکن را مستقیماً در برنامه روزانه آغاز می کند" | new | - | - |
| acceptance-tests/specs/home/role-based-home-page.feature | scenario | "میانبرهای بازرس PM با اسکن QR تجهیز" | changed | "هر نقش دقیقاً میانبرهای تأیید شده خود را، گروه بندی شده بر اساس دسته بندی اصلی نرم افزار، در صفحه اصلی می بیند" | "میانبرهای بازرس PM" in rule "هر نقش دقیقاً میانبرهای تأیید شده خود را، گروه بندی شده بر اساس دسته بندی اصلی نرم افزار، در صفحه اصلی می بیند" |
