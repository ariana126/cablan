# Finance area 8 (follow-up work, statement, cheque list) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this repo, `/develop-feature` and the three project agents do the work (root `CLAUDE.md`).

**Goal:** Show in one place everything in finance that needs a person, what one customer owes by due date, and which received cheques fall due.

**Architecture:** The reading and joining done by area 6's sales plan query moves to a shared function, and `salesPlan` also reports issues that owe nothing. A pure function adds the kinds the plan doesn't need. The statement is a pure function on the customer's account, and the cheque list is a small query over receipts. Filtering happens in the browser.

**Tech Stack:** NestJS, CQRS, `mssql`; Angular Material; Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-22-finance-follow-up-design.md`

## Global Constraints

- **Areas 5 (#183), 6 (#184), 3b (#185), 7 (#186) and 7b (#187) are built first.** This plan uses the names their plans pin: `ChequeState`, `BouncedChequeFlag`, `salesPlan`, `PlanProforma`, `PlanInvoice`, `PlanReceipt`, `PlanDecision`, `UnlinkedInvoice`, `InvoiceAgreementReader`, `ReturnPartView`, `releasedOn`. If one was built under another name, use the built one.
- Nothing is written: no table, migration, event or audit entry.
- No test reaches Nosa (D9). Nosa's tables appear only in `infrastructure/nosa/`. One query per source per request.
- Money is `bigint` Rial until the HTTP view. "Today" is `CalendarDate.inTehranOf(clock.now())`.
- Roles: `FINANCE_ROLES`.
- Persian, RTL, Jalali, `cablan-design-system`.
- Each agent works only in its own project and reads that project's `CLAUDE.md` first.
- Open a board issue for area 8 and name it in every commit.
- Heavy checks run in CI on the wip branch (`CLAUDE.local.md`).

Backend paths are relative to `backend/src/modules/finance/` in Tasks 2–6, unless they start with a project name.

**Run one backend spec** (from `backend/`): `docker compose run --rm --no-deps app npx jest <path>`
**Run one frontend spec** (from `frontend/`): `docker compose run --rm app npx ng test --watch=false --include=<path>`

## Review Focus

- **A fully paid pro-forma whose amount rose in Nosa** owes nothing, yet must be in the follow-ups. Tests in Tasks 2 and 3.
- **A return of a fully paid invoice** is in no تراز list, yet must be in the follow-ups. Test in Task 3.
- **A customer with no name, or a pro-forma with no customer,** must not break the customer filter. Test in Task 7.
- **A bounced cheque due last month** is outside the cheque list's opening range; choosing «برگشتی» must not look as if there were none. Test in Task 8.
- **A hand-edited or old address** (an unknown kind, a customer with no items left, a bad date) must open the page, not break it. Tests in Tasks 7 and 8.

## Pinned contract

Extends the contracts of areas 0–7b. All routes are under `/api`, `GET`, `FINANCE_ROLES`, and answer 503 `sales-data-unavailable` as elsewhere.

### `GET /finance/follow-ups` → `{ items: FollowUpView[] }`

No parameters. Sorted by kind in the order below, then `date` (oldest first, null last), then `amount` (largest first), then `title`.

```ts
FollowUpView = {
  kind: FollowUpKind;
  date: string | null;
  amount: number;                                          // 0 when it owes nothing
  customer: { detailCode: string; name: string | null } | null;
  title: string;
  proformaReference: string | null; invoiceReference: string | null;   // at most one is set
}
```

A row links to its pro-forma, else its invoice, else its customer's account. `proforma-missing` has all three null.

| `FollowUpKind`, in order | Label | Title | «How it is closed» line |
|---|---|---|---|
| `bounced-cheque` | چک برگشتی | area 6's | در حساب مشتری آن را به پرداخت‌نشده برگردانید یا در انتظار وصول بگذارید. |
| `overdue-firm` | تعهد قطعی سررسیدگذشته | area 6's | با ثبت و تخصیص دریافت در حساب مشتری بسته می شود. |
| `overdue-forecast` | پیش‌بینی سررسیدگذشته | area 6's | فاکتور آن را تبدیل کنید، تاریخ تحویل را تغییر دهید یا پیش‌فاکتور را مختومه کنید. |
| `proforma-mismatch` | مغایرت پیش‌فاکتور | area 6's | هشدارهای صفحه پیش‌فاکتور راه رفع آن را می گوید. |
| `sales-invoice-mismatch` | مغایرت فاکتور | 3b's | شرایط تسویه فاکتور را دوباره ثبت یا حذف کنید. |
| `receipt-mismatch` | مغایرت دریافت | area 6's | تسویه‌های این دریافت را در حساب مشتری بررسی کنید و برگردانید. |
| `cheque-mismatch` | مغایرت چک | area 6's | سند را در نوسا اصلاح کنید. |
| `return-mismatch` | مغایرت مرجوعی | مرجوعی <n> · فاکتور <m> | تصمیم مرجوعی را در حساب مشتری برگردانید و دوباره تصمیم بگیرید. |
| `proforma-missing` | پیش‌فاکتور یافت نشد | area 6's | سند را در نوسا پیگیری کنید. |
| `undecided-return` | مرجوعی تعیین‌تکلیف‌نشده | مرجوعی <n> · فاکتور <m> | در حساب مشتری آن را تعیین تکلیف کنید. |
| `invoice-to-convert` | فاکتور تبدیل‌نشده | فاکتور <m> · <pro-forma number> | در صفحه پیش‌فاکتور، فاکتور را به تعهد قطعی تبدیل کنید. |
| `incomplete-terms` | شرایط تسویه ناقص | area 6's | شرایط تسویه پیش‌فاکتور را کامل کنید. |
| `invoice-without-terms` | فاکتور بدون شرایط تسویه | فاکتور <m> | شرایط تسویه فاکتور را ثبت کنید. |
| `unallocated-receipt` | دریافت تخصیص‌نیافته | <n> دریافت | در حساب مشتری تخصیص دهید، به اعتبار ببرید یا از فرآیند فروش خارج کنید. |
| `expired-proforma` | پیش‌فاکتور منقضی | پیش‌فاکتور <number> | پیش‌فاکتور تازه صادر و جایگزین کنید، یا این یکی را باطل کنید. |
| `expiring-proforma` | پیش‌فاکتور نزدیک به پایان اعتبار | پیش‌فاکتور <number> | تأیید مشتری را بگیرید، یا پیش‌فاکتور تازه صادر کنید. |
| `bounced-cheque-awaiting` | چک برگشتی در انتظار وصول | area 6's | پس از وصول خودبه‌خود بسته می شود؛ اگر وصول نمی شود آن را به پرداخت‌نشده برگردانید. |
| `no-detail-code` | مشتری بدون کد تفصیلی | پیش‌فاکتور <number>, or فاکتور <m> | حساب تفصیلی مشتری را در نوسا تعریف کنید. |
| `no-validity-date` | تاریخ اعتبار ثبت‌نشده | پیش‌فاکتور <number> | پیش‌فاکتور تازه با تاریخ اعتبار در نوسا صادر کنید. |
| `return-before-start` | مرجوعی فاکتور پیش از شروع | مرجوعی <n> | هنوز در کابلان قابل تعیین تکلیف نیست. |

A return's title leaves out «فاکتور …» when it has no invoice. A number missing from Nosa is replaced by the reference. Return kinds link to the customer's account.

### `GET /finance/customer-account` gains `statement`

`obligations` stays as it is, for the settling dialogs.

```ts
statement: {
  rows: StatementRowView[];                 // by due date, then document number, then term order
  firm: StatementTotalsView; forecast: StatementTotalsView;
  invoicesWithoutTerms: { count: number; amount: number };
}
StatementRowView = AccountObligationView & {
  kind: 'firm' | 'forecast';                // a forecast's settled and released are 0
  state: 'open' | 'overdue' | 'settled';
  counted: boolean;                         // false: not this customer's now, or its document is not in Nosa
}
StatementTotalsView = { amount: number; settled: number; released: number; stillOwed: number; overdue: number }   // counted rows only
```

`firm.stillOwed` equals `firmOutstanding`. `amount` = `settled` + `released` + `stillOwed`.

### `GET /finance/cheques`

```ts
{
  receivedFrom: string;                                 // the start date
  today: string;                                        // today in Tehran
  mismatchedLines: { count: number; amount: number };
  items: ChequeListItemView[];                          // by dueDate, then number (numeric), then reference
}
ChequeListItemView = {
  reference: string; number: string;
  customer: { detailCode: string; name: string | null };
  receivedOn: string; dueDate: string; amount: number;
  unallocated: number;                                  // 0 while a bounce is in force or it is set aside
  state: ChequeState; bouncedOn: string | null;
  setAside: boolean; flag: BouncedChequeFlag | null;
}
```

### UI

- **`/finance/follow-ups`**, menu item, page title and `h1` «پیگیری‌ها», after «تراز فروش». Selects «مشتری» (with «همه مشتریان») and «نوع» (with «همه»). One expansion panel per kind, titled `<label>: <count> مورد، <amount> ریال`, holding the closing line and a table named by the label: «تاریخ», «مشتری», «شرح», «مبلغ». Address keys `customer`, `kind`. Empty: «موردی برای پیگیری نیست.»
- **Customer account:** the section and table «تعهدات قطعی» become «صورت‌حساب تعهدات»: «سررسید», «نوع» («قطعی», «پیش‌بینی»), «پیش‌فاکتور», «تعهد», «روش پرداخت», «مبلغ», «تسویه‌شده», «باقی‌مانده», «وضعیت» («باز», «سررسیدگذشته», «تسویه‌شده», with «در جمع نیامده» added when not counted). Above it, table «جمع تعهدات» with rows «قطعی» and «پیش‌بینی»: «مبلغ», «تسویه‌شده», «آزادشده», «باقی‌مانده», «سررسیدگذشته»; the column «آزادشده» only when something is released. The sentences of spec §5.2 verbatim: the first when credit or unallocated is above 0, the second when the count is above 0. Empty: «تعهدی ندارد.»
- **`/finance/cheques`**, menu item, page title and `h1` «چک‌های دریافتی», last under «مالی». Fields «مشتری», «سررسید از», «سررسید تا», «وضعیت چک» (with «همه»); button «پاک کردن بازه». Table «چک‌های دریافتی»: «سررسید», «شماره چک», «مشتری», «تاریخ دریافت», «مبلغ», «تخصیص‌نیافته», «وضعیت چک» (area 5's text), «هشدار». Totals: `<count> چک، <amount> ریال`, then the same for each state present as `<state>: …`, then «خارج از فرآیند فروش: …». Address keys `customer`, `from`, `to`, `state`: no `from` means today, an empty `from` means no start. Empty: «چکی با این مشخصات یافت نشد.» The two sentences of spec §5.3 verbatim, the first linking to `/finance/follow-ups?kind=cheque-mismatch` and hidden when the count is 0.
- Zero amounts show «—»; a missing customer or date shows «-».
- An unknown value in the address is ignored, as if absent.

---

### Task 1: Gherkin and roadmap (orchestrator; checkpoint)

**Files:**
- Create in `acceptance-tests/specs/finance/`: `follow-up.feature`, `customer-statement.feature`, `cheque-list.feature`
- Modify: `docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md` (§6 row 8 points to the spec; §9 «Next»: area 9 follows)

- [ ] **Step 1:** Write the features in Persian, tagged `@planned @task-finance-follow-up`, with the background and step wording of `sales-cash-plan.feature` (today is 1405/10/10) and the invoices of `invoices-without-proforma.feature`. Rules, one or more examples each:
  - **Follow-up:**
    1. The overdue prepayment, the unallocated receipts (one row, 35,000,000) and an invoice without terms are three groups, in that order, with counts and totals.
    2. Fully allocating the prepayment removes it; nothing else does.
    3. A pro-forma both mismatched and overdue is listed once, as a mismatch; one fully paid and then raised in Nosa is listed with no amount.
    4. An unconverted invoice; an expired, an expiring and an undated awaiting pro-forma. Approving the undated one takes it out of «تاریخ اعتبار ثبت‌نشده».
    5. A bounced cheque moves from «چک برگشتی» to «چک برگشتی در انتظار وصول» when the user decides so.
    6. An undecided return of a paid invoice is listed with the return's amount.
    7. Filtering by customer and by kind.
    8. The three finance roles see the page; the others don't.
  - **Statement:** spec §5.2's example, rows and totals; an obligation due today is «باز»; a paid one is «تسویه‌شده»; the sentence about invoices without terms, gone once their terms are saved; closing with a release shows «آزادشده».
  - **Cheque list:** opens on cheques due from today; clearing the range shows the earlier one; filters by customer, range and state, with totals; a set-aside cheque is counted apart; mismatched lines are announced; the roles.
- [ ] **Step 2:** Update the roadmap.
- [ ] **Step 3:** Checkpoint: the user and Sina approve, and Sina confirms the four points of spec §9. Nothing below starts before this.

### Task 2: One reading for the تراز and the follow-ups (backend-engineer)

**Files:**
- Create: `domain/value/sales-standing.ts` (the shapes), `application/queries/sales-standing.ts` (the reading) and its spec
- Modify: `domain/value/sales-plan.ts` and its spec, `application/queries/get-sales-plan/get-sales-plan.handler.ts`

**Interfaces:**
- Produces:

```ts
// sales-plan.ts: salesPlan()'s answer gains
readonly settledIssues: readonly PlanDecision[];  // amount 0n; kinds proforma-mismatch, proforma-missing, sales-invoice-mismatch, incomplete-terms

