# Finance area 3b (invoices without a pro-forma) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this repo, `/develop-feature` and the three project agents do the work (root `CLAUDE.md`).

**Goal:** Let finance users enter the agreed terms of an invoice that has no pro-forma, turning it into firm obligations that are paid on the customer's account and counted in the تراز.

**Architecture:** A new aggregate, `InvoiceAgreement`, keyed by the invoice's reference, holds its terms, obligations and history. Area 4's settlements, which today name a pro-forma's obligation, learn to name an invoice's too. A lock per invoice keeps terms, conversions and payments of one invoice from racing.

**Tech Stack:** NestJS, CQRS, Prisma, Postgres, `mssql`; Angular Material; Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-22-finance-invoices-without-proforma-design.md`

## Global Constraints

- **Areas 5 (#183) and 6 (#184) are built first.** This plan extends area 6's `invoicesWithoutProformaSince`, `UnlinkedInvoice`, `salesPlan` and sales plan page.
- Nothing from Nosa is stored but the invoice's opaque reference (D4). No test reaches Nosa (D9). Nosa's tables appear only in `infrastructure/nosa/`, and every amount there goes through `inRials()`.
- Nosa's compatibility level is 110: no `STRING_SPLIT`, no `OPENJSON`.
- One Nosa query per source per request, never one per invoice or customer. Nosa is read before a lock is taken.
- Money is `bigint` Rial until the HTTP view. Reasons are trimmed, 1–500 characters.
- "Today" and "now" come from the framework clock. Roles: `FINANCE_ROLES`. No System Admin exception.
- Obligations, terms' history and settlements are never deleted.
- Persian, RTL, Jalali, `cablan-design-system`.
- Each agent works only in its own project and reads that project's `CLAUDE.md` first.
- Open a board issue for area 3b and name it in every commit.
- Heavy checks run in CI only on this machine (`CLAUDE.local.md`).

Paths below are relative to `backend/src/modules/finance/` in Tasks 2–8, unless they start with a project name.

**Run one backend spec** (from `backend/`): `docker compose run --rm --no-deps app npx jest <path>`
**Run one frontend spec** (from `frontend/`): `docker compose run --rm app npx ng test --watch=false --include=<path>`

## Review Focus

- **An invoice converted on a pro-forma whose link Nosa then drops** looks unlinked. Entering terms must be refused, or the sale is owed twice. Tests in Task 6.
- **An invoice that leaves Nosa while it has terms** must stay listed and removable, and its paid obligations must stay on the account. Tests in Tasks 5 and 6.
- **A payment and a terms change at the same moment** must never leave a paid obligation out of the totals. Integration test in Task 5.
- **A tiny invoice split by percentage** (7 Rial at 10% and 90%) must be refused, not saved with a zero instalment. Test in Task 3.
- **Existing payments on pro-formas** must read the same after the settlement change. Tests in Task 5.

## Pinned contract

Extends the contracts of areas 0–6; everything there stands unless changed here. All under `/api`.

**Values**
- Status: `without-terms` «بدون شرایط تسویه» | `with-terms` «دارای شرایط تسویه».
- Flags, in this order: `invoice-mismatch` «مغایرت فاکتور» | `customer-mismatch` «مغایرت مشتری» | `no-detail-code` «مشتری بدون کد تفصیلی» | area 5's `bounced-cheque` and `bounced-cheque-awaiting`, for active allocations only.
- Term titles «قسط 1», «قسط 2», …. An obligation's title outside its invoice's page: «قسط 1 فاکتور 10800», with the reference in place of the number when Nosa no longer holds the invoice.

**`GET /finance/invoices`** → `{ items: InvoiceListItemView[] }`, by date desc, then number desc (numeric), then those not in Nosa.

```ts
InvoiceListItemView = {
  reference: string; inNosa: boolean;              // false: gone, or before the start date
  number: string | null; date: string | null;      // null when not in Nosa, as the three below
  customer: { detailCode: string; name: string | null } | null;
  amount: number | null;                           // the unlinked part now
  totalAmount: number | null;
  status: 'without-terms' | 'with-terms';
  stillOwed: number | null;                        // of its active obligations; null without terms
  flags: InvoiceFlag[];
}
```

**`GET /finance/invoices/:reference`** → `InvoiceDetailView`, or 404 `sales-invoice-not-found`. An invoice is found when it is in the list above, or has any history.

```ts
InvoiceDetailView = InvoiceListItemView & {
  version: number;                                 // 0 with no record
  terms: InvoiceTermView[] | null;
  obligations: InvoiceObligationView[];            // active first, then those out; each in term order
  openProformas: { proformaReference: string; proformaNumber: string; amount: number }[]; // by number
  canSaveTerms: boolean;                           // in Nosa, amount > 0, nothing settled
  canRemoveTerms: boolean;                         // terms in force, nothing settled
  history: { action: 'register-terms' | 'change-terms' | 'remove-terms'; by: string; at: string; reason: string | null }[]; // newest first
}
InvoiceTermView = { title: string; amountKind: 'fixed' | 'percentage' | 'remainder'; amount: number | null;
  methods: PaymentMethod[]; dueBasis: 'date' | 'after-invoice'; dueDate: string | null; dueDays: number | null }
InvoiceObligationView = { id: string; title: string; amount: number; dueDate: string; methods: PaymentMethod[];
  state: 'active' | 'out'; settled: number; stillOwed: number; settlements: ObligationSettlementView[] } // area 4's
