# Finance area 1: pro-forma status — plan

Design: `docs/superpowers/specs/2026-12-20-finance-proforma-status-design.md` (approved, `900472b`).
Shaped like area 0's plan; built through `/develop-feature`, orchestrated, each project by its own agent.

## Task 1 — Gherkin and pinned contract (me; you and Sina approve)
- Write `acceptance-tests/specs/finance/proforma-status.feature` (Persian): the moves and refused moves, reasons, approval-date bounds (today/earlier, not before the pro-forma, not after validity), expired refused, history, the four flags, the «باز» default filter, the three roles.
- Add the audit rule: finance entries appear for the CEO, not the Factory Manager (in the audit-logging feature).
- Decide whether `viewing-proformas.feature`'s exact table gains the status and flag columns.
- Pin the HTTP contract in the plan file: list item gains `status` and `flags`; `GET /finance/proformas/:reference` with `approvalDate` and `history`; one `POST` per move carrying `expectedStatus`, `reason` / `approvalDate`; the 409 codes and Persian details.
- Checkpoint: Sina settles the scenarios (all three roles may do everything, validity's own day still valid, expiry flags only while open). Nothing is built before this.

## Task 2 — QA automates the new scenarios (qa-engineer, parallel with 3)
- Seeds pro-formas through the existing testing endpoint, sets "today" through `testing/clock`.

## Task 3 — Backend domain and application (backend-engineer; checkpoint)
- `ProformaStatus` aggregate keyed by Nosa reference: status, approval date, status before void/close, moves; one domain event per move.
- Commands per move, list and one-pro-forma queries, flags computed from the clock in Tehran time.

## Task 4 — Backend infrastructure (backend-engineer)
- Prisma migration (`make migrate`), repository, controllers, exception mapping.
- One-pro-forma read in the Nosa adapter and the in-memory source.
- audit-logging subscribes to the new events (dependency-cruiser carve-out, Persian rendering); finance record types filtered out for the Factory Manager.
- `make generate-swagger`.

## Task 5 — Frontend (frontend-engineer, after `make sync-api-contract`)
- List: status column, flag chips, status filter (default «باز»), amount column labelled «ریال».
- Routed pro-forma page: facts, flags with their Nosa fix, allowed moves as dialogs, history; refusals in the open dialog; Jalali dates.

## Task 6 — Guardrails, review, docs, commit (me)
- `make fix-violations`, then the wip-branch CI run (full, or scoped if `make acceptance-scope` allows), review step, finance CLAUDE.md files.
- Update the big-picture design's §9 (area 1 done, staging env path now `/home/cablan-deploy/cablan-staging.env`).

## Task 7 — By hand on staging (me + you)
- The one-pro-forma Nosa read against the real server; check whether Nosa has a shared «متفرقه» customer account.

Review focus: a move on a pro-forma that has left Nosa, two people moving the same one at once, an approval date after validity while today is earlier, reopening a void that was voided from approved (comes back approved with its date), and the Factory Manager's audit log after a finance move.

## Building the agreed scenarios

The scenarios were agreed with the stakeholder on the task card and are already in the repository, tagged `@planned @task-finance-proforma-status` (see the spec's "Scenarios" table). Task 1's Gherkin writing and its checkpoint are therefore done: Task 1 is left with pinning the HTTP contract. `viewing-proformas.feature` stays as it is. Nothing is replaced or removed.

### Task S1 — Finance feature goes live (qa-engineer, with Tasks 3–5)
- `acceptance-tests/specs/finance/proforma-status.feature`: remove `@planned @task-finance-proforma-status` from the feature line once the backend and frontend make its scenarios pass.
- Replace the pending definitions in `acceptance-tests/step-definitions/finance/finance-proforma-status.planned.steps.ts` with real ones in `acceptance-tests/step-definitions/finance/proforma-status.steps.ts`, generalised with parameters (`{actor}`, `{string}`) so each pending literal is covered by one real step, then delete the `.planned.steps.ts` file. No step may end up defined twice.
- Reuse what exists: the finance background and «لیست پیش‌فاکتورها را مشاهده می کند» (`finance/viewing-proformas.steps.ts`), «امروز … باشد» (`maintenance-management/common.steps.ts`, through `testing/clock`), «اکنون … ساعت … باشد», «… وارد سیستم شده باشد» and «پیغام خطای عدم دسترسی نشان داده شود» (`common.steps.ts`).
- Preconditions («… تأیید شده باشد», «… باطل/مختومه شده باشد», «… برگردانده باشد») go through the API as a finance role; the `When` moves and the pro-forma page («… را مشاهده می کند», allowed moves, flags, history) through the UI where the scenario shows how the user does it, as in `acceptance-tests/CLAUDE.md`.
- The concurrent-move scenario: both actors read the pro-forma (its status) before کریمی steps back; فرهادی's void then carries the status they saw and gets the 409.

### Task S2 — Audit-log rule goes live (qa-engineer, after Task 4's audit subscription)
- `acceptance-tests/specs/audit-logging/viewing-audit-log.feature`: remove `@planned @task-finance-proforma-status` from the rule «تغییر وضعیت پیش‌فاکتورها در گزارش رویدادها ثبت می شود و فقط مدیر سیستم آن را می بیند».
- Its pending steps (in the same `.planned.steps.ts`) get real definitions: seeding one pro-forma in Nosa with number, date and customer; a finance move as a precondition; «آخرین رویداد، رویداد … توسط … با نوع رکورد … باشد»; «هیچ رویدادی با نوع رکورد … در آن نباشد». Reuse the existing audit-log list and details steps.

### Task S3 — Done check
- No `@task-finance-proforma-status` tag and no `finance-proforma-status.planned.steps.ts` remain; the full or scoped acceptance run is green (Task 6).

## Pinned contract (Task 1, settled when the build started, 2026-12-20)

All under `/api`, roles `FINANCE_ROLES` (System Admin, sales accountant, sales manager); every other role 403.
Dates cross HTTP as ISO `YYYY-MM-DD`, instants as ISO 8601. "Today" is the framework clock's date in Asia/Tehran.

**Values**
- `status`: `awaiting` | `approved` | `void` | `closed`.
- `flags` (ordered as listed): `expires-soon` | `expired` | `no-validity-date` | `no-detail-code`. The two expiry
  flags only for `awaiting`/`approved`; `expires-soon` when `validUntil − 3 days ≤ today ≤ validUntil`; `expired` when `today > validUntil`.
- `move`: `approve` | `step-back` | `void` | `close` | `reopen`.

**`GET /finance/proformas`** — unchanged scope and order (series 20, from the start date, newest first), **all
statuses**; filtering by status is the frontend's (default «باز» = awaiting + approved). Each item gains:
`status`, `approvalDate: string | null`, `flags: string[]`.

**`GET /finance/proformas/:reference`** — 200 `ProformaDetailView`: every list-item field, plus
`allowedMoves: move[]` (in the order above) and `history: ProformaMoveView[]`, newest first:
`{ move, fromStatus, toStatus, by: string /* the user's name */, at: string /* instant */, reason: string | null, approvalDate: string | null }`.
404 `proforma-not-found` when the reference is not in the sales data now (series 20, on/after the start date).

**Moves** — each `POST`, answers **204** (the client then re-reads the pro-forma):
| Route | Body |
|---|---|
| `POST /finance/proformas/:reference/approval` | `{ expectedStatus, approvalDate?: 'YYYY-MM-DD' }` (absent = today) |
| `POST /finance/proformas/:reference/step-back` | `{ expectedStatus, reason }` |
| `POST /finance/proformas/:reference/voiding` | `{ expectedStatus, reason }` |
| `POST /finance/proformas/:reference/closure` | `{ expectedStatus, reason }` |
| `POST /finance/proformas/:reference/reopening` | `{ expectedStatus, reason }` |

`expectedStatus` (required) is the status the user saw. `reason` is trimmed, 1–500 characters.
Checks, in this order:
1. 404 `proforma-not-found` — not in the sales data.
2. 409 `proforma-status-changed` — `expectedStatus` ≠ current status (someone else moved it); detail «وضعیت این پیش‌فاکتور در این فاصله توسط کاربر دیگری تغییر کرده است. صفحه را دوباره بارگذاری کنید.»
3. 409 `proforma-move-not-allowed` — the move isn't allowed from the current status; detail «این تغییر وضعیت در وضعیت فعلی پیش‌فاکتور مجاز نیست.»
4. 400 `proforma-move-reason-required` — reason missing or blank (every move but approve); detail «دلیل را بنویسید.»
5. approve only: 400 `approval-date-in-future` «تاریخ تأیید نمی تواند بعد از امروز باشد.»; 400 `approval-date-before-proforma` «تاریخ تأیید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.»; 409 `proforma-expired` (approval date after `validUntil`) «اعتبار این پیش‌فاکتور به پایان رسیده است؛ پیش‌فاکتور جدیدی با تاریخ اعتبار جدید در نوسا صادر کنید.»
A malformed body (bad `expectedStatus`, bad date) is the usual 400 `validation-error`.

**Effects** (design §5.1): approve sets `approvalDate`; step back clears it; void/close remember the status before;
reopen returns to it (approved keeps its earlier `approvalDate`). Every move appends a history entry and emits one event.

**Audit log** — `recordType: 'Proforma'` (label «پیش‌فاکتور»), `recordId` = the reference, subject = number and customer
name as they stood (`<number> — <customer name>`, the number alone when no customer). Actions: approve `Approved`,
step back `ReturnedToPending`, void `Voided` (new), close `Closed` (new), reopen `Reopened` (new). Event names in the
audit-log view: «تأیید پیش‌فاکتور», «برگشت پیش‌فاکتور به در انتظار تأیید», «ابطال پیش‌فاکتور», «مختومه کردن پیش‌فاکتور»,
«بازگشایی پیش‌فاکتور». Change lines, in the reader's words: `status` (Persian labels «در انتظار تأیید» / «تأییدشده» /
«باطل» / «مختومه»), `approvalDate` (approve only: before `null`, after Jalali `yyyy/MM/dd`, Latin digits) and `reason`
(every other move: before `null`). Field labels «وضعیت», «تاریخ تأیید», «دلیل». `Proforma` entries — list and filter
options — are visible to the System Admin only; every other reader of the audit log (the Factory Manager) never sees them.

**UI markup contract** (the frontend may deviate only with a reason in its report)
- List `/finance/proformas`: table «پیش‌فاکتورها» gains columns «وضعیت» and «هشدار» (flag chips, Persian labels from
  design §5.2; none = empty cell). The amount header reads «مبلغ نهایی (ریال)». A `mat-select` labelled «وضعیت» above
  the table: «باز» (default), «همه», «در انتظار تأیید», «تأییدشده», «باطل», «مختومه». The number cell is a link named by
  the number, to `/finance/proformas/:reference`.
- Page `/finance/proformas/:reference`: `<h1>` «پیش‌فاکتور <number>»; the facts as a `<dl>` («تاریخ», «اعتبار تا»,
  «مشتری», «کد تفصیلی», «مبلغ نهایی (ریال)», «وضعیت», «تاریخ تأیید»); a region «هشدارها» with one item per flag, its label
  then its fix; one button per allowed move: «تأیید», «ابطال», «برگشت به در انتظار تأیید», «مختومه کردن», «بازگشایی»;
  table «سابقه» with columns «کاربر», «تاریخ و زمان» (Tehran `yyyy/MM/dd HH:mm`), «تغییر» (the move's button label;
  approve «تأیید»), «دلیل», «تاریخ تأیید» («-» where empty). Unknown reference → the not-found page.
- Dialogs: approve «تأیید پیش‌فاکتور» with a Jalali date field «تاریخ تأیید» (default today) and «ثبت»/«انصراف»; the
  other moves a dialog titled by the move with a textarea «دلیل» and «ثبت»/«انصراف». A refusal shows in the open
  dialog's alert (reason-required may also be the field's error); on 409 `proforma-status-changed` the page re-reads.
