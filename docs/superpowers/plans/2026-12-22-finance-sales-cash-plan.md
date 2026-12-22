# Finance area 6 (sales cash plan) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this repo, `/develop-feature` and the three project agents do the work (root `CLAUDE.md`).

**Goal:** One read-only page showing, per Jalali month or day, what sales brought in, which cheques fall due, and what is owed for certain or only forecast, with everything left out listed.

**Architecture:** One query reads each source once (Nosa through the sales-data port, finance's own records through their readers). A pure domain function turns them into dated entries and decision items, and a period value splits the range. The answer carries the entries with the rows, so the page opens any figure without a second read.

**Tech Stack:** NestJS, CQRS, Prisma, `mssql`, `date-fns-jalali`; Angular Material; Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-22-finance-sales-cash-plan-design.md`

## Global Constraints

- **Area 5 (`2026-12-22-finance-cheques.md`) is built first.** This plan uses its `ChequeStanding`, `bouncedChequeFlag`, `CustomerAccount.isAwaiting` and three-argument `receiptAmounts`.
- Nothing is written: no table, migration, event or audit entry.
- No test reaches Nosa (D9). Nosa's tables appear only in `infrastructure/nosa/`, and every amount there goes through `inRials()`.
- One Nosa query per source per request, never one per customer or period.
- Money is `bigint` Rial until the HTTP view.
- "Today" is `CalendarDate.inTehranOf(clock.now())`.
- Roles: `FINANCE_ROLES`.
- Persian, RTL, Jalali, `cablan-design-system`.
- Each agent works only in its own project and reads that project's `CLAUDE.md` first.
- Open a board issue for area 6 and name it in every commit.
- Heavy checks run in CI only on this machine (`CLAUDE.local.md`).

Paths below are relative to `backend/src/modules/finance/` in Tasks 2–5, unless they start with a project name.

**Run one backend spec** (from `backend/`): `docker compose run --rm --no-deps app npx jest <path>`
**Run one frontend spec** (from `frontend/`): `docker compose run --rm app npx ng test --watch=false --include=<path>`

## Review Focus

- **An obligation due today** is still in the plan, not overdue; one due yesterday is not in it. Test in Task 4.
- **A pro-forma that is both mismatched and overdue** is listed once, as a mismatch. Test in Task 4.
- **A cheque with a wrong year in Nosa** (due in 1505) must not produce a thousand rows. Tests in Tasks 3 and 5.
- **A receipt moved to another customer in Nosa** counts once, under the new customer, and is listed under the old one. Test in Task 5.
- **Changing the customer while a dialog or an old answer is showing:** a figure must never open another customer's records. Test in Task 6.

## Pinned contract

**`GET /finance/sales-plan`** — query:

| Parameter | Values | Default |
|---|---|---|
| `by` | `month`, `day` | `month` |
| `from`, `to` | ISO dates | see below |
| `detailCode` | a customer's detail code | every customer |

Defaults, applied after the customer filter:
- `from`: the first day of the current Jalali month.
- `to`, by day: the last day of `from`'s Jalali month.
- `to`, by month: the last day of the later of `from`'s month and the month of the last entry, at most 120 months from `from`'s month.

By month, `from` and `to` are widened to whole Jalali months.

Refused, 400:
- `sales-plan-range-invalid` «پایان بازه نباید پیش از آغاز آن باشد.»
- `sales-plan-range-too-long` «بازه گزارش حداکثر 120 ماه یا 366 روز است.»

503 `sales-data-unavailable` as elsewhere. An unknown `detailCode` answers an empty plan.

**`SalesPlanView`:**

```ts
{
  by: 'month' | 'day';
  from: string; to: string;              // ISO, as applied
  dataUntil: string | null;              // the last entry's date, whatever the range
  rows: { from: string; to: string; received: number; cheques: number; firm: number; forecast: number; unallocated: number }[];
  totals: { received: number; cheques: number; firm: number; forecast: number; unallocated: number };
  entries: SalesPlanEntryView[];         // in the range; by date, then column, then title
  decisions: SalesPlanDecisionView[];    // no range; by kind in the order below, then dueDate, then title
  waiting: { unallocated: number; credit: number };        // no range
  invoicesWithoutProforma: { count: number; amount: number };  // no range
  customers: { detailCode: string; name: string | null }[];    // never filtered; by name, then code
}
SalesPlanEntryView = {
  column: 'received' | 'cheques' | 'firm' | 'forecast';
  date: string; amount: number; unallocated: number;       // unallocated is 0 for firm and forecast
  customer: { detailCode: string; name: string | null } | null;
  title: string; chequeState: ChequeState | null; proformaReference: string | null;
}
SalesPlanDecisionView = {
  kind: DecisionKind; dueDate: string | null; amount: number;
  customer: { detailCode: string; name: string | null } | null;
  title: string; proformaReference: string | null;
}
```

`proformaReference` is set where the item links to a pro-forma. When it is null and there is a customer, it links to the customer's account. A `proforma-missing` item has neither.

**`DecisionKind`**, in this order, with its label:
`overdue-firm` «تعهد قطعی سررسیدگذشته» | `overdue-forecast` «پیش‌بینی سررسیدگذشته» | `bounced-cheque` «چک برگشتی» | `bounced-cheque-awaiting` «چک برگشتی در انتظار وصول» | `cheque-mismatch` «مغایرت چک» | `receipt-mismatch` «مغایرت دریافت» | `proforma-mismatch` «مغایرت پیش‌فاکتور» | `proforma-missing` «پیش‌فاکتور یافت نشد» | `incomplete-terms` «شرایط تسویه ناقص».

**Titles:** an obligation's is `<obligationTitle> · <pro-forma number>`; a cheque's is `receiptLabel`, any other receipt's is its description in Nosa, or `receiptLabel` when it has none (amended while building: the agreed scenario shows the description); a pro-forma item's is `پیش‌فاکتور <number>`, or `پیش‌فاکتور <reference>` when it is missing.

**`dueDate` of a decision:** the obligation's, for the two overdue kinds; the cheque's, for the two bounced kinds; null otherwise.

**UI:**
- Route `/finance/sales-plan`, page title and `h1` «تراز فروش», first page under «مالی».
- Toggle group «دوره گزارش» with «ماهانه» and «روزانه»; fields «مشتری», «از تاریخ», «تا تاریخ»; button «پاک کردن بازه».
- Table «تراز فروش»: «دوره», «وصول‌شده», «چک‌های دریافتی», «تعهد قطعی», «تعهد پیش‌بینی», «تخصیص‌نیافته», with a footer row «جمع». Zero shows «—».
- A figure's button is named `<column> <period>: <amount> ریال`. Its dialog is titled `<column> · <period>` and holds a table «جزئیات»: «تاریخ», «مشتری», «شرح», «وضعیت چک», «مبلغ», «تخصیص‌نیافته».
- Table «نیازمند تعیین تکلیف»: «نوع», «مشتری», «شرح», «سررسید», «مبلغ». Above it, each kind present as `<label>: <count> مورد، <amount> ریال`. Empty: «موردی برای تعیین تکلیف نیست.»
- Beyond the range, when `dataUntil > to`: «داده‌های تراز تا <date> ادامه دارد.»
- The sentences of spec §4.2 and §4.5, verbatim. The first is hidden when both totals are 0, the invoices' when the count is 0.

**Seeding:** an invoice in `POST /testing/finance/invoices` gains `customer?: { detailCode, name } | null`, absent meaning null.

---

### Task 1: Gherkin (orchestrator; checkpoint)

**Files:**
- Create: `acceptance-tests/specs/finance/sales-cash-plan.feature`
- Modify: `docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md` (§6 row 6 narrowed to the spec; §9 "Next": 3b after this)

- [ ] **Step 1:** Write the feature in Persian, tagged `@planned @task-finance-sales-cash-plan`, with the background and step wording of `receipts-and-credit.feature` (today is 1405/10/10). Rules, one or more examples each:
  1. By month: a deposit counts in its receipt's month, each cheque in its due date's month, a converted invoice's instalments as firm, the remaining forecasts as forecast, with totals.
  2. By day: the same amounts on their days, and a day with nothing still has its row.
  3. Allocating a receipt or moving it to credit changes neither «وصول‌شده» nor «چک‌های دریافتی»; an allocation lowers what is owed.
  4. A passed-on cheque counts on its due date; a bounced one counts nowhere and is listed; once cashed it counts again.
  5. The prepayment due 1405/09/15 isn't in the plan and is listed as «تعهد قطعی سررسیدگذشته» with 30,000,000.
  6. A pro-forma whose Nosa amount changed leaves the plan and is listed as «مغایرت پیش‌فاکتور».
  7. One customer: only that customer's amounts and items.
  8. Opening a figure lists the records that add up to it.
  9. An invoice without a pro-forma is announced with its count and amount.
  10. The three finance roles see the page; the other roles don't.
- [ ] **Step 2:** Update the roadmap's two places.
- [ ] **Step 3:** Checkpoint: the user and Sina approve the feature, and Sina confirms the four points of spec §9. Nothing below starts before this.

### Task 2: Invoices without a pro-forma (backend-engineer)

**Files:**
- Create: `domain/value/unlinked-invoice.ts`, `infrastructure/nosa/unlinked-invoices.sql.ts`
- Modify: `domain/service/sales-documents.port.ts`, `infrastructure/nosa/nosa-sales-documents.ts`, `infrastructure/testing/in-memory-sales-documents.ts`, `infrastructure/testing/dto/seed-proformas.dto.ts`, `infrastructure/testing/finance-testing.controller.ts`, `application/support/stub-sales-documents.ts`
- Test: `infrastructure/testing/in-memory-sales-documents.spec.ts`

**Interfaces:**
- Produces:

```ts
export interface UnlinkedInvoice {
  readonly reference: string;
  readonly number: string;
  readonly date: CalendarDate;
  readonly customer: ProformaCustomer | null;
  readonly amount: bigint;   // its lines with no series-20 pro-forma, above 0
}
// SalesDocuments
invoicesWithoutProformaSince(start: FinanceStartDate): Promise<UnlinkedInvoice[]>;
// StubSalesDocuments
leavesUnlinked(...invoices: UnlinkedInvoice[]): void;
```

- [ ] **Step 1: Write the failing tests** in the in-memory spec, each seeding its own invoices:
  - `answers an invoice with no line whole`: total 50,000,000, no lines → amount `50_000_000n`, with its customer.
  - `answers the rest of a partly linked invoice`: total 30,000,000, a line of 20,000,000 for a series-20 pro-forma → `10_000_000n`.
  - `counts a line of another series as unlinked`: a line of 5,000,000 for a series-10 pro-forma, total 5,000,000 → `5_000_000n`.
  - `leaves out a fully linked invoice, and one before the start` → `[]`.
- [ ] **Step 2:** Run `src/modules/finance/infrastructure/testing/in-memory-sales-documents.spec.ts`. Expected: FAIL, no such method.
- [ ] **Step 3:** Implement the port method, the in-memory answer (total less the lines naming a held series-20 pro-forma), the seed field and the stub.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5: Add the Nosa query** as `INVOICES_WITHOUT_PROFORMA_SINCE_SQL`. It was run on Nosa on 2026-12-22: 88 rows, 1.5 seconds.

```sql
SELECT CONVERT(varchar(40), s.sart_Key) AS reference, CONVERT(nvarchar(40), s.sart_Series) AS number,
       CONVERT(char(10), a.art_Date, 23) AS date,
       CASE WHEN d.det_Key IS NULL THEN 0 ELSE 1 END AS customerKnown,
       d.det_Code AS detailCode, d.det_Name AS customerName,
       <inRials(SUM(price − direct discount + direct tax + direct fare, each ISNULLed to 0))> AS amount
FROM dbo._SalesArts AS s
JOIN dbo._Arts AS a              ON a.art_Key = s.sart_ArtKey
JOIN dbo._SalesTranses AS st     ON st.str_ArtKey = s.sart_ArtKey
LEFT JOIN dbo._InvCenters AS ic  ON ic.ic_Key = s.sart_CustKey
LEFT JOIN dbo._Dets AS d         ON d.det_Key = ic.ic_DetKey
WHERE s.sart_DocKind = 0 AND a.art_Date >= CAST(@start AS date)
  AND NOT EXISTS (
    SELECT 1 FROM dbo._InvTranses AS it
    JOIN dbo._InvPreTranses AS ip   ON ip.iptr_Key = it.itr_InvPreTransKey
    JOIN dbo._ProformaTranses AS pt ON pt.prtr_Key = ip.iptr_ProformaTransKey
    JOIN dbo._Proformas AS pr       ON pr.pr_Key = pt.prtr_ProformaKey
    WHERE it.itr_Key = st.str_InvTransKey AND pr.pr_Series = @series)
GROUP BY s.sart_Key, s.sart_Series, a.art_Date, d.det_Key, d.det_Code, d.det_Name
```

  Map it as `toInvoice` and `readProforma` do, and leave out rows of 0 or less.
- [ ] **Step 6:** Run `make backend/lint` and `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): read the invoices that have no pro-forma`.

### Task 3: Jalali periods (backend-engineer)

**Files:**
- Create: `domain/value/plan-periods.ts`, `domain/value/plan-periods.spec.ts`, `domain/exceptions/sales-plan-range-invalid.exception.ts`, `domain/exceptions/sales-plan-range-too-long.exception.ts`

**Interfaces:**
- Produces:

```ts
export const PLAN_PERIOD_UNITS = ['month', 'day'] as const;
export type PlanPeriodUnit = (typeof PLAN_PERIOD_UNITS)[number];
export interface PlanPeriod { readonly from: CalendarDate; readonly to: CalendarDate }
export function jalaliMonthOf(date: CalendarDate): PlanPeriod;
export function planPeriods(unit: PlanPeriodUnit, asked: { from: CalendarDate | null; to: CalendarDate | null }, today: CalendarDate, dataUntil: CalendarDate | null): PlanPeriod[];
```

- [ ] **Step 1: Write the failing tests** (`day()` is `CalendarDate.fromString`; today is 2026-12-31, 1405/10/10):

```ts
const spans = (periods: PlanPeriod[]) => periods.map((p) => [p.from.asString(), p.to.asString()]);
const OPEN = { from: null, to: null };