```

`openProformas`: the same customer's **approved or closed** pro-formas from the start date on, each with its active obligations' total less its active conversions' `invoiceAmount`, above 0 only. Empty for a customer with no detail code.

**Writes**, both 204:

| Route | Body | Checks, in order |
|---|---|---|
| `PUT /finance/invoices/:reference/settlement-terms` | `{ expectedVersion, expectedAmount, reason?, terms: InvoiceTermInput[] }` (≥ 1; `InvoiceTermView` without `title`) | A, B, `sales-invoice-amount-changed`, `obligation-settled`, `invoice-still-converted`, N when terms are in force, `settlement-terms-multiple-remainders`, `invoice-term-due-before-invoice`, `invoice-terms-total-mismatch`, `settlement-remainder-zero`, `settlement-amount-zero` |
| `POST /finance/invoices/:reference/settlement-terms-removal` | `{ expectedVersion, reason? }` | A′, B, `invoice-terms-missing`, `obligation-settled`, N |

- A: 404 `sales-invoice-not-found` «این فاکتور در فاکتورهای بدون پیش‌فاکتور یافت نشد.», when it is not in Nosa from the start date on or has nothing unlinked. A′: the same problem, when the invoice has no record.
- B: 409 `invoice-agreement-changed` «شرایط این فاکتور را کاربر دیگری تغییر داده است؛ دوباره ببینید.»
- N: 400 `proforma-move-reason-required` (area 1's).
- 409 `sales-invoice-amount-changed` «مبلغ این فاکتور در نوسا تغییر کرده است؛ دوباره ببینید.»
- 409 `obligation-settled`: area 4's, with its `obligations` extension.
- 409 `invoice-still-converted` «این فاکتور روی یک پیش‌فاکتور تبدیل شده است؛ ابتدا آن تبدیل را برگردانید.» Raised when the active conversions of this invoice, on any pro-forma, plus `amount` exceed `totalAmount`.
- 409 `invoice-terms-missing` «این فاکتور شرایط تسویه ندارد.»
- 400 `invoice-term-due-before-invoice` «تاریخ سررسید نمی تواند قبل از تاریخ فاکتور باشد.»
- 400 `invoice-terms-total-mismatch` «مجموع شرایط تسویه باید با مبلغ بدون پیش‌فاکتور برابر باشد.» Raised when the terms other than a remainder add up to more than the amount, or, with no remainder, to anything but it.
- `settlement-remainder-zero` is area 2's: a remainder left with 0, or beside percentages reaching 100. `settlement-amount-zero` is area 4's: any instalment of 0 or less. `settlement-terms-multiple-remainders` is area 2's.

**`POST …/invoices/:invoiceReference/conversion`** (area 3) gains 409 `invoice-has-own-terms`, with the sentence of spec §5.4, right after `proforma-invoice-not-found`. Raised when the invoice has terms in force and their active total + its active conversions on any pro-forma + this `amountForProforma` exceed its `totalAmount`. The last two come from the one `LinkedInvoice` row, so no second Nosa read can disagree with it.

**Customer account (area 4)**
- `SettlementRowDto`: `proformaReference?` and `invoiceReference?`. Exactly one is given, else 400 `validation-error`.
- `ObligationRefView`: `proformaReference: string | null`, plus `invoiceReference: string | null` and `invoiceNumber: string | null`. The pro-forma pair is null for an invoice's own obligation; the invoice pair is null for a pro-forma's, also when a conversion made it.
- R, for an invoice row: 404 `sales-invoice-not-found`, only when it is not in Nosa from the start date on (a wholly linked one can be paid); 404 `obligation-not-found` with the detail «این تعهد در این فاکتور یافت نشد.»; `obligation-of-another-customer`; `obligation-not-firm`; 400 `invoice-settled-from-another-account` «این فاکتور تسویه‌هایی از حساب مشتری دیگری دارد؛ ابتدا آن‌ها را برگردانید.»
- The customers known to the list and the page include those of invoices with terms in force. The page, and the opening credit, also know a customer named only by an unlinked invoice without terms (amended while building: the invoice's page links there); the list doesn't show one. `firmOutstanding` and `obligations` include the invoices'. `obligations` go by due date, then document number, then term order.

**Sales plan (area 6)**
- `SalesPlanEntryView` and `SalesPlanDecisionView` gain `invoiceReference: string | null`. A set one links to the invoice's page.
- `DecisionKind` gains, last, `sales-invoice-mismatch` «مغایرت فاکتور»: title «فاکتور <number>», or «فاکتور <reference>» when it is not in Nosa; amount, what it still owes.
- `invoicesWithoutProforma` is renamed `invoicesWithoutTerms`: `{ count, amount }` of the invoices with an unlinked part and no terms in force. Its sentence is spec §5.7's, linking to `/finance/invoices`.

**Audit log**, `recordType: 'SalesInvoice'` «فاکتور فروش», subject «فاکتور <number>» (the reference when not in Nosa), visible as `Proforma` is. `InvoiceTermsRegistered` «ثبت شرایط تسویه», `InvoiceTermsChanged` «تغییر شرایط تسویه»: lines `settlementTerms`, `reason` when given. `InvoiceTermsRemoved` «حذف شرایط تسویه»: line `reason`.

**UI**
- Menu «مالی › فاکتورهای بدون پیش‌فاکتور», after «پیش‌فاکتورها». Route `/finance/invoices`; the page `/finance/invoices/:reference`.
- List: `h1` and table «فاکتورهای بدون پیش‌فاکتور»; columns «شماره», «تاریخ», «مشتری», «مبلغ بدون پیش‌فاکتور», «باقی‌مانده», «وضعیت», «هشدار»; missing values «-». Filter «وضعیت»: «بدون شرایط تسویه» (default), «دارای شرایط تسویه», «همه». Search field «جستجوی شماره، مشتری یا کد تفصیلی». Summary: «<n> فاکتور بدون شرایط تسویه، به مبلغ <x> ریال». Empty: «فاکتوری یافت نشد.»
- Page: `h1` «فاکتور <number>»; a `<dl>` «مشتری» (a link to the account), «تاریخ», «مبلغ کل (ریال)», «مبلغ بدون پیش‌فاکتور (ریال)»; buttons «ثبت شرایط تسویه» (or «ویرایش شرایط تسویه» with terms) and «حذف شرایط تسویه»; region «هشدارها»; tables «شرایط تسویه», «تعهدات» and «سابقه».
- Terms dialog, titled as its button: rows as `proforma-terms-dialog.ts` pins them (group «ردیف N», «نوع مبلغ», «مبلغ (ریال)» or «درصد», «روش پرداخت», «مبنای سررسید», «تاریخ سررسید» or «تعداد روز», «حذف ردیف N», «افزودن ردیف»), without «نوع» and «تحویل». «مبنای سررسید» offers «تاریخ مشخص» and «پس از فاکتور». Also: a button «کل مبلغ در تاریخ فاکتور»; the live «جمع (ریال)» beside the amount to reach; the textarea «دلیل» only with terms in force; the warning of spec §5.5; «انصراف» / «ثبت».
- Removal dialog «حذف شرایط تسویه»: textarea «دلیل», «انصراف» / «ثبت».
- On the account's tables an invoice's obligation shows «-» under «پیش‌فاکتور», and its title links to the invoice. Texts that end in «پیش‌فاکتور <n>» leave that part out for it: «تخصیص دریافت سند 520 به قسط 1 فاکتور 10800», input «مبلغ قسط 1 فاکتور 10800».

**Seeding:** unchanged. Area 6 already gave a seeded invoice its `customer`; dropping an invoice from the seed takes it out of Nosa.

---

### Task 1: Gherkin (orchestrator; checkpoint)

**Files:**
- Create: `acceptance-tests/specs/finance/invoices-without-proforma.feature`
- Modify: `acceptance-tests/specs/finance/sales-cash-plan.feature` (the invoice notice)

- [ ] **Step 1:** Write the feature in Persian, tagged `@planned @task-finance-invoices-without-proforma`, reusing the background and step wording of `sales-cash-plan.feature` (today is 1405/10/10; invoice 10800 of پناهنده for 50,000,000 on 1405/10/03; invoice 10801 of الکتریک پارس, 30,000,000 with 20,000,000 linked). Rules, one or more examples each:
  1. The list shows both invoices, 10801 with 10,000,000, both «بدون شرایط تسویه».
  2. Terms of 40% cash on the invoice date and the remainder by cheque 60 days later make obligations of 20,000,000 due 1405/10/03 and 30,000,000 due 1405/12/03.
  3. «کل مبلغ در تاریخ فاکتور» makes one obligation of the whole amount.
  4. Terms that don't add up, a zero instalment, two remainders and a date before the invoice are refused.
  5. A receipt allocated on the customer's account lowers what is owed. Changing or removing the terms is then refused until it is undone.
  6. Changing and removing need a reason, and both show in the history.
  7. A changed amount in Nosa, and an invoice Nosa dropped, show «مغایرت فاکتور». Saving again clears the first; removing closes the second.
  8. An invoice linked after its terms were entered can't be converted until the terms are removed.
  9. An invoice converted, then unlinked in Nosa, can't take terms until the conversion is undone.
  10. The customer's pro-forma that isn't fully invoiced is named in the dialog, also when it is wholly prepaid, and saving still works.
  11. In the تراز: before terms the notice counts the invoice; after them its obligations count as firm; an overdue one and a mismatched one are listed.
  12. The three finance roles can do it; other roles can't.
- [ ] **Step 2:** In `sales-cash-plan.feature`, change the notice's sentence to spec §5.7's. Its count and amount stay.
- [ ] **Step 3:** Checkpoint: the user and Sina approve, and Sina confirms the four points of spec §8. Nothing below starts before this.

### Task 2: Read invoices by reference (backend-engineer)

**Files:**
- Modify: `domain/value/unlinked-invoice.ts`, `domain/service/sales-documents.port.ts`, `infrastructure/nosa/unlinked-invoices.sql.ts`, `infrastructure/nosa/nosa-sales-documents.ts`, `infrastructure/testing/in-memory-sales-documents.ts`, `application/support/stub-sales-documents.ts`
- Test: `infrastructure/testing/in-memory-sales-documents.spec.ts`

**Interfaces:**
- Produces:

```ts
export interface UnlinkedInvoice {
  /* area 6's fields */
  readonly amount: bigint;       // the unlinked part; 0n is possible from invoicesByReferences only
  readonly totalAmount: bigint;
}
// SalesDocuments: whatever their date or link; one no longer held is not answered; [] asks nothing.
// `start` decides only which pro-formas count as linked.
invoicesByReferences(references: readonly string[], start: FinanceStartDate): Promise<UnlinkedInvoice[]>;
```

- [ ] **Step 1: Write the failing tests:**
  - `gives an unlinked invoice's total beside its unlinked part`: total 30,000,000, 20,000,000 linked → `amount` `10_000_000n`, `totalAmount` `30_000_000n`.
  - `answers asked invoices whatever their date or link`: one before the start, one wholly linked (`amount` `0n`), one unknown → the first two.
  - `counts a line of a series-20 pro-forma from before the start as unlinked`, in both reads. This changes area 6's rule.
