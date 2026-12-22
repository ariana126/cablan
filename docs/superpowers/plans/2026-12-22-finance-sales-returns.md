# Finance area 7 (sales returns) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this repo, `/develop-feature` and the three project agents do the work (root `CLAUDE.md`).

**Goal:** Let finance users decide what each sales return does: reduce its invoice's unpaid obligations, turn the rest into credit and, if they choose, go back to forecast. A return is never read as money received.

**Architecture:** A return settles obligations from the customer's account, as a receipt does, through two new settlement kinds grouped under a return decision. When the user puts goods back into forecast, the pro-forma's record gains a forecast tied to that decision, saved in the same transaction. Returns are read live through the sales-data port.

**Tech Stack:** NestJS, CQRS, Prisma, Postgres, `mssql`; Angular Material; Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-22-finance-sales-returns-design.md`

## Global Constraints

- **Areas 5 (#183), 6 (#184) and 3b are built first.** This plan uses their names: `ObligationSource`, `InvoiceAgreement`, `exclusively`, `invoiceLockKey`, `salesPlan`, `BouncedChequeFlag`. If one was built under another name, use the built one.
- Task 2 depends on none of them and may ship alone, early.
- Nothing from Nosa is stored but opaque references (D4). No test reaches Nosa (D9). Its tables appear only in `infrastructure/nosa/`, and every amount there goes through `inRials()`.
- No `STRING_SPLIT` or `OPENJSON`. One Nosa query per source per request. Nosa is read before a lock is taken.
- Money is `bigint` Rial until the HTTP view. Reasons are trimmed, 1–500 characters. "Now" is the framework clock.
- Roles: `FINANCE_ROLES`. No System Admin exception. Nothing is ever deleted.
- Persian, RTL, Jalali, `cablan-design-system`.
- Each agent works only in its own project and reads its `CLAUDE.md` first.
- Open a board issue for area 7 and name it in every commit. Heavy checks run in CI (`CLAUDE.local.md`).

Backend paths are relative to `backend/src/modules/finance/` unless they start with a project name.

**Run one backend spec** (from `backend/`): `docker compose run --rm --no-deps app npx jest <path>`
**Run one frontend spec** (from `frontend/`): `docker compose run --rm app npx ng test --watch=false --include=<path>`

## Review Focus

- **Two returns on one invoice:** the second sees what the first left owing. Undoing the first flags the second if it gave credit. Test in Task 3.
- **A returned forecast partly used by a later conversion:** undoing the return is refused, and undoing that conversion restores it, not an instalment's. Test in Task 4.
- **Close, undo the return, then reopen:** its forecast must not come back. Test in Task 4.
- **A payment and a return decision on one obligation at the same moment:** together they never settle more than it owes. Integration test in Task 5.
- **A return that leaves Nosa after it was decided:** still listed and undoable. Tests in Tasks 6 and 7.

## Pinned contract

Extends the contracts of areas 0–6 and 3b. All routes are under `/api`.

**Values**
- Return flags, in this order, appended after the existing ones: `undecided-return` «مرجوعی تعیین‌تکلیف‌نشده», `return-mismatch` «مغایرت مرجوعی», `return-before-start` «مرجوعی فاکتور پیش از شروع» (customer account only).
- A part's `reference` is opaque to clients.

**`ReturnPartView`**, added as `returns` to the customer account page, to the invoice detail, and to each invoice of the pro-forma detail. By date desc, then number, then invoice number; those not in Nosa last.

```ts
ReturnPartView = {
  reference: string; inNosa: boolean;
  number: string | null; date: string | null; amount: number | null;      // null when not in Nosa
  invoice: { reference: string; number: string | null } | null;
  proforma: { reference: string; number: string | null } | null;
  detailCode: string | null;                                              // whose account decides it
  status: 'undecided' | 'decided' | 'before-start';
  flags: ReturnFlag[];
  blockedBy: 'invoice-not-converted' | 'invoice-without-terms' | 'bounced-cheque' | 'no-detail-code' | 'customer-mismatch' | null; // undecided only
  proposal: { reduction: number; credit: number; mayForecast: boolean; proformaVersion: number | null;
    rows: { obligationId: string; title: string; dueDate: string; stillOwed: number; amount: number }[] } | null; // null when blocked, or not undecided
  decision: { id: string; reduction: number; credit: number; forecast: { amount: number; date: string } | null;
    by: string; at: string; proformaVersion: number | null } | null;      // the one in force
}
```

**Writes**, both `POST`, 204:

- `/finance/customer-account/return-decisions`, body `{ detailCode, expectedVersion, partReference, expectedAmount, rows: [{ obligationId, amount }], forecast?: { amount, date, expectedProformaVersion } }`. Checks, in order:
  1. area 4's version check;
  2. 404 `return-not-found` «این مرجوعی یافت نشد.» (not in Nosa from the start date on, or another customer's);
  3. 409 `return-amount-changed` «مبلغ این مرجوعی در نوسا تغییر کرده است؛ دوباره ببینید.»
  4. 409 `return-already-decided` «این مرجوعی تعیین تکلیف شده است.»
  5. 400 `return-before-start` «فاکتور این مرجوعی پیش از تاریخ شروع است و هنوز قابل تعیین تکلیف نیست.»
  6. 400 `return-invoice-not-converted` «ابتدا فاکتور را تبدیل کنید.» or `return-invoice-without-terms` «ابتدا شرایط تسویه فاکتور را ثبت کنید.»
  7. area 4's `obligation-of-another-customer`, then its settled-from-another-account refusal;
  8. 409 `return-cheque-undecided` «ابتدا درباره چک برگشتی این فاکتور تصمیم بگیرید.»
  9. `obligation-not-found` for a row that isn't an active obligation of that invoice on that document; `settlement-amount-zero`; area 4's `obligation-amount-exceeded`;
  10. 400 `return-reduction-mismatch` «جمع کسر از تعهدات باید <n> ریال باشد.»
  11. with `forecast`: `proforma-not-approved`; 409 `proforma-changed`; 400 `return-forecast-amount-invalid` «مبلغ پیش‌بینی باید بین 1 و مبلغ مرجوعی باشد.»; 400 `return-forecast-before-return` «تاریخ پیش‌بینی نمی تواند قبل از تاریخ مرجوعی باشد.»
- `/finance/customer-account/return-decision-undo`, body `{ detailCode, expectedVersion, decisionId, expectedProformaVersion?, reason? }`. The pro-forma's version is needed only when the decision made a forecast. Checks, in order: version; 404 `return-decision-not-found` «این تصمیم یافت نشد.»; area 4's already-undone refusal; `proforma-changed`; the reason; `credit-already-spent`; 409 `returned-forecast-converted` with the sentence of spec §5.4.

**Refused elsewhere:** 409 `invoice-return-decided`, with the sentence of spec §5.6, on area 3's conversion undo and on 3b's terms save and removal. Checked right after `obligation-settled`.

**Existing views**
- `ObligationSettlementView.kind` gains `return`, with `returnNumber: string | null`.
- History actions: `decide-return` «تعیین تکلیف مرجوعی <n> فاکتور <m>» and `undo-return` «برگشت تصمیم مرجوعی <n> فاکتور <m>», on the account. The pro-forma's history has the same two, only when its forecasts change.
- An obligation's out reason gains `return-undone` «برگشت تصمیم مرجوعی». A returned forecast's title is «پیش‌بینی مرجوعی <n>».
- Sales plan `DecisionKind` gains, last, `undecided-return` and `return-mismatch`, labelled as the flags. Title «فاکتور <m> · <pro-forma number>», or «فاکتور <m>» with no pro-forma. Both document references are null, so the item links to the customer's account.
- Audit log, `recordType: 'CustomerAccount'`: `ReturnDecided` «تعیین تکلیف مرجوعی» (lines `salesReturn`, `obligations`, `credit`, `forecast`, each only when present) and `ReturnDecisionUndone` «برگشت تصمیم مرجوعی» (lines `salesReturn`, `reason`).

**UI names**
- Account page: table «مرجوعی‌ها» with «شماره», «تاریخ», «فاکتور», «پیش‌فاکتور», «مبلغ», «کسر از تعهد», «به اعتبار», «وضعیت». Buttons «تعیین تکلیف مرجوعی <n> فاکتور <m>» and «برگشت تصمیم مرجوعی <n> فاکتور <m>». A blocked part shows its reason instead of a button.
- Decision dialog, titled as its button: one input «کسر از <obligation title>» per row, the live «جمع کسر» beside the required total, «به اعتبار مشتری», checkbox «کالا دوباره فروخته می‌شود؛ به پیش‌بینی برگردد» which reveals «مبلغ پیش‌بینی (ریال)» and «تاریخ پیش‌بینی»; «انصراف» / «ثبت».
- Undo dialog, titled as its button: textarea «دلیل», «انصراف» / «ثبت».
- Pro-forma and invoice pages: «مرجوعی: <n> (<amount> ریال)» with its status, linking to the account.

**Seeding:** `POST /testing/finance/returns`, body `{ returns: [{ number, date, customer: { detailCode, name } | null, lines: [{ invoiceNumber: string | null, proformaNumber: string | null, amount }] }] }`. It replaces every held return, and a truncate empties them. References are `ret-<number>-<invoice or 0>-<pro-forma or 0>`.

---

### Task 1: Gherkin and roadmap (orchestrator; checkpoint)

**Files:**
- Create: `acceptance-tests/specs/finance/sales-returns.feature`
- Modify: `docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md` (§6 row 7, new row 7b, §9 «Next», the operating protocol note of spec §9)

- [ ] **Step 1:** Write the feature in Persian, tagged `@planned @task-finance-sales-returns`, with the background and step wording of `sales-cash-plan.feature` and `invoices-without-proforma.feature`. Rules, one or more examples each:
  1. A return isn't among the receipts or in «وصول‌شده», and shows as undecided on the account, the pro-forma and the invoice.
  2. Unpaid, part-paid and fully paid invoices: all reduction, some of each, all credit.
  3. Spec §5.3's example: 14,000,000 reduction and 6,000,000 credit; forecasts of 76,000,000 with the box ticked, 56,000,000 without.
  4. One return over two invoices is two parts, decided separately.
  5. An invoice without a pro-forma, with no forecast offered.
  6. Undo: everything comes back; refused with no reason, with its credit spent, and with its forecast converted.
  7. Refused before the invoice is converted or has terms, and while a bounced cheque on it is undecided.
  8. A conversion undo and a terms change are refused while a return is decided.
  9. A return changed or gone in Nosa, and a payment undone after the return gave credit, show «مغایرت مرجوعی».
  10. A return of an invoice from before the start date is flagged and can't be decided.
  11. The تراز: an undecided return moves its invoice's unpaid amount to «نیازمند تعیین تکلیف»; once decided, the rest is firm again.
  12. The three finance roles can do it; the others can't.
- [ ] **Step 2:** Update the roadmap.
- [ ] **Step 3:** In `sales-cash-plan.feature`, change only the sentence about unspent credit to spec §5.6's.
- [ ] **Step 4:** Checkpoint: the user and Sina approve, Sina confirms the four points of spec §8 and answers §11's question about cash refunds. Only Task 2 may start before this.

### Task 2: A return is not a receipt (backend-engineer; can ship alone)

**Files:**
- Modify: `infrastructure/nosa/receipts.sql.ts`

- [ ] **Step 1:** Add this to `LINES`, so every receipts read has it. Run on Nosa on 2026-12-22 over lines since 2026-09-01, it drops exactly one of 785: return 7811.

```sql
AND NOT EXISTS (
  SELECT 1 FROM dbo._SalesArts AS returned
  WHERE returned.sart_ArtKey = a.art_Key AND returned.sart_DocKind = 1)