// domain/value/sales-standing.ts
export interface StandingProforma extends PlanProforma {
  readonly status: ProformaStatusName;                 // awaiting without a record
  readonly validUntil: CalendarDate | null;
  readonly flags: readonly ProformaFlag[];             // as the pro-forma list computes them
  readonly toConvert: readonly LinkedInvoice[];        // linked now, no active conversion, amountForProforma above 0
}
export interface StandingInvoice extends PlanInvoice { readonly flags: readonly InvoiceFlag[] } // terms in force
export interface StandingReturn {
  readonly status: 'undecided' | 'mismatched' | 'before-start';
  readonly number: string | null; readonly reference: string;
  readonly date: CalendarDate | null; readonly amount: bigint;   // when not in Nosa: what the decision applied
  readonly customer: PlanCustomer | null; readonly invoice: { reference: string; number: string | null } | null;
}
export interface SalesStanding {
  readonly today: CalendarDate;
  readonly proformas: readonly StandingProforma[];     // no longer held ones included, number null
  readonly invoices: readonly StandingInvoice[];
  readonly receipts: readonly PlanReceipt[];
  readonly returns: readonly StandingReturn[];
  readonly invoicesWithoutTerms: readonly UnlinkedInvoice[];
}

// application/queries/sales-standing.ts
export function readSalesStanding(sources: SalesStandingSources): Promise<SalesStanding>; // every customer; SalesStandingSources: the ports, readers and clock the handler injects today
```

- [ ] **Step 1: Write the failing `salesPlan` tests:** a mismatched pro-forma that owes nothing is one `settledIssues` item of `0n` and no decision; the same for a mismatched invoice and for incomplete terms with every obligation paid; a missing pro-forma is one with a paid active obligation, and nothing with none active; a bounced cheque that paid nothing is in neither; an issue that owes something is a decision only. Every existing test stays unchanged.
- [ ] **Step 2:** Run `src/modules/finance/domain/value/sales-plan.spec.ts`. Expected: FAIL. Implement. Run again. Expected: PASS.
- [ ] **Step 3:** Move the reading and joining out of `GetSalesPlanHandler` into `readSalesStanding`, leaving the handler the customer filter, `salesPlan` and the periods. Run the `get-sales-plan` handler spec. Expected: PASS, unchanged.
- [ ] **Step 4: Write the failing standing tests:** `flags` equal `ListProformasHandler`'s for the same data; `toConvert` leaves out converted invoices and those of 0; a return both undecided and flagged elsewhere is one entry; a mismatched return gone from the sales data keeps its decision's amount; each port method is called once with two customers present.
- [ ] **Step 5:** Run the spec. Expected: FAIL. Implement; the list handler and `readSalesStanding` share one function for the flags. Run `src/modules/finance`. Expected: PASS. Commit: `refactor(finance): one reading of where sales stand`.

### Task 3: The follow-up items (backend-engineer)

**Files:**
- Create: `domain/value/follow-ups.ts` and its spec

**Interfaces:**
- Consumes: `SalesStanding` and `salesPlan` (Task 2).
- Produces:

```ts
export const FOLLOW_UP_KINDS = [/* the contract's twenty, in its order */] as const;
export type FollowUpKind = (typeof FOLLOW_UP_KINDS)[number];
export interface FollowUp { readonly kind: FollowUpKind; readonly date: CalendarDate | null; readonly amount: bigint; readonly customer: PlanCustomer | null;
  readonly title: string; readonly proformaReference: string | null; readonly invoiceReference: string | null }
