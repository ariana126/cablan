# Finance receipt triage («دریافت پرداخت») Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A treasurer role and a «دریافت پرداخت» page where each customer receipt is allocated to sales or set aside,
and every sales read and write sees only receipts allocated to sales.

**Architecture:** A `TriageDecision` local entity of the `CustomerAccount` aggregate replaces area 4's `SetAside`. A
receipt's state (`pending` | `to-sales` | `set-aside`) is its latest decision. One filter where receipts are read
keeps sales reads to `to-sales` receipts. A new controller serves the treasurer's page. An additive migration moves
the old set-asides over and marks receipts already used as `to-sales`.

**Tech Stack:** NestJS + Prisma (PostgreSQL), Angular + Material, Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-28-finance-receipt-triage-design.md`. Read it first. Also read
`backend/src/modules/finance/CLAUDE.md`, `frontend/src/app/features/finance/CLAUDE.md`, `acceptance-tests/CLAUDE.md`
and `acceptance-tests/screenplay/finance/CLAUDE.md`, and the area-4 design
`docs/superpowers/specs/2026-12-21-finance-receipts-credit-design.md`.

## Global Constraints

- Role value `treasurer`, label «خزانه‌دار». `RECEIPT_TRIAGE_ROLES = [Role.SystemAdmin, Role.Treasurer]`. `FINANCE_ROLES` is unchanged.
- States and labels: `pending` «منتظر تصمیم», `to-sales` «تخصیص‌یافته به فروش», `set-aside` «کنارگذاشته».
- Decision labels in history: `to-sales` «تخصیص به فروش», `set-aside` «کنار گذاشتن». No reason shows «-».
- Row button «تخصیص به فروش» (never bare «تخصیص»), and «کنار گذاشتن».
- Page `finance/receipt-triage`, title «دریافت پرداخت», in category «مالی», switched by `'finance'`.
- Refusals: missing reason → existing `ReasonRequired` (400 `proforma-move-reason-required`); set aside a used
  receipt → existing `receipt-has-settlements`; allocate or move to credit from a receipt not to sales → new 400
  `receipt-not-to-sales`; already to sales → 409 `receipt-already-to-sales`; already set aside → existing
  `receipt-already-set-aside`; stale version → `customer-account-changed`.
- Migration reason text, verbatim: «پیش از راه‌اندازی دریافت پرداخت در فروش مصرف شده بود».
- Finance rules hold: nothing from Nosa stored, reading never writes, nothing deleted, customer lock around every
  triage write, Nosa read before the lock, one write one version one event.
- The text of `acceptance-tests/specs/**/*.feature` is agreed: change it only as Task 8 says.

## Review Focus

1. Sales allocates from a receipt while the treasurer sets it aside, at the same moment: one must get
   `customer-account-changed`, never both succeed. (Task 2 repository test.)
2. A receipt that has only undone allocations at migration time: it must be `pending`, not `to-sales`. (Task 3.)
3. A pending cheque on the follow-ups page and in «تراز فروش»: no amount, no `unallocated` flag. (Task 4.)
4. A treasurer opening `/finance/customer-accounts` or `/finance/cheques` by URL: not-found page, 403 on the API.
   (Tasks 5 and 6.)
5. A set-aside receipt moved by Nosa to another detail code: pending on the new account, the old decision still in
   the old account's history. (Task 2 aggregate test, Task 4 reader test.)

---

### Task 1: The treasurer role

**Files:**
- Modify: `backend/src/framework/domain/role.ts`, `backend/src/framework/domain/role.spec.ts`,
  `backend/src/framework/domain/index.ts`, `backend/src/route-roles.spec.ts` (later tasks add the routes),
  identity's role enum in Prisma if roles are a database enum (grep `sales_manager` in `backend/prisma/`), root
  `CLAUDE.md` (the line on who reaches finance)
- Modify: `frontend/src/app/core/i18n/role-labels.ts`, `frontend/src/app/features/users/user-form-dialog.ts`,
  regenerate the API contract (`make sync-api-contract`)
- Modify: `acceptance-tests/screenplay/common/roles.ts`, `acceptance-tests/screenplay/common/personas.ts`

**Interfaces:**
- Produces: `Role.Treasurer = 'treasurer'`; `RECEIPT_TRIAGE_ROLES: readonly Role[]`; persona «محمد»
  (`username: 'mohammad'`, `password: 'Mohammad-P@ss1'`, `role: 'خزانه‌دار'`).

- [ ] **Step 1:** In `role.spec.ts`, add `it('RECEIPT_TRIAGE_ROLES is the system admin and the treasurer')` expecting
  `[Role.SystemAdmin, Role.Treasurer]`, and keep the `FINANCE_ROLES` test as it is.
- [ ] **Step 2:** `make sh`, `npx jest src/framework/domain/role.spec.ts`: FAIL.
- [ ] **Step 3:** Add the enum value with a comment (finance's receipt triage only, reaches nothing else) and the
  list. Add a migration for the database enum if there is one. Add the label and the user form option.
- [ ] **Step 4:** The role spec passes; `make lint` passes in backend and frontend.
- [ ] **Step 5:** Add the persona with a comment like the finance ones. Commit `feat(identity): the treasurer role`.

### Task 2: `TriageDecision` in `CustomerAccount`

**Files:**
- Create: `backend/src/modules/finance/domain/value/triage-decision.ts`,
  `domain/events/receipt-allocated-to-sales.event.ts`,
  `domain/exceptions/receipt-not-to-sales.exception.ts`, `domain/exceptions/receipt-already-to-sales.exception.ts`
- Modify: `domain/customer-account.aggregate.ts` (+ spec), `domain/events/receipt-set-aside.event.ts`,
  `infrastructure/http/finance-problems.ts`, `infrastructure/http/exception.mapper.ts`,
  `infrastructure/persistence/customer-account.{mapper,repository,reader}.ts`,
  `application/support/in-memory-customer-account-repository.ts`, `prisma/schema/finance.prisma`,
  `backend/src/modules/finance/CLAUDE.md` (add this design to the area table; replace set-aside wording)
- Delete: `domain/value/set-aside.ts`, `domain/events/receipt-brought-back.event.ts`,
  `domain/exceptions/receipt-not-set-aside.exception.ts`, `receipt-is-set-aside.exception.ts`, and the
  `set-aside-receipt` and `bring-back-receipt` commands with their routes and DTOs (the customer account controller)

**Interfaces:**
- Produces on `CustomerAccount`:
  - `receiptStateOf(receiptReference: string): 'pending' | 'to-sales' | 'set-aside'`
  - `decisionsOf(receiptReference: string): readonly TriageDecisionView[]` (oldest first)
  - `allocateToSales(receiptReference: string, by: AccountActor, at: Date, reason: string | null): void`
  - `setAsideReceipt(receiptReference: string, by: AccountActor, at: Date, reason: string | undefined): void`
  - `decisionsSinceLoad(): readonly TriageDecisionView[]` for the repository
- `TriageDecisionView { id; receiptReference; kind: 'to-sales' | 'set-aside'; by; at; reason: string | null; version }`
- Model `CustomerAccountReceiptDecision`, table `customer_account_receipt_decision` (columns in spec decision 5).

- [ ] **Step 1: Failing aggregate tests** in `customer-account.aggregate.spec.ts`, under
  `describe('receipt triage')`:
  - `a receipt with no decision is pending`
  - `allocating a pending receipt to sales needs no reason and makes it to-sales`
  - `setting aside without a reason throws ReasonRequired and leaves it pending`
  - `a set-aside receipt is allocated to sales only with a reason`
  - `a to-sales receipt with an active allocation, or credit move, can't be set aside` → `ReceiptHasSettlements`
  - `a to-sales receipt whose allocations are all undone can be set aside`
  - `allocating or moving to credit from a pending or set-aside receipt throws ReceiptNotToSales`
  - `allocating an already to-sales receipt throws ReceiptAlreadyToSales`
  - `each decision is one write: version + 1, one event, the act's version is the new version`