- [ ] **Step 2:** Run `src/modules/finance/infrastructure/testing/in-memory-sales-documents.spec.ts`. Expected: FAIL, no such method.
- [ ] **Step 3:** Implement the type, the port, the in-memory source and the stub.
- [ ] **Step 4:** Run it again. Expected: PASS.
- [ ] **Step 5: Change the Nosa query** to this shape, shared by both reads. It was run on Nosa on 2026-12-22, without the pro-forma date condition: 10347 gave 0 of 16,592,000,000, and 5132 gave all of 12,117,600,000.

```sql
WITH line AS (
  SELECT s.sart_Key, s.sart_Series, s.sart_CustKey, a.art_Date,
         <price − direct discount + direct tax + direct fare, each ISNULLed to 0> AS amount,
         CASE WHEN EXISTS (<area 6's subquery: a series-@series pro-forma behind st.str_InvTransKey, now also with pr.pr_Date >= CAST(@start AS date)>) THEN 1 ELSE 0 END AS linked
  FROM dbo._SalesArts AS s
  JOIN dbo._Arts AS a          ON a.art_Key = s.sart_ArtKey
  JOIN dbo._SalesTranses AS st ON st.str_ArtKey = s.sart_ArtKey
  WHERE s.sart_DocKind = 0 AND <filter>)
SELECT …, <inRials(SUM(CASE WHEN linked = 0 THEN amount ELSE 0 END))> AS amount, <inRials(SUM(amount))> AS totalAmount
FROM line LEFT JOIN dbo._InvCenters … LEFT JOIN dbo._Dets …
GROUP BY <the invoice's and customer's columns>
```

  `<filter>` is `a.art_Date >= CAST(@start AS date)` for the first read, with rows of 0 or less left out in the mapping; and `N',' + @invoiceKeys + N',' LIKE N'%,' + CONVERT(nvarchar(40), s.sart_Key) + N',%'` for the second, as `receipts.sql.ts` passes keys. Only references of 1–40 digits are asked.