export function followUps(standing: SalesStanding): FollowUp[]; // calls salesPlan; sorted as the contract says
```

- [ ] **Step 1: Write the failing tests**, today 2026-12-31:

| Test | Given | Expect |
|---|---|---|
| `takes the plan's decisions as they are` | an overdue firm 30M and a bounced cheque 8M | `bounced-cheque` 8M, then `overdue-firm` 30M, with their due dates |
| `lists a paid pro-forma whose amount changed` | mismatched, owes 0 | `proforma-mismatch`, `0n` |
| `lists a return by its own amount, not the invoice's debt` | undecided return of 20M; its invoice owes 14M | one `undecided-return` of 20M, dated as the return |
| `lists the return of a paid invoice` | the same, owes 0 | one `undecided-return` of 20M |
| `lists two returns of one invoice apart` | 5M and 3M | two items |
| `lists each invoice to convert` | two invoices on a closed pro-forma | two `invoice-to-convert`, linked to the pro-forma |
| `lists an invoice without terms` | unlinked part 10M | `invoice-without-terms` 10M, linked to the invoice |
| `adds up a customer's unallocated receipts` | 20M cash, cheques of 8M and 7M, one mismatched line of 4M | one `unallocated-receipt` of 35M titled «3 دریافت», and one `cheque-mismatch` |
| `asks nothing for set-aside or bounced money` | one of each, nothing used | nothing |
| `lists expiry only while awaiting` | validity 2026-12-30, 2026-12-31 and 2027-01-04, awaiting; 2026-12-30, approved with complete terms | one `expired-proforma`, one `expiring-proforma` |
| `lists a missing validity date only while awaiting` | awaiting, approved, void, closed | one `no-validity-date` |
| `lists a missing detail code while it matters` | awaiting; approved; closed owing 5M; closed owing 0; void; an invoice with terms | four items; the invoice's amount is what it owes |
| `puts one document in each group that needs work` | an awaiting pro-forma with neither code nor validity date | both kinds, once each |
| `sorts by kind, date, then amount` | mixed | the contract's order, null dates last |