it('runs by month from this Jalali month to the last one with data, across the year', () => {
  expect(spans(planPeriods('month', OPEN, TODAY, day('2027-03-21')))).toEqual([
    ['2026-12-22', '2027-01-20'],
    ['2027-01-21', '2027-02-19'],
    ['2027-02-20', '2027-03-20'], // Esfand 1405: 29 days
    ['2027-03-21', '2027-04-20'],
  ]);
});

it.each([null, day('2026-10-05')])('is this month alone when nothing lies ahead (%s)', (until) => {
  expect(spans(planPeriods('month', OPEN, TODAY, until))).toEqual([['2026-12-22', '2027-01-20']]);
});

it('widens a range by month to whole months', () => {
  const asked = { from: day('2026-12-31'), to: day('2027-01-21') };
  expect(spans(planPeriods('month', asked, TODAY, null))).toEqual([['2026-12-22', '2027-01-20'], ['2027-01-21', '2027-02-19']]);
});

it('runs by day over this Jalali month, whatever lies ahead', () => {
  const days = spans(planPeriods('day', OPEN, TODAY, day('2027-03-21')));
  expect(days).toHaveLength(30);
  expect(days[0]).toEqual(['2026-12-22', '2026-12-22']);
  expect(days[29]).toEqual(['2027-01-20', '2027-01-20']);
});