- [ ] **Step 6:** Run `make backend/lint` and `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): read sales invoices by reference`.

### Task 3: The invoice's agreement (backend-engineer)

**Files:**
- Create: `domain/value/term-amounts.ts`, `domain/value/invoice-terms.ts` and its spec, `domain/value/invoice-flags.ts` and its spec, `domain/invoice-agreement.aggregate.ts` and its spec, `domain/service/invoice-agreement.repository.ts`, `domain/events/invoice-terms-{registered,changed,removed}.event.ts`, one exception per new problem type
- Modify: `domain/value/settlement-terms.ts` and `domain/value/settlement-term.ts` (share the arithmetic and the checks)

**Interfaces:**
- Consumes: `UnlinkedInvoice` (Task 2); `Obligation`, `SettledObligations`, `TermAmount`, `PaymentMethod`.
- Produces:

```ts
// term-amounts.ts, moved out of SettlementTerms with its behaviour unchanged
export function termAmountsAgainst(total: bigint, amounts: readonly TermAmount[]): bigint[];

// invoice-terms.ts
export type InvoiceTermDue = { readonly basis: 'date'; readonly date: CalendarDate } | { readonly basis: 'after-invoice'; readonly days: number };
export interface InvoiceTerm { readonly amount: TermAmount; readonly methods: readonly PaymentMethod[]; readonly due: InvoiceTermDue }
export class InvoiceTerms {
  static of(terms: readonly InvoiceTerm[]): InvoiceTerms;
  list(): readonly InvoiceTerm[];
  titles(): string[];
  resolve(invoice: Pick<UnlinkedInvoice, 'date' | 'amount'>): { title: string; amount: bigint; dueDate: CalendarDate; methods: readonly PaymentMethod[] }[];
  assertAcceptable(invoice: Pick<UnlinkedInvoice, 'reference' | 'date' | 'amount'>): void; // the contract's last five, in order
}

// invoice-agreement.aggregate.ts
export interface InvoiceWriteContext { readonly invoice: UnlinkedInvoice | null; readonly by: { userId: string; name: string }; readonly at: Date; readonly settled: SettledObligations }
export class InvoiceAgreement {
  static untouched(reference: string): InvoiceAgreement;
  static fromPersistence(stored: StoredInvoiceAgreement): InvoiceAgreement;
  reference(): string; version(): number; terms(): InvoiceTerms | null;
  obligations(): readonly Obligation[]; activeTotal(): bigint; history(): readonly InvoiceEntry[];
  saveTerms(expected: { version: number; amount: bigint }, terms: InvoiceTerms, reason: string | null, convertedElsewhere: bigint, context: InvoiceWriteContext): void;
  removeTerms(expectedVersion: number, reason: string | null, context: InvoiceWriteContext): void;
}

// invoice-flags.ts; invoice is null when not in the sales data from the start date on
export type InvoiceFlag = 'invoice-mismatch' | 'customer-mismatch' | 'no-detail-code' | BouncedChequeFlag;
export function invoiceTermsFlags(invoice: UnlinkedInvoice | null, terms: InvoiceTerms | null, active: readonly Obligation[], settled: SettledObligations, bounced: readonly BouncedChequeFlag[]): InvoiceFlag[]; // bounced: computed as area 5 does for a pro-forma

export abstract class InvoiceAgreementRepository { find(reference): Promise<InvoiceAgreement | null>; save(agreement): Promise<void> }
```

`version()` is the history's length, as in areas 1–2. A removal appends an entry and sets the terms to null. Obligations are always `firm`, and go out with `terms-changed` in both cases.

- [ ] **Step 1: Write the failing terms tests** (invoice dated 2026-12-24, 50,000,000 Rial unless said):