- [ ] **Step 2:** Run `src/modules/finance/domain/value/follow-ups.spec.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement. The plan's own `undecided-return` and `return-mismatch` decisions are dropped in favour of `standing.returns`; unallocated money comes from the plan's entries.
- [ ] **Step 4:** Run it again. Expected: PASS. Commit: `feat(finance): decide what needs follow-up`.

### Task 4: The statement (backend-engineer)

**Files:**
- Create: `domain/value/customer-statement.ts` and its spec
- Modify: `domain/service/sales-documents.port.ts`, `infrastructure/nosa/unlinked-invoices.sql.ts`, `infrastructure/nosa/nosa-sales-documents.ts`, `infrastructure/testing/in-memory-sales-documents.ts` and its spec, `application/support/stub-sales-documents.ts`, `application/queries/get-customer-account/` and its spec, `application/queries/customer-account.read-model.ts`

**Interfaces:**
- Produces:

```ts
// SalesDocuments: one customer's part of invoicesWithoutProformaSince
invoicesWithoutProformaOf(detailCode: string, start: FinanceStartDate): Promise<UnlinkedInvoice[]>;

// customer-statement.ts
export type StatementState = 'open' | 'overdue' | 'settled';
export interface StatementLine { readonly kind: ObligationKind; readonly dueDate: CalendarDate; readonly amount: bigint; readonly settled: bigint; readonly released: bigint; readonly counted: boolean }
export interface StatementTotals { readonly amount: bigint; readonly settled: bigint; readonly released: bigint; readonly stillOwed: bigint; readonly overdue: bigint }
export function statementState(line: StatementLine, today: CalendarDate): StatementState;
export function statementTotals(lines: readonly StatementLine[], today: CalendarDate): { firm: StatementTotals; forecast: StatementTotals };
```

- [ ] **Step 1: Write the failing pure tests:**
  - spec §5.2's example, on 2026-12-31: firm 30M (settled 13M, due 2026-12-06), 7M and 7M ahead; forecasts 28M and 28M → firm `{ 44M, 13M, 0, 31M, 17M }`, forecast `{ 56M, 0, 0, 56M, 0 }`;
  - due today is `open`; due yesterday is `overdue`, or `settled` when nothing is owed;
  - 30M with 6M settled and 24M released is `settled` and adds 24M to `released`;
  - an uncounted line is in no total.
- [ ] **Step 2:** Run the spec. Expected: FAIL. Implement. Run again. Expected: PASS.
- [ ] **Step 3: Write the failing read tests.** In-memory source: only that customer's invoices, with 3b's amounts. Handler:
  - rows hold active firm and forecast obligations of pro-formas and invoices, in the contract's order, and none that are out;
  - `firm.stillOwed` equals `firmOutstanding`, with and without an uncounted row;
  - a row settled by this account but now another customer's has `counted: false`;
  - `invoicesWithoutTerms` leaves out an invoice with terms in force;
  - `obligations` is unchanged, with no forecast in it;
  - `invoicesWithoutProformaOf` is called once, and `invoicesWithoutProformaSince` never.
- [ ] **Step 4:** Run them. Expected: FAIL. Implement. In Nosa the new read is 3b's shared query with `<filter>` = `a.art_Date >= CAST(@start AS date) AND d.det_Code = @detailCode`, so its `_InvCenters` and `_Dets` joins move inside the CTE. Run again. Expected: PASS.
- [ ] **Step 5:** Run `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): a customer's statement of obligations`.