it('stops a default range at 120 months, however far the data goes', () => {
  expect(planPeriods('month', OPEN, TODAY, day('2126-12-31'))).toHaveLength(120);
});

it('refuses a range that ends before it starts', () => {
  expect(() => planPeriods('day', { from: day('2027-01-02'), to: day('2027-01-01') }, TODAY, null)).toThrow(SalesPlanRangeInvalid);
});

it('takes 366 days and refuses 367', () => {
  const asked = (days: number) => ({ from: TODAY, to: TODAY.plusDays(days - 1) });
  expect(planPeriods('day', asked(366), TODAY, null)).toHaveLength(366);
  expect(() => planPeriods('day', asked(367), TODAY, null)).toThrow(SalesPlanRangeTooLong);
});

it('refuses an asked range of 121 months', () => {
  expect(() => planPeriods('month', { from: TODAY, to: day('2036-12-31') }, TODAY, null)).toThrow(SalesPlanRangeTooLong);
});
```

- [ ] **Step 2:** Run `src/modules/finance/domain/value/plan-periods.spec.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement with `date-fns-jalali`, building local dates from the calendar fields as `maintenance/domain/value/jalali-date-text.ts` does. Check the length before building the list. `from` after a defaulted `to` can't happen; `to` before a defaulted `from` is `SalesPlanRangeInvalid`.
- [ ] **Step 4:** Run it again. Expected: PASS. Commit: `feat(finance): Jalali periods for the sales plan`.

