# Finance opening obligations («تعهد اولیه») Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The System Admin records a customer's pre-start debt as one or more firm obligations («تعهد اولیه», each with an amount and due date) on the customer's account, which are settled, shown and followed up like every firm obligation, and can be undone with a reason while nothing settles them.

**Architecture:** Opening obligations live inside the `CustomerAccount` aggregate (spec §5, approach A). `ObligationSource.document` gains `'opening'` (reference = the account's detail code), so every reader that joins obligations by source picks them up. Two new System-Admin routes record and undo; settlement rows gain a third way to name an obligation.

**Tech Stack:** NestJS + Prisma + Postgres (backend, `src/modules/finance`), Angular (frontend, `features/finance`), Cucumber + Serenity/JS (acceptance-tests).

**Spec:** `docs/superpowers/specs/2026-12-28-finance-opening-obligations-design.md`

## Global Constraints

- Read `backend/src/modules/finance/CLAUDE.md`, `frontend/src/app/features/finance/CLAUDE.md` and `acceptance-tests/screenplay/finance/CLAUDE.md` (and each project's root `CLAUDE.md`) before touching that project.
- Recording and undoing are `@Roles(Role.SystemAdmin)` only; every other finance role gets 403.
- Money is `bigint` whole Rials in the backend, a JSON number on the wire.
- An opening obligation is always `kind: 'firm'`, its title is «تعهد اولیه», and where a pro-forma number shows it reads «حساب قبلی»; its methods show «—».
- Nothing is deleted: an undone opening obligation is kept, marked undone, and never becomes active again.
- One write = one version, one event, one history entry per row.
- The `.feature` text is agreed: no agent edits it except to remove `@planned @task-finance-opening-obligations`.

## The contract (pinned; every task uses these exact names)

**Domain**
- `ObligationSource.document: 'proforma' | 'invoice' | 'opening'`; an opening obligation's source is `{ document: 'opening', reference: <detailCode> }`.
- `OpeningObligationView { id: string; amount: bigint; dueDate: CalendarDate; active: boolean; recorded: { by: AccountActor; at: Date; reason: string; version: number }; undo: { by; at; reason; version } | null }`.
- `CustomerAccount.openingObligations(): readonly OpeningObligationView[]` (all, in order made) and `activeOpeningObligations()`.
- `CustomerAccount.recordOpeningObligations(expectedVersion: number, rows: readonly { amount: bigint; dueDate: CalendarDate }[], reason: string | null, context: AccountWriteContext): void` — checks: version → reason (`ReasonRequired`) → each amount > 0 (`OpeningObligationAmountZero`). Empty `rows` is a plain `Error` (the DTO refuses it first).
- `CustomerAccount.undoOpeningObligation(expectedVersion: number, openingObligationId: string, reason: string | null, context: AccountWriteContext): void` — checks: version → found (`OpeningObligationNotFound`) → not undone (`OpeningObligationAlreadyUndone`) → reason → `settledOn({ source: opening, obligationId }) === 0n` else the existing `ObligationSettled`.
- History actions (`AccountAction`): `'record-opening-obligation'` (one per row, `amount` = the row's), `'undo-opening-obligation'` (`amount` = its amount). An entry's `obligation` names `{ source: { document: 'opening', reference: detailCode }, obligationId }`.
- Events: `OpeningObligationsRecorded(detailCode, customerName, reason, rows: { id: string; amount: string; dueDate: string }[])`, `OpeningObligationUndone(detailCode, customerName, reason, { id, amount: string, dueDate: string })`. Audit action names: `OpeningObligationsRecorded`, `OpeningObligationUndone`.

**Problem types** (in `finance-problems.ts`)

| Key | type | status | detail |
|---|---|---|---|
| `openingObligationAmountZero` | `opening-obligation-amount-zero` | 400 | «مبلغ هر تعهد اولیه باید بیشتر از صفر باشد.» |
| `openingObligationNotFound` | `opening-obligation-not-found` | 404 | «این تعهد اولیه یافت نشد.» |
| `openingObligationAlreadyUndone` | `opening-obligation-already-undone` | 400 | «این تعهد اولیه قبلاً برگشته است.» |

Reused: `customer-account-changed` (409), `proforma-move-reason-required` (400), `obligation-settled` (409), `customer-account-not-found` (404).

**HTTP** (all bodies carry `detailCode`, `expectedVersion`)
- `POST /api/finance/customer-account/opening-obligations` → 204. Body `{ detailCode: string; expectedVersion: number; rows: { amount: number /* integer ≥ 0 */; dueDate: string /* ISO date */ }[] /* ArrayMinSize(1) */; reason?: string | null /* ≤ 500 */ }`.
- `POST /api/finance/customer-account/opening-obligation-undo` → 204. Body `{ detailCode; expectedVersion; openingObligationId: string; reason?: string | null }`.
- `SettlementRowDto` gains **new** `opening?: boolean | null`. Exactly one of `proformaReference`, `invoiceReference`, `opening: true` is given; with `opening: true`, `obligationId` is the opening obligation's id and the source is `{ document: 'opening', reference: body.detailCode }`.
- `ObligationRefView` (so `AccountObligationView`, `StatementRowView`, settlements' and entries' `obligation`) gains **new** required `opening: boolean` and `openingDueDate: string | null` (ISO; added while building: an undone one's history lines have no other source for it; `null` for any other obligation); for an opening obligation `proformaReference`, `proformaNumber`, `invoiceReference`, `invoiceNumber` are `null`, `title` is «تعهد اولیه». `StatementRowView.methods` is `[]`, `counted` is `true`.

**Persistence** (Prisma, `finance.prisma`, one migration)
- New model `CustomerAccountOpeningObligation` → table `customer_account_opening_obligation`: `id String @id`, `detailCode` (FK to `customer_account`), `position Int` (`@@unique([detailCode, position])`), `amount BigInt` (CHECK > 0), `dueDate DateTime @db.Date @map("due_date")`, `byUserId`, `byName`, `recordedAt Timestamptz`, `reason String`, `version Int`, and `undoneByUserId?`, `undoneByName?`, `undoneAt?`, `undoReason?`, `undoneVersion?` (set together, a CHECK).
- `customer_account_settlement` and `customer_account_entry` gain `opening_obligation_id String?` (FK, `onDelete: Restrict`). The settlement CHECK becomes "at most one of (proforma_reference, obligation_id), (invoice_reference, invoice_obligation_id), (opening_obligation_id)".

## Review Focus

1. A row with an amount of 0 among valid ones: the whole write is refused and nothing is recorded (Task 2 test).
2. Undo after the settlement on it was itself undone: allowed (settled is 0 again) (Task 2 test).
3. Allocating more than an opening obligation still owes, across two rows of the same write: `obligation-amount-exceeded` (Task 2 test).
4. An undone opening obligation disappears from the statement, the firm totals, the customer list's «تعهد قطعی باقی‌مانده» and the sales plan (Task 3 test).
5. A due date before today shows as «سررسیدگذشته» and an `overdue-firm` decision in the sales plan, never in the firm column (Task 3 test).

---

### Task 1: Acceptance automation (qa-engineer) — red

**Files:**
- Modify: `acceptance-tests/specs/finance/receipts-and-credit.feature` (remove `@planned @task-finance-opening-obligations` only)
- Remove (write empty): `acceptance-tests/step-definitions/finance/finance-opening-obligations.planned.steps.ts`
- Modify: `acceptance-tests/step-definitions/finance/receipts-and-credit.steps.ts`, `acceptance-tests/screenplay/finance/receipts-and-credit.ts`, `acceptance-tests/screenplay/finance/customer-statement.ts`, `acceptance-tests/screenplay/ui/customer-account-page.ts`

**Interfaces:** Consumes the contract above (HTTP for preconditions and every «تلاش …», UI for the plain `When`s and the `Then`s about the page).

- [ ] **Step 1:** Remove the two tags from the rule and empty the planned steps file.
- [ ] **Step 2:** Add real definitions, with `{actor}`/`{actorName}`/`{string}` parameters, for every sentence the planned file had (generalised):
  - `{actor} تعهد اولیه حساب مشتری {string} را با دلیل {string} به صورت زیر ثبت می کند` — UI: «ثبت تعهد اولیه», fill the rows («مبلغ (ریال)», «سررسید»; «افزودن ردیف» for each after the first), «دلیل», «ثبت»; wait for the dialog to close and the rows to show.
  - `اینکه {actorName} تعهد اولیه حساب مشتری {string} را با دلیل {string} {string} ریال با سررسید {string} ثبت کرده باشد` — HTTP, one row.
  - `{actor} {int} ریال از {receipt} را به تعهد اولیه سررسید {string} حساب مشتری {string} تخصیص می دهد` (UI, the allocate dialog's row «حساب قبلی · تعهد اولیه» with that due date) and `{actorName} {int} ریال از {receipt} را به تعهد اولیه سررسید {string} حساب مشتری {string} تخصیص داده باشد` (HTTP, row `{ opening: true, obligationId, amount }`).
  - `{actor} تلاش می کند تعهد اولیه حساب مشتری {string} را بدون دلیل {string} ریال با سررسید {string} ثبت کند` and `… را با دلیل {string} {string} ریال با سررسید {string} ثبت کند` — HTTP, require a 4xx.
  - `{actor} تعهد اولیه سررسید {string} حساب مشتری {string} را با دلیل {string} برمی گرداند` (UI: the statement row's «برگشت تعهد اولیه», reason, «ثبت») and `{actor} تلاش می کند … را با دلیل {string} برگرداند` (HTTP).
  - `باقی‌مانده تعهد اولیه سررسید {string} حساب مشتری {string} {string} باشد` and `… همچنان {string} باشد` — read over HTTP as an observer.
  - `تعهدات قطعی حساب مشتری {string} تعهد اولیه نداشته باشد` — over HTTP as an observer: no row with `opening: true`.
  - Add `'مبلغ تعهد صفر': { status: 400, type: 'opening-obligation-amount-zero' }` to `REFUSALS` in `receipts-and-credit.steps.ts`.
- [ ] **Step 3:** In `customer-statement.ts`, the firm-obligations table maps «حساب قبلی» in «پیش‌فاکتور» to an opening obligation (as «-» maps to an invoice's own). Update `screenplay/finance/CLAUDE.md`'s line "An obligation without a pro-forma is an invoice's own" to say «حساب قبلی» is an opening obligation.
- [ ] **Step 4:** `make acceptance-tests/check-steps` → no undefined or ambiguous step. `make acceptance-tests/lint` (or the project's lint target) → clean.
- [ ] **Step 5:** Commit `test(finance): opening obligations scenarios automated`.

### Task 2: Backend domain and persistence (backend-engineer)

**Files:**
- Create: `backend/src/modules/finance/domain/value/opening-obligation.ts`, the three exceptions in `domain/exceptions/`, the two events in `domain/events/`
- Modify: `domain/value/account-amounts.ts` (`ObligationSource`), `domain/value/account-entry.ts` (actions), `domain/customer-account.aggregate.ts`, `infrastructure/persistence/customer-account.mapper.ts`, `customer-account.repository.ts`, `customer-account.reader.ts`, `application/support/in-memory-customer-account-repository.ts`, `prisma/schema/finance.prisma` + a new migration (`make` target per `backend/CLAUDE.md` "Prisma")
- Test: `domain/customer-account.opening.spec.ts` (new), `in-memory-customer-account-repository.spec.ts`, the persistence integration spec of the account

**Interfaces:** Produces the domain half of the contract.

- [ ] **Step 1: Write failing domain tests** in `customer-account.opening.spec.ts`:
  - `records each row as an active firm opening obligation in one version`: two rows (4,000,000 @ 1405/10/15, 6,000,000 @ 1405/11/15) → `activeOpeningObligations()` has 2 with those amounts/dates, `version()` +1, two `record-opening-obligation` entries, one `OpeningObligationsRecorded` event.
  - `refuses a missing reason before the amounts` (reason `' '`, amount 0 → `ReasonRequired`).
  - `refuses the whole write when any amount is 0` (rows 5,000,000 and 0 → `OpeningObligationAmountZero`, nothing recorded, version unchanged).
  - `refuses a stale version first`.
  - `allocates a receipt to an opening obligation` and `spends credit on one`; `refuses more than it still owes across two rows` (`ObligationAmountExceeded`); `refuses one the account does not hold` (`OpeningObligationNotFound`).
  - `undoes one with a reason` (inactive, kept, `undo-opening-obligation` entry, event); `refuses undo while settled` (`ObligationSettled`); `allows undo once its settlement is undone`; `refuses undoing twice` (`OpeningObligationAlreadyUndone`); `refuses undo without a reason`.
  - `fromPersistence` throws on an opening obligation with amount ≤ 0.
- [ ] **Step 2:** Run `make backend/test` (unit) → the new tests fail.
- [ ] **Step 3:** Implement per the contract. In `assertSettleable`, a row whose target source is `opening` is resolved by the caller (Task 3) to a `SettleableObligation` with `customerDetailCode = detailCode`, `kind: 'firm'`, `active`, `documentNumber: null`, `title: 'تعهد اولیه'`; give `CustomerAccount` a `openingTarget(obligationId): SettleableObligation | null` that builds it with `settled = SettledObligations.underLock(<own active settlements on it>)`. Handle `'opening'` in every exhaustive switch on `ObligationSource['document']` the compiler flags.
- [ ] **Step 4:** Persistence: schema, migration (CHECKs as in the contract), mapper load/save in the account's one snapshot read, in-memory repository. Add the persistence integration test: record, settle, undo round-trip through Postgres.
- [ ] **Step 5:** `make backend/test` and `make backend/lint` → green.
- [ ] **Step 6:** Commit `feat(finance): opening obligations on the customer account`.

### Task 3: Backend commands, reads and HTTP (backend-engineer)

**Files:**
- Create: `application/commands/record-opening-obligations/` and `application/commands/undo-opening-obligation/` (command + handler + spec each)
- Modify: `application/commands/account-write.ts` (`targets()` resolves `opening` rows from the locked account via `openingTarget`; `documentOf` returns `null` for them), `application/queries/account-obligations.ts`, `get-customer-account.handler.ts`, `account-statement.ts`, `account-standing.ts`, `list-customer-accounts.handler.ts`, `sales-standing.ts` (`openings`), `domain/value/sales-standing.ts`, `domain/value/sales-plan.ts` (`placeOpening`), `domain/value/follow-ups.ts`, the controller and DTOs/views of `customer-account`, `infrastructure/http/finance-problems.ts`, `audit-logging`'s action list if it enumerates them
- Test: the handlers' specs, `sales-plan` spec, `customer-account.http.spec.ts`

**Interfaces:** Consumes Task 2. Produces the HTTP half of the contract.

- [ ] **Step 1: Failing tests:**
  - `customer-account.http.spec.ts`: `POST opening-obligations` as System Admin → 204, then `GET` shows two `obligations` and statement rows with `opening: true`, `title: 'تعهد اولیه'`, `proformaNumber: null`, `methods: []`, `counted: true`, and `firmOutstanding` up by 10,000,000; as `sales_accountant` and `sales_manager` → 403; `rows: []` → 400 validation; reason blank → `proforma-move-reason-required`; amount 0 → `opening-obligation-amount-zero`; allocate with `{ opening: true, obligationId }` → 204 and its `stillOwed` drops; a row with `opening: true` and `proformaReference` → 400 validation; undo while settled → 409 `obligation-settled`; undo → 204 and the row is gone; unknown id → 404 `opening-obligation-not-found`.
  - `sales-plan.spec.ts`: an opening obligation due after today → a `firm` entry on its due date titled «تعهد اولیه», `proformaReference: null`, `invoiceReference: null`; due before today → an `overdue-firm` decision; an undone one → nowhere.
  - `list-customer-accounts.handler.spec.ts`: an undone opening obligation leaves `firmOutstanding`.
- [ ] **Step 2:** Run → fail.
- [ ] **Step 3:** Implement: the two commands run through `writeOnAccount` (customer lock, nameless when the account has a record); routes as pinned, `@Roles(Role.SystemAdmin)`, Swagger responses listing the problem types; `accountObligations` appends each account's active opening obligations with source `opening`; history and settlement views name them «تعهد اولیه حساب قبلی» via `opening: true`.
- [ ] **Step 4:** `make backend/test`, `make backend/lint`, `make generate-swagger` → green; then the main session runs `make sync-api-contract`.
- [ ] **Step 5:** Commit `feat(finance): record, settle and undo opening obligations over HTTP`.

### Task 4: Frontend (frontend-engineer)

**Files:**
- Create: `frontend/src/app/features/finance/opening-obligations-dialog.ts` (+ spec)
- Modify: `core/finance/customer-accounts-gateway.ts` (`AppObligationRef.opening: boolean`; `AppSettlementRow` gains the `{ opening: true }` variant; `recordOpeningObligations(seen, rows, reason)`, `undoOpeningObligation(seen, id, reason)`), `features/finance/customer-account-page.ts`, `customer-statement.ts/.html`, `account-labels.ts` (`proformaNumberText` → «حساب قبلی» for `opening`; history lines «ثبت تعهد اولیه سررسید <date>: <amount>» and «برگشت تعهد اولیه سررسید <date>: <amount>»), the allocate and spend dialogs (send `opening: true`), `features/audit-log/action-labels.ts` (+ spec: `OpeningObligationsRecorded` «ثبت تعهد اولیه», `OpeningObligationUndone` «برگشت تعهد اولیه»), `audit-log-changes-dialog.ts`
- Test: the specs beside each

**Interfaces:** Consumes the synced API contract.

- [ ] **Step 1: Failing specs:**
  - page: «ثبت تعهد اولیه» shows for the System Admin only, beside «ثبت اعتبار اولیه»;
  - dialog «ثبت تعهد اولیه»: starts with one row («مبلغ (ریال)» with digit grouping, «سررسید» the Jalali date field of the invoice-terms dialog), «افزودن ردیف» adds one, each row after the first has a remove button, «دلیل» textarea, a live «جمع: <amount> ریال», «ثبت» / «انصراف»; a refusal shows in the dialog's `role="alert"` banner; done, the page reloads and focuses its `<h1>`;
  - statement: an opening row reads «حساب قبلی», «تعهد اولیه», «—» methods; for the System Admin, with `settled` 0, it has «برگشت تعهد اولیه» opening a reason dialog of that name;
  - allocate dialog: an opening obligation is a row and sends `{ opening: true, obligationId, amount }`.
- [ ] **Step 2:** Run `make frontend/test` → fail.
- [ ] **Step 3:** Implement following `cablan-design-system` and the existing `AccountAmountDialog`.
- [ ] **Step 4:** `make frontend/test`, `make frontend/lint`, `make lint-styles` → green.
- [ ] **Step 5:** Commit `feat(finance): «ثبت تعهد اولیه» on the customer's account`.

### Task 5: Whole-branch check (main session)

- [ ] **Step 1:** Run the acceptance scenarios: `make run-acceptance-tests ACCEPTANCE_PATHS="specs/finance/receipts-and-credit.feature specs/finance/customer-statement.feature specs/finance/sales-cash-plan.feature specs/finance/follow-up.feature"` → green, no pending step left from this task.
- [ ] **Step 2:** Check the `CLAUDE.md` files touched (finance's "Obligations" section gains one line: opening obligations are the account's own, source `opening`, settled only from it). Then `make run-guardrails` → green, and the run record per the root `CLAUDE.md`.