### Task 5: The cheque list (backend-engineer)

**Files:**
- Create: `application/queries/list-cheques/` (query, handler, spec), `application/queries/cheque.read-model.ts`

**Interfaces:**
- Consumes: `receiptsSince`, `CustomerAccountReader.all`, area 5's `bouncedChequeFlag`, `CustomerAccount.isAwaiting` and `receiptAmounts`.
- Produces: `new ListChequesQuery()` answering the contract's shape in domain types.

- [ ] **Step 1: Write the failing handler tests:** cash receipts are left out; each state is passed through with its bounce date; order by due date, then number read as a number; `unallocated` after an allocation and a move to credit, and 0 when bounced or set aside; both flags; a mismatched line is counted in `mismatchedLines` and isn't an item; a receipt from before the start date is left out even when the source answers it, while a cheque due before it is kept; the accounts and the receipts are read once each and nothing else is.
- [ ] **Step 2:** Run the spec. Expected: FAIL. Implement. Run again. Expected: PASS. Commit: `feat(finance): list the received cheques`.

### Task 6: Over HTTP (backend-engineer)

**Files:**
- Create: `application/queries/list-follow-ups/` (query, handler, spec); `infrastructure/http/controllers/follow-up/` and `infrastructure/http/controllers/cheque/`, each with its controller and `dto/`; `infrastructure/follow-up.http.spec.ts`
- Modify: `application/queries/index.ts`, `infrastructure/http/controllers/index.ts`, `infrastructure/http/controllers/customer-account/dto/customer-account.view.ts`, the customer account HTTP spec, `backend/docs/openapi.*` (generated)