- [ ] **Step 2:** Run the spec: FAIL.
- [ ] **Step 3:** Implement. `TriageDecision` is an `Entity` like today's `SetAside`. Replace `assertNotSetAside` with
  `assertToSales`. The order of refusals: state, then settlements, then reason. Remove `SetAside` and everything
  that only it used.
- [ ] **Step 4:** Aggregate spec passes.
- [ ] **Step 5: Persistence.** Add the model (no migration yet; Task 3 writes it). Map in the mapper, save new
  decisions in the repository's unit of work, load them in the reader's snapshot. Integration test in
  `backend/test/integration/finance-receipts-credit.int-spec.ts`:
  `two writes racing on one receipt (sales allocation, treasurer set-aside) leave exactly one committed and refuse the other with customer-account-changed`.
- [ ] **Step 6:** Map the new exceptions in `exception.mapper.ts` and `finance-problems.ts`; remove
  `receipt-set-aside` and `receipt-not-set-aside` if nothing else maps them.
- [ ] **Step 7:** `make lint`, `make lint-architecture`, unit tests pass. Commit
  `feat(finance): receipt triage decisions on the customer's account`.

### Task 3: The migration

**Files:**
- Create: `backend/prisma/migrations/<timestamp>_finance_receipt_triage/migration.sql`
- Test: `backend/test/integration/finance-receipt-triage-migration.int-spec.ts`