| Test | Given | Expect |
|---|---|---|
| `splits by percentage and remainder` | 40% at 0 days, remainder at 60 days | 20,000,000 due 2026-12-24; 30,000,000 due 2027-02-22 |
| `gives the last percentage the rounding` | 33% and 67% of 10,000,001 | 3,300,000 and 6,700,001 |
| `titles instalments in order` | two terms | «قسط 1», «قسط 2» |
| `refuses a total below or above the amount` | 49,999,999; 50,000,001 | `InvoiceTermsTotalMismatch` |
| `refuses an instalment that comes to zero` | 10% and 90% of 7 | `SettlementAmountZero` |
| `refuses two remainders` | – | `SettlementTermsMultipleRemainders` |
| `refuses a remainder of nothing` | 50,000,000 fixed and a remainder | `SettlementRemainderZero` |
| `refuses a remainder below zero` | 60,000,000 fixed and a remainder | `InvoiceTermsTotalMismatch` |
| `takes a fixed date on the invoice's day and refuses the day before` | 2026-12-24; 2026-12-23 | accepted; `InvoiceTermDueBeforeInvoice` |

- [ ] **Step 2: Write the failing aggregate tests:** a first save needs no reason, gives firm active obligations, version 1 and one `InvoiceTermsRegistered`; a second needs one, takes the old ones out and emits `InvoiceTermsChanged`; a removal needs one, leaves none active and `terms()` null; a save after a removal needs none and is `register-terms`; each check of the contract in its order; a settled obligation refuses both writes with its title; a removal works with `invoice` null; `convertedElsewhere` of 20,000,000 against total 50,000,000 and amount 50,000,000 is `InvoiceStillConverted`, and against amount 30,000,000 is accepted; settlements read without the lock throw, as area 4's do.
- [ ] **Step 3: Write the failing flag tests:** none when the terms still give the active obligations; `invoice-mismatch` when the amount changed, when the date changed under an after-invoice term, when the invoice is null, and when `amount` is `0n`; none of these without terms; `customer-mismatch` for a settlement from another account; `no-detail-code`.
- [ ] **Step 4:** Run the three specs. Expected: FAIL, modules not found.
- [ ] **Step 5:** Move the arithmetic to `termAmountsAgainst` and run `src/modules/finance/domain`. Expected: every existing spec still passes.
- [ ] **Step 6:** Implement the rest. Run the three specs. Expected: PASS. Commit: `feat(finance): an invoice's own settlement terms`.

### Task 4: Store it, and lock by invoice (backend-engineer)

**Files:**
- Create: `infrastructure/persistence/invoice-agreement.{mapper,repository,reader}.ts`, `application/service/invoice-agreement.reader.ts`, `application/service/invoice-conversion.reader.ts` and its Prisma implementation, `application/support/in-memory-invoice-agreement-repository.ts`, `backend/test/integration/finance-invoice-agreement.int-spec.ts`
- Modify: `backend/prisma/schema/finance.prisma` and its migration, `application/service/customer-lock.ts` and its spec, `infrastructure/finance.module.ts`

**Interfaces:**
- Produces:

```ts
export function invoiceLockKey(reference: string): string; // `finance:invoice:${reference}`
export function exclusively<T>(unitOfWork: UnitOfWork, keys: readonly string[], work: () => Promise<T>): Promise<T>; // each key once, sorted; exclusivelyForCustomers now calls it

export interface InvoiceAgreementRow { readonly reference: string; readonly version: number; readonly terms: InvoiceTerms | null; readonly obligations: readonly Obligation[] }
export abstract class InvoiceAgreementReader {
  withTerms(): Promise<InvoiceAgreementRow[]>;                               // terms in force
  of(references: readonly string[]): Promise<InvoiceAgreementRow[]>;         // any record
}
export abstract class InvoiceConversionReader { activeAmountOf(invoiceReference: string): Promise<bigint> } // on any pro-forma, on the write's transaction
```

Tables: `invoice_agreement` (`reference` key, `version`), `invoice_term` (key `reference, position`; replaced whole), `invoice_obligation` (as `proforma_obligation`, without `kind` and `conversion_id`), `invoice_agreement_entry` (key `reference, position`; action, by, at, reason).