**Interfaces:**
- Consumes: Tasks 2–5. Produces: the pinned contract.

- [ ] **Step 1: Write the failing tests.** Handler: every amount that is a decision in `GetSalesPlanQuery`'s answer, apart from the return kinds, is in the follow-ups with the same kind, amount and links. HTTP: each 200 in the contract's shape, `statement` included; 403 for a role outside finance; 401 signed out; 503 when the source is unreachable.
- [ ] **Step 2:** Run them. Expected: FAIL. Implement; amounts go through area 6's `exactRials`. Run again. Expected: PASS.
- [ ] **Step 3:** Run `make generate-swagger && make sync-api-contract`, `make backend/lint`, `make lint-architecture`, `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): follow-ups, statement and cheques over HTTP`.

### Task 7: The follow-up page (frontend-engineer, after Task 6)

**Files:**
- Create: `frontend/src/app/core/finance/follow-ups-gateway.ts`; in `frontend/src/app/features/finance/`: `follow-ups-page.{ts,html,scss}`, `follow-up-labels.ts`; a `.spec.ts` for each
- Modify: `frontend/src/app/app.routes.ts`, `frontend/src/app/core/identity/navigation.ts` and its spec, `frontend/a11y/accessibility.spec.ts`

- [ ] **Step 1: Write the failing tests:**
  - labels: the twenty kinds, each with its closing line, verbatim;
  - groups only for kinds present, in the answer's order, with count and total under the current filter; a total of 0 shows «—»;
  - the first group is open; a chosen kind shows alone and open;
  - each row's link: a pro-forma, an invoice, an account with its code as one segment, or none;
  - the customer filter offers each customer once, by name, then code; one with no name is offered by its code; items with no customer show only under «همه مشتریان»;
  - filters are written to the address and read from it; an unknown kind, or a customer with no items, counts as absent;
  - changing a filter sends no request; a 503 shows the Nosa banner with a retry; the empty text;
  - navigation: second under «مالی», for the three roles, only while finance is on.
- [ ] **Step 2:** Run them. Expected: FAIL. Implement with `mat-expansion-panel`, `SearchableSelect` and `PagedRows` (10 a page in each group). Run again. Expected: PASS.
- [ ] **Step 3:** Add the page, filled, to the accessibility spec with a stub for `/api/finance/follow-ups`. Run `make frontend/run-unit-tests`, `make frontend/lint`, `make lint-styles`. Expected: green. Commit: `feat(finance): follow-up page`.

### Task 8: The statement and the cheque page (frontend-engineer, after Task 6)