```

- [ ] **Step 2:** Say why in the file's header comment. No automated test reaches this query; Task 11 checks it on staging.
- [ ] **Step 3:** Run `make backend/lint` and `make backend/run-unit-tests`. Expected: green. Commit: `fix(finance): a sales return is not a receipt`.

### Task 3: Return decisions on the customer's account (backend-engineer)

**Files:**
- Create: `domain/value/return-part.ts`, `domain/value/return-split.ts` and its spec, `domain/value/return-decision.ts`, `domain/value/return-flags.ts` and its spec, `domain/events/return-decided.event.ts`, `domain/events/return-decision-undone.event.ts`, one exception per new problem type
- Modify: `domain/customer-account.aggregate.ts`, `domain/value/account-settlement.ts`, `account-amounts.ts`, `settled-obligations.ts`, `account-entry.ts`, and their specs

**Interfaces:**
- Produces:

```ts
export interface ReturnPart {
  readonly reference: string; readonly number: string; readonly date: CalendarDate;
  readonly customer: ProformaCustomer | null;
  readonly invoice: { readonly reference: string; readonly number: string; readonly date: CalendarDate } | null;
  readonly proforma: { readonly reference: string; readonly number: string } | null;
  readonly amount: bigint;
}
export interface OwingObligation { readonly id: string; readonly title: string; readonly dueDate: CalendarDate; readonly stillOwed: bigint }
export interface ReturnSplit { readonly reduction: bigint; readonly credit: bigint; readonly rows: readonly { readonly obligationId: string; readonly amount: bigint }[] }
export function proposeReturn(amount: bigint, owing: readonly OwingObligation[]): ReturnSplit; // latest due date first; ties, last given first