### Task 4: The plan's rules (backend-engineer)

**Files:**
- Create: `domain/value/sales-plan.ts`, `domain/value/sales-plan.spec.ts`

**Interfaces:**
- Consumes: `Receipt` and `receiptLabel`; `ChequeState`, `BouncedChequeFlag` (area 5).
- Produces:

```ts
export type PlanColumn = 'received' | 'cheques' | 'firm' | 'forecast';
export const DECISION_KINDS = [/* the contract's nine, in its order */] as const;
export type DecisionKind = (typeof DECISION_KINDS)[number];
export interface PlanCustomer { readonly detailCode: string; readonly name: string | null }

export interface PlanObligation { readonly title: string; readonly kind: ObligationKind; readonly dueDate: CalendarDate; readonly stillOwed: bigint } // active ones only
export interface PlanProforma {
  readonly reference: string;
  readonly number: string | null;          // null: the sales data no longer holds it
  readonly customer: PlanCustomer | null;
  readonly finalAmount: bigint;
  readonly mismatched: boolean;            // obligations-, invoice- or customer-mismatch
  readonly termsIncomplete: boolean;
  readonly obligations: readonly PlanObligation[];
}
export interface PlanReceipt {
  readonly reference: string;
  readonly receipt: Receipt | null;        // null: not held as this customer's
  readonly customer: PlanCustomer;
  readonly used: bigint;                   // allocated + moved to credit
  readonly unallocated: bigint;
  readonly setAside: boolean;
  readonly bouncedFlag: BouncedChequeFlag | null;
}
export interface PlanEntry { readonly column: PlanColumn; readonly date: CalendarDate; readonly amount: bigint; readonly unallocated: bigint; readonly customer: PlanCustomer | null; readonly title: string; readonly chequeState: ChequeState | null; readonly proformaReference: string | null }
export interface PlanDecision { readonly kind: DecisionKind; readonly dueDate: CalendarDate | null; readonly amount: bigint; readonly customer: PlanCustomer | null; readonly title: string; readonly proformaReference: string | null }
export interface PlanAmounts { readonly received: bigint; readonly cheques: bigint; readonly firm: bigint; readonly forecast: bigint; readonly unallocated: bigint }

export function salesPlan(sources: { today: CalendarDate; proformas: readonly PlanProforma[]; receipts: readonly PlanReceipt[] }): { entries: PlanEntry[]; decisions: PlanDecision[] }; // sorted as the contract says
export function planAmounts(entries: readonly PlanEntry[]): PlanAmounts;
```