**Files:**
- Create: `frontend/src/app/core/finance/cheques-gateway.ts`; in `frontend/src/app/features/finance/`: `cheques-page.{ts,html,scss}`, `customer-statement.ts` (the section, a presentational component); a `.spec.ts` for each
- Modify: `customer-account-page.ts` and its spec, `account-labels.ts`, `frontend/src/app/core/finance/customer-accounts-gateway.ts`, `app.routes.ts`, `navigation.ts` and its spec, `frontend/a11y/accessibility.spec.ts`

- [ ] **Step 1: Write the failing statement tests:** the contract's columns, kinds and states; the totals table, and «آزادشده» only when something is released; «در جمع نیامده»; each sentence, and when it is hidden; the empty text; the settling dialogs still offer firm obligations only, from `obligations`.
- [ ] **Step 2: Write the failing cheque tests:**
  - opens on cheques due from the answer's `today`, that day included; «پاک کردن بازه» shows all;
  - filters by customer, range and state together, with no request; totals together, by state, and set-aside apart;
  - with a state chosen and matching cheques outside the range, the empty text is followed by «<n> چک با این وضعیت بیرون بازه است.» beside «پاک کردن بازه»;
  - the address: no `from`, an empty `from`, a bad date, an unknown state;
  - an unordered range shows its error and an empty table;
  - the mismatch sentence with its link, hidden at 0; the start-date sentence; a 503 with a retry;
  - navigation: last under «مالی».
- [ ] **Step 3:** Run them. Expected: FAIL. Implement, reusing `dateRangeSchema`, `PagedRows` and area 5's cheque state text. Run again. Expected: PASS.
- [ ] **Step 4:** Add the cheque page and an account with a statement to the accessibility spec. Run Task 7 Step 3's commands. Expected: green. Commit: `feat(finance): customer statement and cheque list`.

### Task 9: Automate the scenarios (qa-engineer, parallel with Tasks 2–8)

**Files:**
- Create: `acceptance-tests/step-definitions/finance/follow-up.steps.ts`, `acceptance-tests/screenplay/finance/follow-up.ts`, page objects for the two new pages in `acceptance-tests/screenplay/ui/`
- Modify: `acceptance-tests/screenplay/ui/customer-account-page.ts`, `acceptance-tests/screenplay/finance/receipts-and-credit.ts`, `scripts/acceptance-scope/areas.json` through the orchestrator (the new page objects belong to `finance`), the three features (untag)

- [ ] **Step 1:** Automate the features. Nosa's data goes through the testing endpoints and earlier decisions through the API; what the three pages show goes through the UI. Reuse the finance steps and define none twice.
- [ ] **Step 2:** The existing step «تعهدات قطعی حساب مشتری … به صورت زیر باشد» now reads the rows of «صورت‌حساب تعهدات» whose «نوع» is «قطعی». Its wording and tables don't change. Do the same for 3b's «… خالی باشد».
- [ ] **Step 3:** Run `make acceptance-tests/typecheck` and `make acceptance-tests/lint`. Expected: green.
- [ ] **Step 4:** After Task 8, dispatch a scoped run with `-f paths="specs/finance" -f acceptance-only=true` until every scenario passes. Remove the two tags. Commit: `test(finance): follow-ups, statement and cheque list`.

### Task 10: Guardrails, docs and staging (orchestrator)

- [ ] **Step 1:** Run `make fix-violations`, then the wip branch's CI run (scoped if `make acceptance-scope` allows). Expected: green. Then a review, with Tasks 2 and 3 read closely.
- [ ] **Step 2:** Update the finance parts of the root, backend module and frontend `CLAUDE.md`, and the roadmap's §9 (area 8 done, 9 next).
- [ ] **Step 3: By hand on staging, with the user:**
  - run the new customer query on Nosa for one customer, and compare its rows with that customer's in 3b's list;
  - compare the follow-ups' common kinds with the تراز's «نیازمند تعیین تکلیف»: same counts and amounts;
  - compare one coming month of the cheque list with the تراز's «چک‌های دریافتی» for it, and explain any difference by bounced or set-aside cheques;
  - go through the first day's list with Sina and see whether the order of the groups suits them.

---

## Building the agreed scenarios

The stakeholder agreed the scenarios on 2026-12-22, and they are already written, so **Task 1 Step 1 and
its checkpoint (Step 3) are done**; Task 1 Step 2 (the roadmap) still runs. The spec's "Scenarios" table
lists three new feature files, each tagged `@planned @task-finance-follow-up` on its feature line. Nothing
existing is replaced or removed. Their pending steps are in
`acceptance-tests/step-definitions/finance/finance-follow-up.planned.steps.ts`.