- [ ] **Step 1: Write the failing tests.** Lock spec: `takes customer and invoice locks in one sorted order`, `takes each key once`. Integration spec, as `finance-settlement-terms.int-spec.ts`: a save and a removal read back equal; an obligation taken out stays; two saves from the same version → the second is `InvoiceAgreementChanged`; the audit entry commits or rolls back with the write; `activeAmountOf` sums active conversions of two pro-formas and ignores an undone one.
- [ ] **Step 2:** Run the lock spec. Expected: FAIL.
- [ ] **Step 3:** Implement, with the version-guarded write of `proforma-status.repository.ts`. Create the migration with Prisma, never by hand.
- [ ] **Step 4:** Run the lock spec and `make backend/run-unit-tests`. Expected: PASS. The integration spec runs in the wip branch's CI. Commit: `feat(finance): store invoices' terms`.

### Task 5: Pay an invoice's obligations (backend-engineer)

The riskiest task: it changes what area 4 stores and checks. Do the rename first, with no change in behaviour.

**Files:**
- Modify: `domain/value/account-amounts.ts`, `settled-obligations.ts`, `settlement-target.ts`, `account-flags.ts`, `domain/customer-account.aggregate.ts`, `domain/events/account-snapshots.ts`, `domain/service/obligation-settlements.port.ts`, `application/commands/account-write.ts`, `application/queries/account-standing.ts`, `customer-account.read-model.ts`, `get-customer-account/`, `list-customer-accounts/`, `infrastructure/persistence/customer-account.mapper.ts`, `obligation-settlements.ts`, `infrastructure/http/controllers/customer-account/dto/`, `infrastructure/http/finance-problems.ts`, `exception.mapper.ts`, `backend/prisma/schema/finance.prisma` and its migration, `backend/src/modules/audit-logging/application/event-handlers/finance/customer-account-audit-lines.ts`
- Test: the specs beside them, `backend/test/integration/finance-invoice-agreement.int-spec.ts`

**Interfaces:**
- Produces:

```ts
export type ObligationSource = { readonly document: 'proforma' | 'invoice'; readonly reference: string };
export interface SettledObligationRef { readonly source: ObligationSource; readonly obligationId: string } // replaces proformaReference, here and on ActiveSettlement and SettleableObligation
// ObligationSettlements
activeOn(sources: readonly ObligationSource[]): Promise<ActiveSettlement[]>;
```

Columns: `customer_account_settlement` and `customer_account_entry` gain `invoice_reference` and `invoice_obligation_id`, both nullable; the settlement's has a foreign key to `invoice_obligation`. A check constraint on each table allows at most one of the two pairs. Existing rows need no change.

- [ ] **Step 1: Rename.** Introduce `ObligationSource` with `document: 'proforma'` everywhere. Run `make backend/run-unit-tests`. Expected: every spec passes with only its references rewritten. Commit: `refactor(finance): a settlement names its obligation's document`.
- [ ] **Step 2: Write the failing tests:**
  - aggregate: an allocation and a credit spend settle an invoice's obligation; one write can settle a pro-forma's and an invoice's; each refusal of the contract's R for an invoice; a payment above what it still owes; `invoice-settled-from-another-account`.
  - page: an invoice's obligations are listed, titled «قسط 1 فاکتور 10800», and counted in `firmOutstanding`; an invoice gone from Nosa keeps its paid obligation on the page, titled by its reference; a customer known only through an invoice with terms is found.
  - list: that customer is listed; `customer-mismatch` shows on both accounts when a paid invoice changes customer.
  - `sets the opening credit of a customer known only through an invoice with terms`: `customerName` in `account-write.ts` looks there last, before answering that the customer is unknown.
  - `pays an invoice linked after its terms were entered`.
  - `reads no invoice when none has terms and the account names none`: `invoicesByReferences` is not called. It is called once when only the account's history names one, so its number still shows after its terms are removed.
  - HTTP: both references, or neither, is `validation-error`; a pro-forma row's answer is unchanged except for the two new null fields.
  - integration: `a payment and a terms change racing leave no paid obligation out`: one of the two is refused.
- [ ] **Step 3:** Run the specs. Expected: FAIL.
- [ ] **Step 4:** Implement. `writeOnAccount` reads the rows' invoices before the locks, and locks the customers and the invoices with one `exclusively` call. Undoing needs neither the invoice in Nosa nor its lock.
- [ ] **Step 5:** Run `make generate-swagger && make sync-api-contract`, `make backend/lint`, `make lint-architecture`, `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): pay invoices' obligations from receipts and credit`.

### Task 6: Invoices over HTTP (backend-engineer)

**Files:**
- Create: `application/commands/invoice-write.ts`, `application/commands/save-invoice-terms/`, `application/commands/remove-invoice-terms/`, `application/queries/list-invoices/`, `application/queries/get-invoice/`, `application/queries/invoice.read-model.ts`, `infrastructure/http/controllers/invoice/invoice.controller.ts` with its `dto/`, `infrastructure/invoice.http.spec.ts`, `backend/src/modules/audit-logging/application/event-handlers/finance/invoice-audit-lines.ts` and its handlers
- Modify: `application/commands/convert-invoice/convert-invoice.handler.ts` and its spec, `application/commands/proforma-write.ts`, `infrastructure/http/finance-problems.ts`, `exception.mapper.ts`, `infrastructure/finance.module.ts`, `backend/src/modules/audit-logging/application/service/audit-log.repository.ts` and `audit-visibility.ts` (`SalesInvoice` joins `SYSTEM_ADMIN_ONLY`)

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces: the pinned HTTP contract; `writeOnInvoice(sources, reference, actorId, work)`, which reads Nosa, takes `invoiceLockKey(reference)`, then reads the record, its settlements and `activeAmountOf`.

- [ ] **Step 1: Write the failing handler tests**, today 2026-12-31:
  - list: an unlinked invoice without terms; a partly linked one with its unlinked part; one with terms that is now wholly linked, one gone, and one now before the start date, each kept with `invoice-mismatch`; a wholly linked one without terms left out; `stillOwed` after a payment; each Nosa read made at most once.
  - detail: `openProformas` names the customer's approved pro-forma of 100,000,000 with a 20,000,000 invoice converted at 80,000,000, a wholly prepaid one and a closed one with its prepayment, and leaves out an awaiting one, a fully invoiced one and another customer's; a bounced cheque allocated to the invoice raises area 5's flag on the list and the page; `canSaveTerms` and `canRemoveTerms` false once paid; a removed agreement whose invoice is gone still opens.
  - save: each refusal; `invoice-still-converted` for an invoice converted on a pro-forma and then unlinked; a lost race reads as `invoice-agreement-changed`.
  - removal: works for an invoice no longer in Nosa.
  - convert: refused with `invoice-has-own-terms` when the terms cover the linked part; accepted for a partly linked invoice whose terms cover only its unlinked part; for an invoice of 100,000,000 with terms of 50,000,000, later linked half to each of two pro-formas, the first conversion passes and the second is refused; accepted once the terms are removed.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. The convert handler reads `invoicesOfProforma` before the lock, checks `invoice-has-own-terms` under it, and takes the invoice's lock instead of none; add that choice to `ProformaWriteLock`. A pro-forma not found still answers first.
