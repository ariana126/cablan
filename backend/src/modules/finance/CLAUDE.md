# Finance (`src/modules/finance/`)

The sales side of management's cash plan: ADR 0012, design
`docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md`. It was built one area at a
time. **Read the design of the area you change before its code**: comments cite its sections (§) and rules, and
the plan of the same name in `docs/superpowers/plans/` pins the HTTP contract.

| Area | Design, `docs/superpowers/specs/` |
| --- | --- |
| 1 status | `2026-12-20-finance-proforma-status-design.md` |
| 2 terms, deliveries, obligations | `2026-12-21-finance-settlement-terms-design.md` |
| 3 converting invoices | `2026-12-21-finance-invoice-conversion-design.md` |
| 3b invoices without a pro-forma | `2026-12-22-finance-invoices-without-proforma-design.md` |
| 4 receipts, credit | `2026-12-21-finance-receipts-credit-design.md` |
| 5 cheques | `2026-12-22-finance-cheques-design.md` |
| 6 sales plan «تراز فروش» | `2026-12-22-finance-sales-cash-plan-design.md` |
| 7 sales returns | `2026-12-22-finance-sales-returns-design.md` |
| 7b changes of agreement | `2026-12-22-finance-agreement-changes-design.md` |
| 8 follow-ups, statement, cheque list | `2026-12-22-finance-follow-up-design.md` |
| receipt triage | `2026-12-28-finance-receipt-triage-design.md` |
| opening obligations | `2026-12-28-finance-opening-obligations-design.md` |

**Read [infrastructure/nosa/CLAUDE.md](infrastructure/nosa/CLAUDE.md) before** changing `SalesDocuments` or
anything it answers, connecting a stack to Nosa, or looking into a wrong amount or a 503.

## Rules for all of finance

- **Isolated both ways**: no production or maintenance module imports it, nor it them; identity and audit are
  reached through framework ports. Only `infrastructure/nosa/` knows Nosa. Dependency-cruiser checks all of it.
- **Nothing from Nosa is stored.** Finance's records hold Nosa's reference to a document, never its amount, date
  or name. A decision's own amounts, as applied, are finance's.
- **A reference is opaque**, to the client too. Save and look up a record **by the key the source answered with**,
  never the one in the route: a source may find one document under several spellings, and each would get a record
  of its own.
- **Money is a `bigint` in whole Rials**, so these values aren't framework `ValueObject`s, whose equality can't
  read one. On the wire it is a JSON number, exact or a 500, never rounded.
- **Every read asks `FinanceStartDates.current()`**: nothing in Nosa dated before it exists for finance. Don't
  cache it. The exceptions, on purpose, are `receiptsByReferences`, `invoicesByReferences` and `returnsByReferences`:
  they answer documents of any date, since a record of ours may name one that Nosa re-dated.
- **"Today" is the framework clock's date in Tehran** (`CalendarDate.inTehranOf`).
- **Reading never writes.** Flags and mismatches are computed when read, against Nosa's figures now, and never
  stored.
- **Nothing is deleted**: obligations are taken out with a reason, and the rest is undone, decided again or
  removed, also with who and when. An obligation that is out never becomes active again.
- **A list read never asks Nosa per row.** Every read hits the live accounting database.
- **Every route is for `FINANCE_ROLES`**, except: the opening credit and recording or undoing an opening
  obligation are the System Admin's alone, and `receipt-triage` is for `RECEIPT_TRIAGE_ROLES`, where sales has no
  route and which is all the treasurer reaches.