- [ ] **Step 1: Write the failing tests**, with small builders for a pro-forma, an obligation and a receipt; today is 2026-12-31. For each, assert the whole `entries` and `decisions`:

| Test | Given | Expect |
|---|---|---|
| `counts a deposit whole on its date` | 20M cash, 13M used, 7M unallocated | `received` 20M, unallocated 7M |
| `counts a cheque on its due date, never its receipt date` | 8M passed on, due 2027-01-22 | `cheques` 8M on 2027-01-22, state `passed-on` |
| `counts what obligations still owe` | firm 14M due 2027-01-21; forecast 21M due 2027-02-20 | one `firm`, one `forecast` |
| `keeps an obligation due today and lists yesterday's` | firm due 2026-12-31 and 2026-12-30, forecast due 2026-12-30 | one entry; `overdue-firm`, `overdue-forecast` |
| `leaves out what is fully settled` | `stillOwed` 0n, overdue | nothing at all |
| `counts a set-aside receipt nowhere` | 4.3M set aside | nothing at all |
| `lists a bounced cheque that paid something` | each of the two flags | no entry; that kind, dated by the cheque's due date |
| `drops a bounced cheque that paid nothing` | bounce in force, `bouncedFlag` null | nothing at all |
| `lists a line that doesn't match its cheques` | `chequeMismatch` | `cheque-mismatch`, no entry |
| `lists a receipt used beyond its amount, whole` | amount 10M, used 12M | `receipt-mismatch` 10M, no entry |
| `lists a used receipt no longer held` | `receipt` null, used 12M | `receipt-mismatch` 12M |
| `takes a mismatched pro-forma out whole, once` | mismatched, incomplete, firm 30M overdue, forecast 70M ahead | only `proforma-mismatch` 100M |
| `lists a pro-forma no longer held` | number null, owes 30M | only `proforma-missing` 30M, title «پیش‌فاکتور <reference>», no reference |
| `lists incomplete terms at the final amount when nothing is owed yet` | no obligations, final 50M | `incomplete-terms` 50M |
| `lists incomplete terms at what is owed otherwise` | owes 30M of 50M | `incomplete-terms` 30M, no entry |