// ACCOUNT_SETTLEMENT_KINDS gains 'return' (settles an obligation, no receipt) and 'return-credit' (neither).
// Both carry returnDecisionId; every other kind has it null.
// ReturnDecision: id, partReference, invoiceReference, proformaReference | null, amount, reduction, credit,
//   forecast: { amount, date } | null, by, at, version, undo.

// CustomerAccount
decideReturn(expectedVersion: number, request: ReturnDecisionRequest, found: ReturnDecisionFacts, context: AccountWriteContext): ReturnDecisionView;
undoReturn(expectedVersion: number, decisionId: string, reason: string | null, found: { readonly part: ReturnPart | null; readonly forecastConverted: boolean }, context: AccountWriteContext): ReturnDecisionView;
returnDecisions(): readonly ReturnDecisionView[];

export type ReturnFlag = 'undecided-return' | 'return-mismatch' | 'return-before-start';
export function returnPartFlags(part: ReturnPart | null, decision: ReturnDecisionView | null, start: FinanceStartDate, invoiceOwes: bigint): ReturnFlag[];
```

`ReturnDecisionRequest` is the contract's body as domain values. `ReturnDecisionFacts` holds the part or null, the invoice's settleable obligations, and what checks 6, 8 and 11 need.

- [ ] **Step 1: Write the failing split tests:**
  - 20,000,000 against 7,000,000 and 7,000,000 → reduction 14,000,000, credit 6,000,000.
  - 5,000,000 against 7,000,000 due 1405/11/01 and 7,000,000 due 1405/12/01 → the later one, 5,000,000; credit 0.
  - 20,000,000 against nothing → no rows, credit 20,000,000.
  - 14,000,000 against exactly 14,000,000 → credit 0.
- [ ] **Step 2: Write the failing account tests:**
  - one decision adds one `return` per row and one `return-credit` when there is credit, one version, one entry and one event;
  - `creditBalance()` rises by the credit, and `settledOn()` by the reduction;
  - each check of the contract, in its order;
  - reduction plus credit equals the amount, whichever rows the user picks;
  - undo reverses all of it with one reason, and with 1 Rial of the credit spent changes nothing;
  - a part can be decided again after an undo;
  - area 4's undo of a single settlement can't reach a `return` or a `return-credit`;
  - `receiptAmounts` of every receipt is unchanged by a decision;
  - two returns on one invoice, the first of them undone.
- [ ] **Step 3: Write the failing flag tests:** no decision; amount changed; customer changed; part gone; credit given and the invoice owes again; no credit and the invoice owes (no flag); invoice one day before the start, and on it; a part with no invoice.
- [ ] **Step 4:** Run the specs. Expected: FAIL.
- [ ] **Step 5:** Implement. `obligationSettled` leaves out `return-credit` as it does `credit-move`; `creditBalance` adds it.
- [ ] **Step 6:** Run `src/modules/finance/domain`. Expected: PASS, with area 4's specs unchanged. Commit: `feat(finance): decide what a sales return does`.

### Task 4: Returned forecasts on the pro-forma (backend-engineer)

**Files:**
- Modify: `domain/value/obligation.ts`, `domain/value/conversion-proposal.ts`, `domain/value/proforma-flags.ts`, `domain/proforma-status.aggregate.ts`, and their specs

**Interfaces:**
- Produces:

```ts
// Obligation, StoredObligation and ForecastStanding gain returnDecisionId: string | null, kept by redatedTo and replacedBy
// ProformaStatus
putBackIntoForecast(expectedVersion: number, returned: { decisionId: string; returnNumber: string; amount: bigint; dueDate: CalendarDate }, context: ProformaWriteContext): void;
takeBackFromForecast(expectedVersion: number, decisionId: string, reason: string, context: ProformaWriteContext): void;
returnedForecastConverted(decisionId: string): boolean;
returnedTotal(): bigint;                 // put back by decisions in force
// ProformaWriteContext gains invoicesWithDecidedReturns: ReadonlySet<string>
```

A returned forecast takes the position and methods of the last instalment term, or of the last term when there is no instalment. Its `returnDecisionId` keeps it out of everything the aggregate matches by term position.

- [ ] **Step 1: Write the failing tests**, on spec §5.3's pro-forma (100,000,000; 30% prepayment; two instalments; an invoice of 20,000,000 converted):
  - putting 20,000,000 back leaves active forecasts of 76,000,000 and no `obligations-mismatch`;
  - a later invoice of 20,000,000 has share 6,000,000 and firm 14,000,000, and shrinks only the instalments' forecasts;
  - invoicing the remaining 100,000,000 gives share 24,000,000, firm 76,000,000, surplus 0, and leaves no forecast;
  - undoing a conversion that shrank the returned forecast restores that forecast, and no instalment's;
  - a filled-in missing obligation, and `roomLeft`, count `returnedTotal()`;
  - a changed delivery date leaves the returned forecast alone;
  - close takes it out and reopen brings it back at its amount; close, take back, reopen doesn't;
  - `returnedForecastConverted` is true only while an active conversion shrank it by more than 0;
  - an invoice in `invoicesWithDecidedReturns` refuses its conversion's undo with `InvoiceReturnDecided`;
  - `fromPersistence` accepts a returned forecast beside the same term's own.
- [ ] **Step 2:** Run the specs. Expected: FAIL.
- [ ] **Step 3:** Implement. Check each use of `termPosition` in the aggregate: `termIsCovered`, `activeShrinkOn`, `undoConversion`, `restoreForecastsClosedBy` and `assertObligationsConsistent`. In a proposal, returned forecasts come after the instalments', oldest decision first.
- [ ] **Step 4:** Run `src/modules/finance/domain`. Expected: PASS, with area 3's specs unchanged. Commit: `feat(finance): returned goods back into forecast`.

### Task 5: Store both (backend-engineer)

**Files:**
- Create: `application/service/return-decision.reader.ts` and its Prisma implementation, `backend/test/integration/finance-sales-returns.int-spec.ts`
- Modify: `backend/prisma/schema/finance.prisma` and its migration (created with Prisma), `infrastructure/persistence/customer-account.{mapper,repository,reader}.ts`, `obligation-settlements.ts`, `proforma-status.{mapper,repository,reader}.ts`, the in-memory repositories in `application/support/`

**Interfaces:**
- Produces:

```ts
export abstract class ReturnDecisionReader {
  inForce(): Promise<ReturnDecisionRow[]>;                                    // every account's, for lists
  invoicesDecided(references: readonly string[]): Promise<ReadonlySet<string>>; // on the write's transaction
}
```

New table `customer_account_return_decision`, with the undo's columns set together and a partial unique index on `part_reference` where `undone_at IS NULL`. `customer_account_settlement` gains `return_decision_id`, a foreign key. `proforma_obligation` gains `return_decision_id`, a foreign key.

- [ ] **Step 1: Write the integration tests:** a decision with a forecast reads back equal on both records; it commits or rolls back whole with its audit entry; an undo keeps every row; the same part decided twice at once → one is refused; a payment and a decision racing on one obligation never settle more than it owes; a decision and that invoice's conversion undo racing → one is refused.
- [ ] **Step 2:** Implement, saving the account before the pro-forma so the foreign key holds.
- [ ] **Step 3:** Run `make backend/run-unit-tests`. Expected: green. The integration spec runs in the wip branch's CI. Commit: `feat(finance): store return decisions`.

### Task 6: Read returns (backend-engineer)

**Files:**
- Create: `infrastructure/nosa/sales-returns.sql.ts`, `infrastructure/testing/dto/seed-returns.dto.ts`
- Modify: `domain/service/sales-documents.port.ts`, `infrastructure/nosa/nosa-sales-documents.ts`, `infrastructure/testing/in-memory-sales-documents.ts` and its spec, `finance-testing.controller.ts`, `finance-test-data-reset.ts`, `application/support/stub-sales-documents.ts`

**Interfaces:**
- Produces, on `SalesDocuments`:

```ts
returnsSince(start: FinanceStartDate): Promise<ReturnPart[]>;
returnsOfCustomer(detailCode: string, start: FinanceStartDate): Promise<ReturnPart[]>;
returnsByReferences(references: readonly string[], start: FinanceStartDate): Promise<ReturnPart[]>; // whatever their date; [] asks nothing
```

- [ ] **Step 1: Write the failing in-memory tests:** one return over two invoices is two parts; two lines of one invoice are summed; linked and unlinked lines of one invoice are two parts; a pro-forma of another series, or from before the start, counts as none; a line with no invoice is a part with none; a return before the start is left out, except by reference.
- [ ] **Step 2:** Run the spec. Expected: FAIL. Implement the port, the in-memory source, the seeding and the stub. Run again. Expected: PASS.
- [ ] **Step 3: Add the Nosa query.** Run on Nosa on 2026-12-22, it gave 17,553,270,000 for 10259 and 4,422,500,000 for 10263.

```sql
WITH line AS (
  SELECT r.sart_Key AS returnKey, r.sart_Series AS returnNumber, r.sart_CustKey, ra.art_Date AS returnDate,
         i.sart_Key AS invoiceKey, i.sart_Series AS invoiceNumber, ia.art_Date AS invoiceDate,
         pr.pr_Key AS proformaKey, pr.pr_Num AS proformaNumber,
         <rt's price − direct discount + direct tax + direct fare, each ISNULLed to 0> AS amount
  FROM dbo._SalesArts AS r
  JOIN dbo._Arts AS ra                 ON ra.art_Key = r.sart_ArtKey
  JOIN dbo._SalesTranses AS rt         ON rt.str_ArtKey = r.sart_ArtKey
  LEFT JOIN dbo._InvTranses AS back    ON back.itr_Key = rt.str_InvTransKey
  LEFT JOIN dbo._InvTranses AS issue   ON issue.itr_Key = back.itr_DiffRefKey
  LEFT JOIN dbo._SalesTranses AS it    ON it.str_InvTransKey = issue.itr_Key
  LEFT JOIN dbo._SalesArts AS i        ON i.sart_ArtKey = it.str_ArtKey AND i.sart_DocKind = 0
  LEFT JOIN dbo._Arts AS ia            ON ia.art_Key = i.sart_ArtKey
  LEFT JOIN dbo._InvPreTranses AS ip   ON ip.iptr_Key = issue.itr_InvPreTransKey
  LEFT JOIN dbo._ProformaTranses AS pt ON pt.prtr_Key = ip.iptr_ProformaTransKey
  LEFT JOIN dbo._Proformas AS pr       ON pr.pr_Key = pt.prtr_ProformaKey
                                      AND pr.pr_Series = @series AND pr.pr_Date >= CAST(@start AS date)
  WHERE r.sart_DocKind = 1 AND <filter>)