- [ ] **Step 4: Write the failing HTTP tests:** 200s in the contract's shape; every new problem with its Persian detail; a missing `terms` and a `dueBasis` of `after-delivery` as `validation-error`; 403 outside finance; 401; 503. Audit: the three actions with their lines, visible to the System Admin only.
- [ ] **Step 5:** Implement the controller, DTOs, problems and audit handlers. Run them. Expected: PASS.
- [ ] **Step 6:** Run `make generate-swagger && make sync-api-contract`, `make backend/lint`, `make lint-architecture`, `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): terms for invoices without a pro-forma`.

### Task 7: Invoices in the sales plan (backend-engineer)

**Files:**
- Modify: `domain/value/sales-plan.ts` and its spec, `application/queries/get-sales-plan/`, `application/queries/sales-plan.read-model.ts`, `infrastructure/http/controllers/sales-plan/dto/sales-plan.view.ts`, `infrastructure/sales-plan.http.spec.ts`

**Interfaces:**
- Produces: `salesPlan` sources gain `invoices: readonly PlanInvoice[]`:

```ts
export interface PlanInvoice { readonly reference: string; readonly number: string | null; readonly customer: PlanCustomer | null; readonly mismatched: boolean; readonly obligations: readonly PlanObligation[] }
```

`mismatched` is `invoice-mismatch` or `customer-mismatch`. `number` is null when the invoice is not in Nosa.

- [ ] **Step 1: Write the failing tests:** an invoice's obligation due today is a `firm` entry with its `invoiceReference`; yesterday's is `overdue-firm`; a mismatched invoice gives one `sales-invoice-mismatch` of what it still owes and no entry; one not in Nosa is titled by its reference; a fully paid mismatched one gives nothing. Handler: `invoicesWithoutTerms` counts only invoices without terms and drops one once its terms are saved; one customer's plan holds only that customer's invoices; `invoicesByReferences` is called once, and only when some agreement's invoice is missing from the unlinked read.
- [ ] **Step 2:** Run the specs. Expected: FAIL.
- [ ] **Step 3:** Implement. Run them again. Expected: PASS.
- [ ] **Step 4:** Regenerate and sync the spec, then `make backend/lint` and `make backend/run-unit-tests`. Expected: green. Commit: `feat(finance): invoices' obligations in the sales plan`.

### Task 8: The invoice pages (frontend-engineer, after Task 6)