- [ ] **Step 2:** Add `planAmounts adds each column apart, unallocated from receipts and cheques`.
- [ ] **Step 3:** Run `src/modules/finance/domain/value/sales-plan.spec.ts`. Expected: FAIL, module not found.
- [ ] **Step 4:** Implement in spec §4.4's order of precedence.
- [ ] **Step 5:** Run it again. Expected: PASS. Commit: `feat(finance): decide what counts in the sales plan`.

### Task 5: The query and its endpoint (backend-engineer)

**Files:**
- Create: `application/queries/get-sales-plan/get-sales-plan.query.ts`, `get-sales-plan.handler.ts`, `get-sales-plan.handler.spec.ts`; `application/queries/sales-plan.read-model.ts`; `infrastructure/http/controllers/sales-plan/sales-plan.controller.ts`, `dto/sales-plan-query.dto.ts`, `dto/sales-plan.view.ts`; `infrastructure/http/exact-rials.ts`; `infrastructure/sales-plan.http.spec.ts`
- Modify: `application/queries/index.ts`, `infrastructure/http/controllers/index.ts`, `infrastructure/http/finance-problems.ts`, `infrastructure/http/exception.mapper.ts`, `infrastructure/http/controllers/customer-account/dto/customer-account.view.ts` (its `exactRials` moves to the new file), `backend/docs/openapi.*` (generated)

**Interfaces:**
- Consumes: Tasks 2–4; `ProformaStatusReader.currentStatuses`, `ProformaObligationReader.obligationsOf`, `CustomerAccountReader.all`, `activeSettlementsOf`, `settlementFlags`, `invoiceFlags`, `SettledObligations`, `obligationTitle`.
- Produces: `new GetSalesPlanQuery(by, from, to, detailCode)` with nullable `from`, `to` and `detailCode`; the pinned HTTP contract.