- [ ] **Step 1: Failing test**, replaying the migration in a scratch schema
  (`test/integration/support/scratch-schema.ts`) seeded before it with: a set-aside in force; a set-aside brought
  back; a receipt with an active allocation; a receipt with an active credit move only; a receipt whose only
  allocation is undone; an untouched receipt reference. Assert:
  - in force → one `set-aside` decision with its act and reason;
  - brought back → `set-aside` then `to-sales`, the second with the bring-back act and reason;
  - active allocation, active credit move → one `to-sales` decision, act of the earliest active such row, reason
    «پیش از راه‌اندازی دریافت پرداخت در فروش مصرف شده بود»;
  - undone only, untouched → no decision;
  - every account's `version` unchanged; `customer_account_set_aside` unchanged.
- [ ] **Step 2:** FAIL. **Step 3:** Draft with `npx prisma migrate dev --create-only --name finance_receipt_triage`,
  add the CHECK on `kind`, the unique `(detail_code, position)`, and the data `INSERT … SELECT`s (positions continue
  per account in act order, ids `gen_random_uuid()`).
- [ ] **Step 4:** Test passes; `make build`. Commit `feat(finance): migrate set-asides into receipt decisions`.

### Task 4: Sales reads only receipts allocated to sales

**Files:**
- Modify: where receipts are read for sales: `application/queries/customer-account.read-model.ts`,
  `get-customer-account`, `list-customer-accounts`, `list-cheques` (+ `cheque.read-model.ts`), `sales-standing.ts`
  (plan and follow-ups), the statement, and the allocation candidates of the pro-forma and invoice pages;
  `domain/value/account-amounts.ts`, `account-flags.ts`, `sales-plan.ts`, `follow-ups.ts`
- Test: the specs beside each

**Interfaces:**
- Produces: `receiptsToSales(receipts: readonly Receipt[], account: CustomerAccount | null): Receipt[]` in
  `domain/value/receipts-to-sales.ts`, the one filter every sales read applies. Takes out the set-aside handling it
  replaces (a set-aside is now simply absent).

- [ ] **Step 1: Failing tests:** `receiptsToSales` keeps only `to-sales` receipts and none for an account that has
  no record; `the customer accounts list leaves out a customer whose only receipt is pending`; `the cheque list has
  no set-aside total and leaves out pending and set-aside cheques`; `the sales plan and follow-ups count no pending
  receipt`; `a receipt moved by Nosa to another customer is pending there`.
- [ ] **Step 2:** FAIL. **Step 3:** Apply the filter at each reading of receipts; drop the cheque view's
  set-aside fields and `mismatched`-style counts that read set-asides.
- [ ] **Step 4:** All finance specs and HTTP specs pass (update fixtures that relied on receipts being visible
  without a decision by allocating them to sales first). Commit
  `feat(finance): sales sees only receipts allocated to sales`.

### Task 5: The triage API

**Files:**
- Create: `application/queries/list-receipt-triage/*`, `application/queries/get-receipt-triage-history/*`,
  `application/commands/allocate-receipt-to-sales/*`, `application/commands/set-aside-receipt/*` (new, replaces the
  old one), `infrastructure/http/controllers/receipt-triage/receipt-triage.controller.ts` with DTOs and views
- Modify: `backend/src/route-roles.spec.ts`, `audit-logging`'s `audit-visibility.ts` (the new event names),
  OpenAPI (`make fix-violations` at the root)
- Test: `infrastructure/receipt-triage.http.spec.ts`

**Interfaces:**
- `GET /api/finance/receipt-triage?state=pending|to-sales|set-aside|all&date=YYYY-MM-DD` →
  `{ rows: [{ receipt, voucherNumber, date, detailCode, customerName, kind: 'cash'|'cheque', description,
  chequeNumber, chequeDueDate, amount, state, reason, version }], pendingTotal: { count, amount } }`, newest
  first; `state` defaults to `pending`; `version` is the row's account's version (0 without a record).
- `GET /api/finance/receipt-triage/history?detailCode=&receipt=` → `[{ by, at, kind, reason }]` newest first.
- `POST /api/finance/receipt-triage/to-sales` and `/set-aside`, body `{ detailCode, receipt, reason?, version }`,
  204. Both read Nosa before the customer's lock, as `allocate-receipt.handler.ts` does.
- All `@Roles(...RECEIPT_TRIAGE_ROLES)`.

- [ ] **Step 1: Failing HTTP tests:** the list's rows and pending total for the feature's background
  (3 rows, 35,000,000); the date and state filters; both writes and their refusals listed in Global Constraints;
  `it.each` of every role outside `RECEIPT_TRIAGE_ROLES` → 403 on each route; the treasurer → 403 on
  `GET /api/finance/customer-accounts` and `/api/finance/cheques`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** Pass, `make lint-swagger`, route-roles spec. Commit
  `feat(finance): the receipt triage API`.

### Task 6: The page, navigation and the account page without set-aside