**Files:**
- Create: `frontend/src/app/core/finance/invoices-gateway.ts`; in `frontend/src/app/features/finance/`: `invoices-page.ts`, `invoice-page.ts`, `invoice-terms-dialog.ts`, `invoice-remove-terms-dialog.ts`, `sales-invoice-labels.ts`; a `.spec.ts` for each
- Modify: `frontend/src/app/features/finance/settlement-form.ts` (share the row's amount and method mapping), `server-errors.ts`, `frontend/src/app/app.routes.ts`, `frontend/src/app/core/identity/navigation.ts`, `frontend/src/app/core/audit-log/audit-log-gateway.ts` and its labels, `frontend/a11y/accessibility.spec.ts`

**Interfaces:**
- Consumes: the regenerated client; `RialAmountInput`, `JalaliDatetimeField`, `RevealFormErrors`, `DataSheet`, `PagedRows`, `ErrorBanner`, `DialogHead`; the whole-row link of the pro-forma list.
- Produces: the accessible names of the pinned contract, which Task 10 uses.

- [ ] **Step 1: Write the failing tests:**
  - list: columns, «-» for missing values, the default filter, search by number, name and detail code in Persian or Latin digits, the summary counting only invoices without terms, a row opening its invoice.
  - page: the facts and the account's link; each button only when allowed; the flags with how to fix each; out obligations marked «خارج از محاسبه»; the history.
  - dialog: `fills one remainder row for «کل مبلغ در تاریخ فاکتور» and sends nothing`; the live total; a row without a method, days or date says so and sends nothing; the reason only with terms in force; the warning names each pro-forma; it sends `expectedVersion` and `expectedAmount`; a 400 stays in the dialog; either 409 of a stale page makes the page read again.
  - navigation: after «پیش‌فاکتورها», for the three roles, only while finance is on.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement as a dialog of its own, not as a mode of `proforma-terms-dialog.ts`.
- [ ] **Step 4:** Add both pages and both dialogs, one refused, to the accessibility spec.
- [ ] **Step 5:** Run `make frontend/run-unit-tests`, `make frontend/lint`, `make lint-styles`. Expected: green. Commit: `feat(finance): invoices without a pro-forma`.

### Task 9: The account and plan pages (frontend-engineer, after Tasks 5 and 7)

**Files:**
- Modify: `frontend/src/app/core/finance/customer-accounts-gateway.ts`, `sales-plan-gateway.ts`; in `frontend/src/app/features/finance/`: `account-labels.ts`, `account-settle-dialog.ts`, `customer-account-page.ts`, `sales-plan-page.ts`, `sales-plan-entries-dialog.ts`, `sales-plan-labels.ts`, `invoice-labels.ts`, and their specs

- [ ] **Step 1: Write the failing tests:** an invoice's obligation shows «-» under «پیش‌فاکتور» and links to the invoice; the settlement, undo and history texts leave out «پیش‌فاکتور <n>»; the settle dialog sends `invoiceReference` for it and `proformaReference` for a pro-forma's; plan entries and decisions link to the invoice; the notice's new sentence links to the list, and is hidden at 0; `conversion` shows `invoice-has-own-terms` in its dialog.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. Run the three commands of Task 8, Step 5. Expected: green. Commit: `feat(finance): invoices on the account and plan pages`.

### Task 10: Automate the scenarios (qa-engineer, parallel with Tasks 2–9)

**Files:**
- Create: `acceptance-tests/step-definitions/finance/invoices-without-proforma.steps.ts`, `acceptance-tests/screenplay/finance/invoices-without-proforma.ts`, `acceptance-tests/screenplay/ui/invoices-page.ts`
- Modify: `acceptance-tests/step-definitions/finance/sales-cash-plan.steps.ts` (the sentence, if it is spelled out there), both features (untag the new one)

- [ ] **Step 1:** Automate the feature. Nosa's data goes through the testing endpoints and earlier decisions through the API. Entering, changing and removing terms, paying, and what the pages show go through the UI. Refusals the page offers no button for go through the API. Reuse existing finance steps and define none twice.
- [ ] **Step 2:** Run `make acceptance-tests/typecheck` and `make acceptance-tests/lint`. Expected: green.
- [ ] **Step 3:** After Task 9, dispatch a scoped run with `-f paths="specs/finance" -f acceptance-only=true` until every scenario passes. The whole area runs, because Task 5 touches area 4.
- [ ] **Step 4:** Remove the two tags. Commit: `test(finance): invoices without a pro-forma`.

### Task 11: Guardrails, docs and staging (orchestrator)

- [ ] **Step 1:** Run `make fix-violations`, then the wip branch's CI run (scoped if `make acceptance-scope` allows). Expected: green. Then a review, with Task 5 read closely.
- [ ] **Step 2:** Update the three finance `CLAUDE.md` places (root, backend module, frontend) and the big picture's §9 (area 3b done, area 7 next).
- [ ] **Step 3: By hand on staging, with the user:**
  - compare the list's count and three amounts with Nosa's invoice list (92 on 2026-12-22);
  - check that 10347, which is linked, is not listed;
  - enter terms for one real invoice, pay it from a real receipt, find it in the تراز, then undo both;
  - open invoice 5132 and, if pro-forma 1405090201 is approved and not fully invoiced, check the warning.

## Building the agreed scenarios

The agreed scenarios are listed in the spec's "Scenarios" table: one new feature file,
`acceptance-tests/specs/finance/invoices-without-proforma.feature`, already written and tagged
`@planned @task-finance-invoices-without-proforma` on its feature line. It replaces and removes nothing.
Task 1, Step 1 is done by this file; Task 10 automates it. These tasks finish the work:

### Task S1: Replace the pending step definitions (qa-engineer, with Task 10)

**Files:**
- Delete: `acceptance-tests/step-definitions/finance/finance-invoices-without-proforma.planned.steps.ts`
- Create or modify: the real definitions named in Task 10

- [ ] **Step 1:** For every step in `finance-invoices-without-proforma.planned.steps.ts`, write a real definition in Task 10's files, with `{actor}`, `{actorName}`, `{string}` and `{int}` parameters in place of the literal personas and values, so that one definition covers the step's every use. Reuse the existing finance definitions (`invoice-conversion.steps.ts`, `receipts-and-credit.steps.ts`, `settlement-terms.steps.ts`, `proforma-status.steps.ts`, `finance-sales-cash-plan.planned.steps.ts` or its built successor) and never define a step twice.
- [ ] **Step 2:** Add the refusals «جمع شرایط تسویه با مبلغ بدون پیش‌فاکتور برابر نیست» (`invoice-terms-total-mismatch`), «سررسید قبل از تاریخ فاکتور» (`invoice-term-due-before-invoice`) and «مبلغ قسط صفر» (`settlement-amount-zero`) to a refusal map of their own. «الباقی صفر», «بیش از یک الباقی», «تعهد تسویه شده است», «لزوم ذکر دلیل» and «عدم دسترسی» are already defined and stay where they are.
- [ ] **Step 3:** The `پیغام "…" نشان داده شود` texts of this feature, and those of the sales plan, are literal pending steps today. When building them, merge them with the sales plan's into one `{string}` definition that dispatches on the page, as `receipts-and-credit.steps.ts` (near `NO_ACCOUNT_MATCHES`) asks, so that none is ambiguous.
- [ ] **Step 4:** Delete the planned step file. Run `make acceptance-tests/typecheck` and `make acceptance-tests/lint`. Expected: green, no undefined or ambiguous steps.

### Task S2: Untag the feature (qa-engineer, Task 10 Step 4)

- [ ] **Step 1:** Once every scenario of `invoices-without-proforma.feature` passes in the scoped run of Task 10, Step 3, remove `@planned @task-finance-invoices-without-proforma` from its feature line. Nothing else in the file changes.
- [ ] **Step 2:** In `acceptance-tests/specs/finance/sales-cash-plan.feature`, change the notice scenario's sentence to spec §5.7's (Task 1, Step 2). That file belongs to `finance-sales-cash-plan`, so it was not changed when the scenarios were agreed: its scenario «فاکتورهایی که پیش‌فاکتور ندارند با تعداد و مبلغ اعلام می شوند» still reads «… پیش‌فاکتور ندارد …», and it contradicts the new feature's «فاکتورهایی که شرایط تسویه ندارند با تعداد و مبلغ در تراز اعلام می شوند» until it is changed. Change only the sentence; the count and amount stay. Update its step definition with it.
- [ ] **Step 3:** Commit with Task 10's commit.

Must be finished first: #184