- [ ] **Step 1: Write the failing handler tests**, set up like `list-customer-accounts.handler.spec.ts`, today 2026-12-31:
  - `shows the plan of an approved pro-forma, a deposit and two cheques`: rows, totals and `entries` agree, and each row equals `planAmounts` of its entries.
  - `never counts money twice when it is allocated, moved to credit and spent`: `totals.received` is the same before and after; `waiting.credit` is the credit balance.
  - `counts a receipt moved to another customer once`: held now as 02/1/001's, allocated by 02/1/002's account → one `received` entry for 02/1/001, one `receipt-mismatch` for 02/1/002.
  - `lists a pro-forma whose amount changed in the sales data`, `whose converted invoice is no longer linked`, and `settled from another customer's account`: `proforma-mismatch`, no entry.
  - `lists the obligations of a pro-forma the sales data dropped`: `proforma-missing`.
  - `ignores receipts and pro-formas from before the start date`, even when the source answers them.
  - `narrows everything but the customers to one customer`; an unknown code gives empty rows and `customers` unchanged.
  - `keeps entries to the range, and decisions, waiting and invoices whole`.
  - `stops at 120 months for a cheque due in 1505, and says how far the data goes`: 120 rows, `dataUntil` is the cheque's due date.
  - `reads each source once`: spy on the four port methods it uses, each called once with two customers present.
- [ ] **Step 2:** Run the spec. Expected: FAIL.
- [ ] **Step 3:** Implement. Run the four port reads in parallel (`proformasSince`, `invoicesLinkedSince`, `receiptsSince`, `invoicesWithoutProformaSince`). Ask the obligations of every pro-forma read **and** every status record. Build a `PlanReceipt` for each held receipt, and one with `receipt: null` for each reference an account uses that isn't held as that customer's. Filter by customer before `planPeriods`.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5: Write failing HTTP tests**, as `customer-account.http.spec.ts` does: 200 in the contract's shape; each new problem with its Persian detail; `by=week` and `from=1405/10/01` 400; 403 for a role outside finance; 401 signed out; 503 when the source is unreachable.
- [ ] **Step 6:** Implement the controller, DTOs, view and problems. Run the spec. Expected: PASS.
- [ ] **Step 7:** Run `make generate-swagger && make sync-api-contract`, then `make backend/lint`, `make lint-architecture` and `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): sales cash plan over HTTP`.

### Task 6: The page (frontend-engineer, after Task 5)

**Files:**
- Create: `frontend/src/app/core/finance/sales-plan-gateway.ts`; `frontend/src/app/features/finance/sales-plan-page.ts`, `.html`, `.scss`; `sales-plan-entries-dialog.ts`; `sales-plan-labels.ts`; a `.spec.ts` for each
- Modify: `frontend/src/app/app.routes.ts`, `frontend/src/app/core/identity/navigation.ts`, `frontend/a11y/accessibility.spec.ts`
- Test: also `navigation.spec.ts`, `app-shell.spec.ts`

**Interfaces:**
- Consumes: the regenerated client; `JalaliMonth`, `fromIsoCalendarDate`, `toIsoCalendarDate`, `formatJalaliCalendarDate`, `dateRangeSchema`, `SearchableSelect`, `PagedRows`, `DataSheet`, `ErrorBanner`; area 5's cheque state labels.
- Produces: the accessible names in the pinned contract, which Task 7 uses.

- [ ] **Step 1: Write the failing tests:**
  - labels: the nine kinds; `periodLabel` gives «دی ۱۴۰۵» by month and the Jalali date by day.
  - page: rows, footer totals and «—» for zero; each button's name; the kinds' counts and totals; each decision's link (a pro-forma, an account with its code as one segment, or none); the three sentences, and when each is hidden; «داده‌های تراز تا …» only when `dataUntil > to`.
  - filters: opens with `by=month` and nothing else; changing the toggle drops the range; the dates are sent as ISO; an unordered range shows its error and sends nothing; the customer is found by detail code.
  - `opens a figure from the answer on screen, without another request`, and its total equals the figure.
  - `disables the figures while another choice loads`, so none opens the previous customer's records.
  - a 400 shows its detail; a 503 shows the Nosa banner with a retry.
  - navigation: first under «مالی», for the three roles, only while finance is on.