SELECT …, <inRials(SUM(amount))> AS amount
FROM line LEFT JOIN dbo._InvCenters … LEFT JOIN dbo._Dets …   -- the customer, as 3b reads an invoice's
GROUP BY <every other column>
```

  References are `rp-<return key>-<invoice key or 0>-<pro-forma key or 0>`, digits checked. `<filter>` is the return's date, the date and `det_Code`, or the return keys passed as `receipts.sql.ts` passes keys.
- [ ] **Step 4:** Run `make backend/lint` and `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): read sales returns`.

### Task 7: Returns over HTTP (backend-engineer)

**Files:**
- Create: `application/commands/decide-return/`, `application/commands/undo-return/`, `application/queries/return-part.read-model.ts`, `infrastructure/sales-returns.http.spec.ts`, two handlers and `return-audit-lines.ts` in `backend/src/modules/audit-logging/application/event-handlers/finance/`
- Modify: `application/commands/account-write.ts`, `proforma-write.ts`, `invoice-write.ts`, the handlers of conversion undo and of 3b's save and removal, the account, pro-forma and invoice queries (lists and details), the customer-account controller and views, `finance-problems.ts`, `exception.mapper.ts`

**Interfaces:**
- Consumes: Tasks 3–6. Produces: the pinned HTTP contract.

- [ ] **Step 1: Write the failing handler tests:**
  - each `blockedBy` value, and the proposal of an open part;
  - the flags on both lists and all three pages, with `returnsSince` called once per list;
  - a decided part gone from Nosa stays on the account and can be undone, also when its pro-forma is gone too;
  - a return moved to another customer: mismatch on the old account, undecided on the new;
  - a decision without a forecast writes no pro-forma entry;
  - a customer known only through a return is listed;
  - a closed pro-forma's part can be decided, with `mayForecast` false;
  - the three refusals of `invoice-return-decided`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. Both writes read Nosa first, then take the customer's and the invoice's locks through one `exclusively` call, then both records. An undo loads the pro-forma from its repository, not through `writeOnProforma`, which needs it in Nosa.
- [ ] **Step 4: Write the failing HTTP tests:** the 200 shapes, every new problem with its Persian detail, 403 outside finance, 401, 503, and both audit entries. Implement. Expected: PASS.
- [ ] **Step 5:** Run `make generate-swagger && make sync-api-contract`, `make backend/lint`, `make lint-architecture`, `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): decide and undo sales returns`.

### Task 8: Returns in the sales plan (backend-engineer)

**Files:**
- Modify: `domain/value/sales-plan.ts` and its spec, `application/queries/get-sales-plan/`, `sales-plan.read-model.ts`, the sales plan view and `sales-plan.http.spec.ts`

**Interfaces:**
- Produces: each `PlanObligation` gains `heldByReturn: { kind: 'undecided-return' | 'return-mismatch'; invoiceReference: string; invoiceNumber: string | null } | null`.

- [ ] **Step 1: Write the failing tests:** an undecided return moves its invoice's obligations, and only those, to one decision of what they still owe, also when they are overdue; two undecided returns on one invoice give one item; an undecided and a mismatched one give one `undecided-return`; a paid invoice gives none; a mismatched pro-forma is listed once, as `proforma-mismatch`; once decided, the rest is firm; credit from a return is in `waiting.credit` and in no column.
- [ ] **Step 2:** Run them. Expected: FAIL. Implement. Run again. Expected: PASS.
- [ ] **Step 3:** Regenerate and sync the spec, then `make backend/lint` and `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): sales returns in the sales plan`.

### Task 9: The pages (frontend-engineer, after Tasks 7 and 8)

**Files:**
- Create in `frontend/src/app/features/finance/`: `return-decision-dialog.ts`, `return-undo-dialog.ts`, `return-labels.ts`, and a `.spec.ts` for each
- Modify: `customer-account-page.ts`, `customer-accounts-page.ts`, `proforma-page.ts`, `proformas-page.ts`, `invoice-page.ts`, `invoices-page.ts`, `account-labels.ts`, `settlement-labels.ts`, `sales-plan-page.ts`, `sales-plan-labels.ts`, `server-errors.ts`; `frontend/src/app/core/finance/customer-accounts-gateway.ts`; `frontend/src/app/core/audit-log/audit-log-gateway.ts` and its labels; `frontend/a11y/accessibility.spec.ts`

- [ ] **Step 1: Write the failing tests:**
  - table: a row per part, the button or the reason it is blocked, the flags, a part not in Nosa by its reference;
  - decision dialog: opens on the proposal; the live total; «ثبت» sends nothing while the total is wrong; the forecast fields only after ticking, starting at the whole amount; no checkbox when `mayForecast` is false; it sends the versions and the amount it showed; a 400 stays in the dialog, a stale 409 makes the page read again;
  - undo dialog: the reason is required, and refusals show inside;
  - the two document pages show the return and link to the account; the plan's new kinds, links and sentence; the history and audit labels.
- [ ] **Step 2:** Run them. Expected: FAIL. Implement, following `account-settle-dialog.ts`. Run again. Expected: PASS.
- [ ] **Step 3:** Add both dialogs, one refused, to the accessibility spec.
- [ ] **Step 4:** Run `make frontend/run-unit-tests`, `make frontend/lint`, `make lint-styles`. Expected: green. Commit: `feat(finance): sales returns on the finance pages`.

### Task 10: Automate the scenarios (qa-engineer, parallel with Tasks 3–9)

**Files:**
- Create: `acceptance-tests/step-definitions/finance/sales-returns.steps.ts`, `acceptance-tests/screenplay/finance/sales-returns.ts`
- Modify: the unspent-credit sentence in the sales plan's steps, if it is spelled out there; the new feature (untag)

- [ ] **Step 1:** Automate the feature. Nosa's data goes through the testing endpoints, and earlier decisions through the API. Deciding, undoing and what the pages show go through the UI. Refusals with no button go through the API. Reuse the finance steps and define none twice.
- [ ] **Step 2:** Run `make acceptance-tests/typecheck` and `make acceptance-tests/lint`. Expected: green.
- [ ] **Step 3:** After Task 9, dispatch a scoped run with `-f paths="specs/finance" -f acceptance-only=true` until every scenario passes.
- [ ] **Step 4:** Remove the two tags. Commit: `test(finance): sales returns`.

### Task 11: Guardrails, docs and staging (orchestrator)

- [ ] **Step 1:** Run `make fix-violations`, then the wip branch's CI run (scoped if `make acceptance-scope` allows). Expected: green. Then a review, with Tasks 3 and 4 read closely.
- [ ] **Step 2:** Update the finance parts of the root, backend module and frontend `CLAUDE.md`, and the roadmap's §9 (area 7 done, 7b next).
- [ ] **Step 3: By hand, with the user:**
  - run the returns query on Nosa from 2026-09-01 and compare 7811's two amounts with Nosa's own screen;
  - run the receipts query over the same dates and check that 7811 is missing;
  - open one customer's account on staging and check that its receipts are unchanged;
  - decide and undo the first real return dated after the start, when there is one.

## Building the agreed scenarios

These steps belong to Task 10 and finish it; they follow from the spec's Scenarios table.

### Task 12: Make `sales-returns.feature` pass (qa-engineer, with Task 10)

**Files:**
- Modify: `acceptance-tests/specs/finance/sales-returns.feature` (untag)
- Delete: `acceptance-tests/step-definitions/finance/finance-sales-returns.planned.steps.ts`
- Create or modify: `acceptance-tests/step-definitions/finance/sales-returns.steps.ts`, `acceptance-tests/screenplay/finance/sales-returns.ts`

- [ ] **Step 1:** Replace every pending definition in `finance-sales-returns.planned.steps.ts` with a real one in `sales-returns.steps.ts`, parameterised where the same wording repeats (the persona, the return, the invoice, amounts and messages), then delete the planned file. Define no step twice: the steps the feature shares with other finance features stay where they are, and steps still pending in another task's planned file (`finance-invoices-without-proforma`, `finance-sales-cash-plan`) are replaced there by that task, not here.
- [ ] **Step 2:** The refusals of a conversion undo and of a terms change while a return is decided expect «تعهد تسویه شده است» (`obligation-settled`), as the technical person decided; keep that order of checks.
- [ ] **Step 3:** Run `make acceptance-tests/typecheck` and `make acceptance-tests/lint`. Expected: green.
- [ ] **Step 4:** Dispatch a scoped run with `-f paths="specs/finance" -f acceptance-only=true` until every scenario of the feature passes.
- [ ] **Step 5:** Remove `@planned @task-finance-sales-returns` from the feature. Nothing is replaced or listed for removal. Commit: `test(finance): sales returns`.

- Must be finished first: #183, #184, #185