- **A customer's detail code holds «/»**, so it travels in the query or the body, never in the path.
- **A new flag that needs a person needs a follow-up kind too** (`FOLLOW_UP_KINDS`, whose order is the page's).
- **Records in use**: nothing outside a finance record references it, so there is no `DependentsProbe`, and the
  System Admin has no exception. What protects a record is an active settlement or decision.
- A new record type goes in `audit-visibility.ts` (`audit-logging`): only the System Admin sees finance's entries.

### Writes

- **Three aggregates**: `ProformaStatus` (status, terms, deliveries, obligations, conversions, links),
  `InvoiceAgreement` (the terms of an invoice without a pro-forma) and `CustomerAccount` (what was received and
  what it paid). What must commit together lives in one, or is saved in one unit of work, **the account first**:
  the pro-forma's rows name its decisions by a foreign key.
- **One write, one version, one event.** A record's `version` is its number of writes, and a save is a conditional
  write on it, so these repositories aren't `PrismaEntityRepository`s. A lost race is the same 409 as a stale
  version: `proforma-changed`, `invoice-agreement-changed`, `customer-account-changed`. A pro-forma's status moves
  send `expectedStatus` instead (`proforma-status-changed`).
- **The order of refusals is part of the contract.** A missing or blank reason is refused after the status checks,
  so the DTO leaves `reason` optional; don't make it a validation error.
- **An amount the user confirmed is sent back** and refused when it moved (`expectedAmount`,
  `expectedInvoiceAmount`, `expectedToCredit`, `expectedReleased`).
- **A malformed body is refused before all of these**, 404 included: the validation pipe runs before the handler.
- `fromPersistence` checks what every write leaves, and throws a 500 rather than guess.

### Locks

Under Read Committed, two writes that depend on each other must take the same advisory lock.

- **The customer's** (`finance:customer:<code>`): everything that settles or unsettles, and every pro-forma write
  that takes firm obligations out. Converting and re-dating take out forecasts only, so they don't take it.
- **The invoice's** (`finance:invoice:<reference>`): saving or removing its terms, converting it, paying it, and
  deciding or undoing a return of it. Undoing a conversion or a payment only frees room, so it doesn't take it.
- **`exclusively()` (`customer-lock.ts`) is the one way to take several**: all keys in one call, which sorts them.
  Taking them one by one can deadlock.
- **Read Nosa before the lock**, and only the database inside it. What moved meanwhile is a "changed" 409.
- `SettledObligations.readUnderLock` says how a read was made: the aggregates refuse to decide on one made
  without the lock.
- **A close or a return decision writes two records, and reading half of one can throw a 500.** So the pro-forma's page
  and the link candidates read finance's records in one `readOnSnapshot()`, with Nosa before and after it, and the
  customer-account reader and repository load an account in one. The customer's account page, the invoice's page and
  `sales-standing.ts` don't: their reads of different records may be of different moments.

## Obligations

- **One rule derives them**: while a pro-forma is approved and its terms are complete against the final amount
  **now**, every term without an active obligation gets one, capped so that they never add up to more than that
  amount. Every write that can leave a term uncovered ends with it.
- **`firm` is owed, `forecast` is expected.** Only a firm one can be settled. A re-dated one is a new one.
- **An obligation with an active settlement never goes out** (409 `obligation-settled`). A void frees the payments
  first.
- **While a conversion is active**, the pro-forma can't be stepped back or voided and its terms can't change.
  Deliveries can: a new date never moves a conversion's firm obligations.
- **The same sale is never owed twice.** An invoice's own terms and its conversions refuse each other
  (`invoice-has-own-terms`, `invoice-still-converted`), each checked under the invoice's lock.
- **An obligation is never settled from two accounts.** One settled by another customer's account is refused, and
  shown as `customer-mismatch`.
- `ObligationSource` (`{ document, reference }`) says whose obligation a settlement is: a pro-forma's, an
  invoice's, or `opening`, the account's own (`reference` = its detail code; nothing in Nosa stands behind it),
  settled only from that account.
  Switch over all three: `document === 'invoice' ? … : …` silently reads an opening one as a pro-forma's.

## Receipts, cheques and returns

- **A receipt is `pending`, `to-sales` or `set-aside`**: the kind of its latest triage decision on the account, or
  pending with none (`receiptStateOf`). Only one to-sales can be allocated or moved to credit (400
  `receipt-not-to-sales`), and one with an active settlement can't be set aside. So **a spec that uses a receipt
  allocates it to sales first** (`allocatedToSales`), which is a version of the account.
- `CustomerAccount.fromPersistence` refuses an active settlement from a receipt not to-sales, so a data migration
  or fixture that writes the one writes the other.
- **Sales sees only receipts to sales, and `receiptsToSales()` is the one filter**: every read that shows or counts
  receipts goes through it. Four things read all of them, on purpose: the treasurer's list, a customer's name, a bounce
  looked up by reference (a cheque moved to a customer where it is pending still flags the pro-forma it paid), and the
  label of a receipt the account already names.
- **A triage write doesn't go through `writeOnAccount`**, which looks for the customer elsewhere in Nosa and may answer
  `customer-account-not-found`: `writeReceiptDecision` needs the receipt alone, and its 404 is `receipt-not-found`.
- **An account the triage alone wrote doesn't make its customer known to sales** (`hasSalesWrites`): it is not in the
  list, and its page is a 404. Don't ask the entries: `CustomerAccountReader.all()` loads accounts without them.
- **The account page's history leaves out the triage's entries** (`isSalesAction`): they may name a receipt sales
  must not see. `customer_account_set_aside` is the table before triage; nothing uses it.
- **How a voucher's lines become receipts is one rule**, `infrastructure/receipt-grouping.ts`, shared by the Nosa
  adapter and the in-memory source. A cheque is a receipt only in the voucher where it first entered the hand.
- **`bounceOf(receipt)` is the one way to ask whether a cheque is bounced.** A bounced cheque sent out again still
  is, until it is cashed. While its bounce is in force, nothing is allocated or moved to credit from it (400
  `cheque-bounced`).
- **What a bounced cheque paid stays settled, and flagged**, until a person returns it to unpaid or marks it
  awaiting collection, or it is cashed. Its leftover is not unallocated money, in no total and no flag. A wait is
  for one bounce: the next one asks again.
- A cheque that is another customer's now still shows `bounced-cheque` on the pro-forma, on purpose. Undo its
  allocation; no decision is offered.
- **A sales return is never a receipt.** Each part of one is decided whole, on the account: unpaid obligations of
  its invoice first, the rest credit. The person chooses the rows, not that split.
- Goods put back into forecast are an obligation of the pro-forma with the decision's id and **no term of their
  own**. Match by term, and you must skip them.
- A decision in force blocks undoing that part's conversion or changing its invoice's terms
  (`invoice-return-decided`).
- **`SalesReturns` is the one reading of returns**, for the account, the pro-forma, the invoice, the lists and the
  plan. A return Nosa moved to another customer is a mismatch on the account that decided it.

## Voiding, closing and links

- **`ProformaStatus.endingBy()` is the one place an ending is worked out**, for the page, the candidates and the
  write. A void frees every payment as credit; a close releases the part of the prepayment no converted invoice
  used, and frees what was paid of it.
- **A released obligation keeps its amount and stays active**: `stillOwed` is amount − settled − released.
- **Reopening** undoes the releases on **the account that holds them**, which may not be the customer's account
  now. The credit already given stays.
- **A link lives in the new pro-forma's record**, because Nosa's own link field is always empty.

## The sales plan and what follows it

- **`salesPlan()` alone decides what counts.** Each amount is in one place at most: a dated column, or the list
  that needs a decision. The order of precedence is the order of its `if`s.
- **`followUps()` takes the plan's decisions as they are**, from the same reading (`readSalesStanding`, which reads
  each source once), so the two pages can't disagree. Returns are the exception: there each counts by its own
  amount. `settledIssues` holds what is wrong but owes nothing; an issue is there or in `decisions`, never both.