**Files:**
- Create: `frontend/src/app/features/finance/receipt-triage-page.{ts,html,scss,spec.ts}`,
  `receipt-triage-labels.ts`, `receipt-triage-reason-dialog.ts`, `receipt-triage-history-dialog.ts`,
  `core/finance/` gateway methods
- Modify: `core/identity/navigation.ts` (page `finance/receipt-triage` for `[system_admin, treasurer]`, `'finance'`;
  treasurer shortcut), `ui/navigation-icon/navigation-icon.ts`, `server-errors.ts` (new types; the triage dialog's
  overtaken set is `isAccountChanged`), `customer-account-page.*` and `account-labels.ts` (remove set-aside and
  bring-back), `cheques-page.*`, `cheque-labels.ts` (remove the set-aside badge and total),
  `features/finance/CLAUDE.md` (the area table and anything about set-aside)

- [ ] **Step 1: Failing specs:** the page lists rows with the columns of the feature's first example; opens on
  «منتظر تصمیم»; the state `mat-select` and the date field (`app-jalali-datetime-field`, `[withTime]="false"`) filter
  and stay in the address (`keepInAddress`); «تخصیص به فروش» sends `{ detailCode, receipt, version }` for a pending
  row and opens the reason dialog for a set-aside one; «کنار گذاشتن» opens the reason dialog; after a write the page
  reads again and focuses its `<h1>`; the history dialog lists newest first; the treasurer's navigation has only this
  page in «مالی» and the home shortcut; `canReach` refuses the treasurer every other finance page.
- [ ] **Step 2:** FAIL. **Step 3:** Build it as `cheques-page` is built (header, filter bar, data sheet, stacked
  cards, `.cell-actions`, a row button's short word with a full `aria-label`). **Step 4:** `make lint`,
  `make lint-styles`, `make run-unit-tests`, `make lint-accessibility` pass. Commit
  `feat(finance): the «دریافت پرداخت» page`.

### Task 7: Acceptance steps

**Files:**
- Delete: `acceptance-tests/step-definitions/finance/finance-receipt-triage.planned.steps.ts`
- Create: `acceptance-tests/step-definitions/finance/receipt-triage.steps.ts`,
  `acceptance-tests/screenplay/finance/receipt-triage.ts`, `screenplay/ui/receipt-triage-page.ts`
- Modify: `step-definitions/finance/receipts-and-credit.steps.ts` (`receiptsInNosa` also allocates each seeded
  receipt to sales through the API as یاشار; the REFUSALS map gains «دریافت به فروش تخصیص نیافته» →
  `400 receipt-not-to-sales` and loses «دریافت خارج از فرآیند فروش»; remove the set-aside and bring-back steps),
  `screenplay/finance/sales-documents.ts`, `screenplay/finance/CLAUDE.md` (the seeding convention), the finance
  page objects that read the account and cheque list

- [ ] **Step 1:** Write real definitions with parameters for every sentence of the planned file (one per
  wording: `{actor}`/`{actorName}` and `{receipt}`), each owned by `receipt-triage.steps.ts` unless shared. «…
  و هنوز تعیین تکلیف نشده باشند» seeds only. Doors per the finance notes: UI for plain `When`s and page `Then`s,
  HTTP for preconditions and «تلاش …».
- [ ] **Step 2:** `make check-steps` passes (no undefined, no ambiguous); `make lint` passes.
- [ ] **Step 3:** Commit `test(finance): receipt triage steps`.

### Task 8: Turn the scenarios on

Per the spec's "Scenarios" table:

- [ ] **Step 1:** Remove `@planned @task-finance-receipt-triage` from `specs/finance/receipt-triage.feature`, from the
  new outline in `receipts-and-credit.feature`, the new rule in `cheque-list.feature`, the new example in
  `sales-cash-plan.feature` and the new example in `home/role-based-home-page.feature`.
- [ ] **Step 2:** Remove what they replace: in `receipts-and-credit.feature` the rule «دریافتی که ربطی به فروش ندارد
  با ذکر دلیل از فرآیند فروش خارج می شود و با ذکر دلیل برمی گردد» and the outline «سایر نقش‌ها حساب‌های مشتریان را
  نمی بینند»; in `cheque-list.feature` the rule «چکی که از فرآیند فروش خارج شده با همین نشان در فهرست می آید و جدا
  جمع می شود»; in `sales-cash-plan.feature` the example «دریافتی که از فرآیند فروش خارج شده در تراز نمی آید».
  Remove their now-unused steps.
- [ ] **Step 3:** Run `make run ACCEPTANCE_PATHS="specs/finance specs/home"` and then the whole suite via the root
  `make run-acceptance-tests`: exit code 0. Fix the implementation, never the agreed text.
- [ ] **Step 4:** Commit `test(finance): receipt triage scenarios on`.