- [ ] **Step 2:** Run the specs. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep the previous answer on screen while loading, as `pm-dashboard-page.ts` does. Page the daily rows and the decisions with `PagedRows`; the footer totals the whole range, not the page.
- [ ] **Step 4:** Add the page, filled, and its open dialog to the accessibility spec, with a stub for `/api/finance/sales-plan`.
- [ ] **Step 5:** Run `make frontend/run-unit-tests`, `make frontend/lint` and `make lint-styles`. Expected: green. Commit: `feat(finance): sales cash plan page`.

### Task 7: Automate the scenarios (qa-engineer, parallel with Tasks 2–6)

**Files:**
- Create: `acceptance-tests/step-definitions/finance/sales-cash-plan.steps.ts`, `acceptance-tests/screenplay/finance/sales-cash-plan.ts`
- Modify: `acceptance-tests/screenplay/finance/sales-documents.ts` (an invoice's customer), `acceptance-tests/specs/finance/sales-cash-plan.feature` (untag)

- [ ] **Step 1:** Automate the feature. Preconditions go through the API and the testing endpoints; what the plan shows, and opening a figure, go through the UI. Reuse the finance steps that exist and define none twice.
- [ ] **Step 2:** Run `make acceptance-tests/typecheck` and `make acceptance-tests/lint`. Expected: green.
- [ ] **Step 3:** After Task 6, dispatch a scoped run with `-f paths="specs/finance/sales-cash-plan.feature" -f acceptance-only=true` until every scenario passes.
- [ ] **Step 4:** Remove the two tags. Commit: `test(finance): sales cash plan`.

### Task 8: Guardrails, docs and staging (orchestrator)

- [ ] **Step 1:** Run `make fix-violations`, then the wip-branch CI run (scoped if `make acceptance-scope` allows). Expected: green. Then a review.
- [ ] **Step 2:** Update the three finance `CLAUDE.md` places (root, backend module, frontend) and the big picture's §9 (area 6 done, 3b next).
- [ ] **Step 3: By hand on staging, with the user:**
  - compare one past month's «وصول‌شده» and one coming month's «چک‌های دریافتی» with the Excel تراز, and explain each difference;
  - compare the count of invoices without a pro-forma with Nosa's invoice list (88 on 2026-12-22);
  - time the page; if it takes over about 5 seconds, raise the cache of spec §7 with the user.

## Building the agreed scenarios

The spec's "Scenarios" table lists one new feature, `acceptance-tests/specs/finance/sales-cash-plan.feature`
(«تراز فروش»), already written and agreed, with its pending steps in
`acceptance-tests/step-definitions/finance/finance-sales-cash-plan.planned.steps.ts`. This changes the
tasks above as follows; nothing is replaced or removed in any other feature.

- **Task 1:** Step 1 and the checkpoint of Step 3 are done: do not write the feature again or change its
  wording. Step 2 (the roadmap's two places) still applies.
- **Task 2:** the seed's invoice `customer` is what the scenarios' «کد تفصیلی» and «مشتری» columns set;
  «-» in «پیش‌فاکتور» and «مبلغ برای پیش‌فاکتور» seeds an invoice with no pro-forma line.
- **Task 7, Step 1:** replace every pending definition in
  `finance-sales-cash-plan.planned.steps.ts` by a real one in
  `acceptance-tests/step-definitions/finance/sales-cash-plan.steps.ts`, then delete the planned file.
  Use parameters (`{actor}`, `{string}`, `{receipt}`) where the pending file spells each example out,
  and define nothing twice. The cheque-movement steps for «594227» that `finance-cheques.planned.steps.ts`
  still holds belong to task finance-cheques: once it is built they are real, and the steps here for
  «594300» and for «واگذاری 1405/09/28» without «اینکه» go through the same definition.
- **Task 7, Step 4:** remove `@planned @task-finance-sales-cash-plan` from the feature line of
  `sales-cash-plan.feature` once every scenario passes in the scoped run.
- **Task 8, Step 1:** the wip-branch run includes the feature untagged.

Must be finished first: #183