### Task 11: Make the follow-up scenarios pass (qa-engineer, with Task 9)

**Files:**
- Modify: `acceptance-tests/specs/finance/follow-up.feature`
- Modify: `acceptance-tests/step-definitions/finance/follow-up.steps.ts` (Task 9), `acceptance-tests/step-definitions/finance/finance-follow-up.planned.steps.ts`

- [ ] **Step 1:** Replace each pending definition used by `follow-up.feature` («… پیگیری‌ها را مشاهده می کند», «پیگیری‌های مشتری / نوع …», «… تلاش می کند پیگیری‌ها را مشاهده کند», «گروه‌های پیگیری …», «موارد پیگیری …», «راهنمای گروه …», «پیگیری‌ها گروه … (ن)داشته باشد», «پیش‌فاکتور … در پیگیری‌ها نباشد», «پیگیری‌ها نمایش داده نشود») by real ones, with parameters (`{actor}`, `{string}`) instead of one literal per persona or value. Delete each literal from the planned file as its real definition lands, so no step is defined twice.
- [ ] **Step 2:** Every other step of the file is defined already (finance areas 1–7b). Reuse them; define none twice.
- [ ] **Step 3:** Run the feature with a scoped acceptance run. Expected: PASS. Then remove `@planned @task-finance-follow-up` from its feature line.

### Task 12: Make the statement scenarios pass (qa-engineer, with Task 9)

**Files:**
- Modify: `acceptance-tests/specs/finance/customer-statement.feature`
- Modify: `acceptance-tests/screenplay/ui/customer-account-page.ts`, the finance step definitions, `finance-follow-up.planned.steps.ts`

- [ ] **Step 1:** Replace the pending «صورت‌حساب تعهدات آن …», «جمع تعهدات (قطعی) آن …», «وضعیت … در صورت‌حساب تعهدات آن …», the statement's «پیغام …» sentences and the two Givens (an allocation to «قسط 1 فاکتور "10800"» from receipt 570, and closing 1405090801 with its reason) by real definitions. The allocation to an invoice's instalment and the closing step may already be general in 3b's and 7b's real definitions by then: use those and delete the literals.
- [ ] **Step 2:** Do Task 9 Step 2 (the existing «تعهدات قطعی حساب مشتری …» steps read the «قطعی» rows of «صورت‌حساب تعهدات»).
- [ ] **Step 3:** Run the feature, then `specs/finance/receipts-and-credit.feature`, `invoices-without-proforma.feature` and `sales-returns.feature`. Expected: PASS. Remove `@planned @task-finance-follow-up` from the feature line.

### Task 13: Make the cheque-list scenarios pass (qa-engineer, with Task 9)

**Files:**
- Modify: `acceptance-tests/specs/finance/cheque-list.feature`
- Modify: the new cheque page object (Task 9), the finance step definitions, `finance-follow-up.planned.steps.ts`

- [ ] **Step 1:** Replace the pending «… چک‌های دریافتی را مشاهده می کند» and its customer, range, state and «بدون بازه سررسید» forms, «چک‌ها به صورت زیر باشد», «جمع چک‌ها …», «جمع وضعیت …», «جمع "خارج از فرآیند فروش" …», «شماره چک‌ها به ترتیب …», «چک … (با نشان …) در فهرست (ن)باشد», the page's «پیغام …» sentences, «فهرست چک‌های دریافتی نمایش داده نشود» and the role outlines by real definitions. «و وقتی فرهادی چک‌های دریافتی با وضعیت … را مشاهده می کند» parses as an «و» step whose text starts with «وقتی»; give it its own expression delegating to the same task.
- [ ] **Step 2:** The Given «اینکه گردش چک "594300" … برگشت 1405/10/06» joins area 5's cheque-movement step if that is general by then; otherwise define it with `{string}`s and delete the literal.
- [ ] **Step 3:** Run the feature. Expected: PASS. Remove `@planned @task-finance-follow-up` from the feature line.

### Task 14: Close out the planned steps (orchestrator)

- [ ] **Step 1:** `finance-follow-up.planned.steps.ts` is empty of definitions: delete it.
- [ ] **Step 2:** `grep -r "@task-finance-follow-up" acceptance-tests/specs` finds nothing.
- [ ] **Step 3:** Run `make acceptance-tests/typecheck`, `make acceptance-tests/lint` and a scoped run of `specs/finance`. Expected: green, no pending or ambiguous step.

Must be finished first: #183, #184, #185, #186, #187