- `planPeriods` stops at 120 months or 366 days, so a wrong year in Nosa can't make a thousand rows.
- `waiting.unallocated` leaves out lines under `cheque-mismatch`, though the customer list counts them.
- **The account's statement («صورت‌حساب تعهدات») is for the team, never for the customer.** A line with
  `counted: false` was paid here but is another customer's now, or its document is gone; no total holds it.
- `mismatchedLines` on the cheque list also counts a line used beyond its amount, which the follow-ups show as
  `receipt-mismatch`.

## The toggle and the settings

- `FINANCE_ENABLED` is `true`, `false` or unset (off); anything else stops the boot. **Off, `FinanceModule` isn't
  imported**: every `/api/finance/*` route is a 404 and Nosa is never reached. `GET /features` tells the client.
- **Production stays off until the business publishes it**: one value in the Hamravesh panel, and a restart.
- **`AppModule` reads it from `process.env` at load time**, which Compose fills. `ConfigModule` loads `.env` too
  late, so a bare `npm run start` without the variables leaves finance off.
- `finance-settings.ts` reads the rest and stops the boot, naming the setting, when one is missing or wrong:
  `FINANCE_START_DATE`, `SALES_DATA_SOURCE` (`in-memory` or `nosa`) and `NOSA_*`.
- **At `NODE_ENV=test` the source is in memory, whatever the settings say.**

## Tests

- `POST` and `PUT /testing/finance/*` replace what the in-memory source holds, and its start date; a truncate
  resets both. Pro-formas are numbered `in-memory-<n>` by their place in the last seeding, so a reseed can hand an
  old status record to another pro-forma: truncate between cases. Invoices, receipts, cheques and returns keep
  their references.
- The HTTP specs run without a database (`signedInTestApp(imports, overrides)`). **Their fixed clock must not run
  ahead of the real date**, or the token reads as expired (401).
- The exception filter logs nothing for an unmapped error, so each finance controller logs an amount too big to be
  exact itself (`exact-rials.ts`). A new one must too.
