# Finance (`src/modules/finance/`)

The sales side of management's cash plan (BRD «مدیریت تعهدات و دریافتی‌های فروش»): ADR 0012,
design `docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md`. Area 0
(plan `docs/superpowers/plans/2026-12-08-finance-shell.md`) is the shell: two sales roles, a startup
toggle, and a read-only list of series-20 pro-formas read **live** from Nosa. Area 1 (design
`docs/superpowers/specs/2026-12-20-finance-proforma-status-design.md`, plan
`docs/superpowers/plans/2026-12-20-finance-proforma-status.md` with its pinned HTTP contract) adds
each pro-forma's **commercial status** — finance's first records of its own, in Postgres. Area 2
(design `docs/superpowers/specs/2026-12-21-finance-settlement-terms-design.md`, plan
`docs/superpowers/plans/2026-12-21-finance-settlement-terms.md` with its pinned contract) adds its
**settlement terms, delivery schedule and obligations** to the same record. Area 3 (design
`docs/superpowers/specs/2026-12-21-finance-invoice-conversion-design.md`, plan
`docs/superpowers/plans/2026-12-21-finance-invoice-conversion.md` with its pinned contract) adds the
**conversion of the invoices Nosa links to a pro-forma** into firm obligations, inside the same
record too. Area 4 (issue #175, design
`docs/superpowers/specs/2026-12-21-finance-receipts-credit-design.md`, plan
`docs/superpowers/plans/2026-12-21-finance-receipts-credit.md` with its pinned contract) adds the
**receipts read from Nosa, their allocation to firm obligations and each customer's credit**, in a
second aggregate, the customer account. Area 5 (issue #183, design
`docs/superpowers/specs/2026-12-22-finance-cheques-design.md`, plan
`docs/superpowers/plans/2026-12-22-finance-cheques.md` with its pinned contract) reads **what became of
each received cheque** and adds the two decisions on a bounced one to that account. Area 6 (issue
#184, design `docs/superpowers/specs/2026-12-22-finance-sales-cash-plan-design.md`, plan
`docs/superpowers/plans/2026-12-22-finance-sales-cash-plan.md` with its pinned contract) is the
**sales cash plan**, «تراز فروش»: a read-only report over all of it. Area 3b (issue #185, design
`docs/superpowers/specs/2026-12-22-finance-invoices-without-proforma-design.md`, plan
`docs/superpowers/plans/2026-12-22-finance-invoices-without-proforma.md` with its pinned contract) gives
**an invoice no pro-forma stands behind** settlement terms of its own: a third aggregate, paid on the
customer's account like a pro-forma. Area 7 (issue #186, design
`docs/superpowers/specs/2026-12-22-finance-sales-returns-design.md`, plan
`docs/superpowers/plans/2026-12-22-finance-sales-returns.md` with its pinned contract) reads the **sales
returns** and adds the decision on each to that account. Area 7b (issue #187, design
`docs/superpowers/specs/2026-12-22-finance-agreement-changes-design.md`, plan
`docs/superpowers/plans/2026-12-22-finance-agreement-changes.md` with its pinned contract) lets a **paid**
pro-forma be voided or closed, and links a new one to the old one it replaces or adds to. Area 8 (issue #188,
design `docs/superpowers/specs/2026-12-22-finance-follow-up-design.md`, plan
`docs/superpowers/plans/2026-12-22-finance-follow-up.md` with its pinned contract) only reads: the
**follow-ups**, a customer's **statement** and the **cheque list**. Follows
the vertical-slice layout in `backend/CLAUDE.md`'s "Architecture" section.

## Where it stands among the modules

- **Isolated.** It imports no production or maintenance module and none imports it
  (`finance-apart-from-production-and-maintenance` and its reverse in `.dependency-cruiser.cjs`,
  on top of `modules-isolated`). It reaches identity and audit only through framework ports.
- **Nothing from Nosa is stored.** Every sales document is read when asked for; finance's own
  records (`proforma_status`, `proforma_status_move`) hold Nosa's reference to a document, never
  its amounts, dates or names. A move's history row holds the acting user's name as it stood, like
  every other module's history.
- **Only `infrastructure/nosa/` knows Nosa** — its tables, the SQL Server driver (`mssql`), its
  TLS quirks. `sql-server-driver-only-in-nosa` and `nosa-only-from-finance-infrastructure` enforce
  it. The domain and application see the sales data only through ports.

## Endpoints

Every route is `FINANCE_ROLES`; every other role gets 403 — except the opening credit, the System
Admin's alone.

| Route | Does |
|---|---|
| `GET /finance/proformas` | `{ items: ProformaView[] }` — series 20, `date >= start`, date desc then number desc (numeric), **every status** (filtering by status is the client's) |
| `GET /finance/proformas/:reference` | `ProformaDetailView`, or 404 `proforma-not-found` when the reference is not in the sales data now |
| `POST /finance/proformas/:reference/approval` | `{ expectedStatus, approvalDate? }` (absent = today in Tehran) → 204 |
| `POST /finance/proformas/:reference/step-back` | `{ expectedStatus, reason }` → 204 |
| `POST /finance/proformas/:reference/voiding` | the same, with `expectedToCredit?`, `expectedReleased?` (absent = 0; area 7b) → 204 |
| `POST /finance/proformas/:reference/closure` | the same as voiding → 204 |
| `POST /finance/proformas/:reference/reopening` | `{ expectedStatus, reason }` → 204 |
| `GET /finance/proformas/:reference/link-candidates` | `{ items }` — the same customer's other pro-formas, newest first, with what a replacement would do and why either kind is refused (area 7b) |
| `POST /finance/proformas/:reference/link` | `{ kind, targetReference, expectedVersion, expectedTargetStatus, expectedToCredit?, expectedReleased?, reason? }` → 204 (area 7b) |
| `POST /finance/proformas/:reference/link-removal` | `{ expectedVersion, reason? }` → 204; the reference is the link's `holder` (area 7b) |
| `PUT /finance/proformas/:reference/settlement-terms` | `{ expectedVersion, reason?, terms: [...] }` → 204 (area 2) |
| `PUT /finance/proformas/:reference/deliveries` | `{ expectedVersion, reason?, deliveries: [...] }` → 204 (area 2) |
| `GET /finance/proformas/:reference/invoices/:invoiceReference/conversion-proposal` | the proposal (area 3), with the record's `version` |
| `POST /finance/proformas/:reference/invoices/:invoiceReference/conversion` | `{ expectedVersion, expectedInvoiceAmount, reason?, firm: [...], shrinks: [...] }` → 204 (area 3) |
| `POST /finance/proformas/:reference/invoices/:invoiceReference/conversion-undo` | `{ expectedVersion, reason? }` → 204 (area 3) |
| `GET /finance/invoices` | `{ items }` — the invoices with a part no pro-forma stands behind, and those with terms in force; newest first, those not in Nosa last (area 3b) |
| `GET /finance/invoices/:reference` | the invoice's page, or 404 `sales-invoice-not-found` unless the list shows it, it has a history, it has a return, or a return decision in force names it (area 7) |
| `PUT /finance/invoices/:reference/settlement-terms` | `{ expectedVersion, expectedAmount, reason?, terms: [...] }` → 204 |
| `POST /finance/invoices/:reference/settlement-terms-removal` | `{ expectedVersion, reason? }` → 204 |
| `GET /finance/customer-accounts` | `{ items }` — every customer of a pro-forma, receipt or invoice with terms from the start on, or with an account record, with its totals and flags (area 4) |
| `GET /finance/customer-account?detailCode=` | the account page, or 404 `customer-account-not-found` (area 4); the detail code holds «/», so it travels in the query or the body, never the path |
| `POST /finance/customer-account/allocations` | `{ detailCode, expectedVersion, receiptReference, rows: [{ proformaReference` or `invoiceReference`, obligationId, amount }] }` → 204 |
| `POST /finance/customer-account/credit-moves` | `{ detailCode, expectedVersion, receiptReference, amount }` → 204 |
| `POST /finance/customer-account/credit-spends` | `{ detailCode, expectedVersion, rows }` → 204 |
| `POST /finance/customer-account/allocation-undo` · `credit-spend-undo` · `credit-move-undo` | `{ detailCode, expectedVersion, allocationId` / `creditSpendId` / `creditMoveId`, `reason? }` → 204 |
| `POST /finance/customer-account/set-asides` · `bring-backs` | `{ detailCode, expectedVersion, receiptReference, reason? }` → 204 |
| `POST /finance/customer-account/cheque-returns` · `cheque-waits` | the same body → 204 (area 5) |
| `POST /finance/customer-account/return-decisions` | `{ detailCode, expectedVersion, partReference, expectedAmount, rows: [{ obligationId, amount }], forecast?: { amount, date, expectedProformaVersion } }` → 204 (area 7) |
| `POST /finance/customer-account/return-decision-undo` | `{ detailCode, expectedVersion, decisionId, expectedProformaVersion?, reason? }` → 204 (area 7) |
| `GET /finance/sales-plan?by=&from=&to=&detailCode=` | the plan by Jalali `month` (default) or `day`, for everyone or one customer (area 6); 400 `sales-plan-range-invalid` / `sales-plan-range-too-long` |
| `GET /finance/follow-ups` | `{ items: FollowUpView[] }` — everything that needs a person, sorted by kind, date, then amount; no parameters (area 8) |
| `GET /finance/cheques` | the received cheques by due date, with `today`, `receivedFrom` and `mismatchedLines`; no parameters (area 8) |
| `POST /finance/customer-account/opening-credit` | `{ detailCode, expectedVersion, amount ≥ 0, reason? }` → 204 — **System Admin only** |

`ProformaView` is `{ reference, number, date, validUntil, customer: { detailCode, name }, finalAmount,
status, approvalDate, flags }` (the contract pinned in the plans): dates ISO `YYYY-MM-DD`, `validUntil` `null` when the pro-forma
has none, a customer matching no detail account as `{ detailCode: null, name: null }` (the domain
holds `customer: null`; `ProformaView.of` spreads it), `finalAmount` a JSON number in Rial — exactly, or a 500: an amount beyond
`Number.MAX_SAFE_INTEGER` is never rounded; `ProformaView.of` throws and the controller logs it
(the exception filter logs nothing for an unmapped error).
`status` is `awaiting` | `approved` | `void` | `closed`; `approvalDate` `null` unless approved (kept
while void or closed after an approval, cleared by a step back); `flags` (below) in their fixed
order. `ProformaDetailView` adds `allowedMoves` (`approve` | `step-back` | `void` | `close` |
`reopen`, in that order) and `history`, newest first, each
`{ move, fromStatus, toStatus, by /* the name */, at /* ISO instant */, reason, approvalDate }`.
`reference` is opaque: the client never parses it. The sales data unreadable is **503
`sales-data-unavailable`** (`FinanceExceptionMapper`, registered in `exception.filter.ts`), detail
«اطلاعات نوسا در دسترس نیست»; the cause is logged, never sent.

`FINANCE_ROLES` (`@framework/domain`) is the system admin and the two sales roles,
`sales_accountant` («حسابدار فروش») and `sales_manager` («مدیر فروش»), who reach nothing outside
finance — `src/route-roles.spec.ts` pins both directions. `role` is a plain string column, so the
two roles needed no migration.

A move's refusals, in the pinned order: 404 `proforma-not-found` (not in the sales data now); 409
`proforma-status-changed` (`expectedStatus` ≠ the current status); 409 `proforma-move-not-allowed`;
400 `proforma-move-reason-required` (missing or blank, every move but approve); then approve only,
400 `approval-date-in-future`, 400 `approval-date-before-proforma`, 409 `proforma-expired` (approval
date after `validUntil`). Each `detail` is the Persian sentence the contract pins
(`infrastructure/http/finance-problems.ts`, which the mapper reads — kept apart from the Swagger
schemas because `FinanceExceptionMapper` is loaded while `@framework/infrastructure` is still
loading, so nothing it imports may import that barrel). A malformed body is the usual 400
`validation-error`: an unknown `expectedStatus`, a date that is not an existing `YYYY-MM-DD`, a
reason that is not a string or longer than 500 characters once trimmed. A missing or blank reason
is deliberately **not** a validation error (the DTO leaves `reason` optional), so it is refused
after the status checks, as the contract orders.

## Pro-forma status (area 1)

- **`ProformaStatus`** (`domain/proforma-status.aggregate.ts`), keyed by the sales data's
  reference (its `Identity` is the reference string): status, approval date, the status before a
  void or close, and its moves (`ProformaMove`: move, from/to, `by` = user id and name as they
  stood, `at`, reason, approval date), oldest first. A pro-forma with no record is `untouched` —
  awaiting, created by its first move; nothing ever deletes a record or a move.
  `fromPersistence` throws (a 500) on a stored record the moves could not have left: void or
  closed without the status before, closed from anything but approved, approved without an
  approval date.
- **Moves** (design §5.1): approve (awaiting), step back (approved → awaiting, clears the approval
  date), void (awaiting/approved, remembers the status before), close (approved), reopen
  (void/closed → the status before; approved keeps its earlier approval date). Every move checks,
  in order, the status the user saw, the move, then its reason (trimmed, 1–500) or approve's date:
  not after today in Tehran, not before the pro-forma's date, not after `validUntil` (expired goes
  by the approval date, not today; a missing validity date or detail code never blocks; reopen is
  not held to expiry). One event per move — `ProformaApproved`, `ProformaSteppedBack`,
  `ProformaVoided`, `ProformaClosed`, `ProformaReopened`, all extending `ProformaStatusMoved`
  (`domain/events/`): reference, number and customer name as they stood (from the sales data at
  the move), from/to, reason, approval date (ISO). `audit-logging` subscribes to them.
- **Flags** (`domain/value/proforma-flags.ts`), computed when read from the framework clock's date
  in Asia/Tehran (`CalendarDate.inTehranOf`), never stored: `expires-soon`
  (`validUntil − 3 ≤ today ≤ validUntil`) and `expired` (`today > validUntil`) only while awaiting
  (an approved pro-forma doesn't expire: validity is only the customer's time to accept); `no-validity-date`; `no-detail-code` (customer `null`).
- **`MoveProformaHandler`** (one command, `MoveProformaCommand` with the move kind): the pro-forma
  by `SalesDocuments.proformaByReference(reference, start)` (and `start.includes`), else
  `ProformaNotFound`; the record or an untouched one, **by the key the source answered with**
  (`proforma.reference`, never the route's value — a source may find one pro-forma under several
  spellings of its key, and each would otherwise get a record and an audit trail of its own;
  `GetProformaHandler` reads the same way); the actor's name through
  `DisplayNameProvider`; the move; `ProformaStatusRepository.save()`.
- **Queries.** `ListProformasHandler`: one sales-data read and one `ProformaStatusReader`
  (`application/service/`) read of every record's current status, matched by reference; a record
  whose pro-forma left the sales data is kept and simply not shown (design §5.4).
  `GetProformaHandler`: one `proformaByReference` read and the record (`ProformaStatusRepository.find`).
- **Persistence** (`infrastructure/persistence/`, schema `prisma/schema/finance.prisma`, migration
  `20261220111832_finance_proforma_status`). `PrismaProformaStatusRepository` is not a
  `PrismaEntityRepository`: a save is a conditional write. `proforma_status.version` is the record's
  number of moves; a first move inserts the row (the primary key on `reference` is the backstop), a
  later one updates it `WHERE version = <loaded>`, then the new moves are appended
  (`proforma_status_move`, `UNIQUE (reference, position)`). Of two racing moves, the later commit
  finds the insert taken (P2002) or the update matching no row, and is refused as
  `ProformaStatusChanged` — no lost update, no lock held across the read. The write and its events'
  handlers (the audit entry) share one transaction (ADR 0007). `@db.Date` columns hold the day at
  UTC midnight. `PrismaProformaStatusReader` reads on `PrismaService`.
- **Records in use.** Nothing outside the record references it, so there is no
  `DependentsProbe` (area 2's terms live inside the record). No System Admin exception.
- **Tests.** Handler specs use `application/support/`'s `InMemoryProformaStatusRepository` (the
  repository and the reader in one, refusing a lost update like the Prisma one), `FixedClock`,
  `StubDisplayNameProvider`. The HTTP specs (`finance.http.spec.ts`, `proforma-status.http.spec.ts`)
  run without a database: `signedInTestApp(imports, overrides)` swaps the repository, the reader
  and the clock. `test/integration/finance-proforma-status.int-spec.ts` covers Postgres.

## Settlement terms, deliveries and obligations (area 2)

Approach A: the `ProformaStatus` aggregate grew rather than a second one, so a move and the
obligations it creates or takes out commit together. The shapes, the check order and the Persian
details are the plan's pinned contract; what is worth knowing beyond it:

- **One history entry per write.** Every write — a move, a terms save, a deliveries save —
  appends exactly one `ProformaMove` (`register-terms`, `change-terms`, `register-deliveries`,
  `change-deliveries` keep `fromStatus = toStatus`), so **`version()` is the history's length**
  and `proforma_status.version` keeps meaning what area 1 made it mean. The detail view shows it;
  both PUTs send it back as `expectedVersion` (area 1's moves keep `expectedStatus`). The save
  handlers turn the repository's lost-update `ProformaStatusChanged` into `ProformaChanged` (409
  `proforma-changed`), so a race reads the same as a stale version.
- **Values** (`domain/value/`): `SettlementTerm` (amount, methods held in `PAYMENT_METHODS` order,
  due basis), `SettlementTerms` (titles, `resolve(finalAmount, approvalDate, schedule)` → the
  `ResolvedSettlement` read model, `assertAcceptable` in the contract's order), `DeliverySchedule`,
  `Obligation` (`obligationsInReadingOrder`). Money is `bigint` throughout; they are not framework
  `ValueObject`s, whose `JSON.stringify` equality cannot read a `bigint`. `delivery-schedule.ts`
  names the terms through a structural `TermsNamingDeliveries`, not an import, to keep
  `no-circular` quiet. A remainder term beside percentages adding up to 100 or more is refused as
  `SettlementRemainderZero`, whatever rounding would leave it.
- **`Obligation` is a local entity** of the record (framework `Entity`): an identity given when it
  is derived (`Obligation.derived`), the term's title, kind, amount, due date and methods kept as
  they were then (so one taken out keeps its title after the terms change), and `takeOut(reason,
  at, version)`, which refuses an obligation already out — nothing makes one active again. A
  re-dated obligation is a new one (`redatedTo`). The aggregate checks what every write leaves
  (`assertObligationsConsistent`, at the end of each write and in `fromPersistence`, a 500): at
  most one active obligation per term, none active without terms, none active unless approved —
  or closed, firm ones only. `fromPersistence` also refuses a void or closed record that was
  approved without its approval date.
- **One derivation rule.** While approved with terms complete against the final amount *now*,
  every term without an active obligation gets one, dated from the approval date and the
  schedule. Approve, reopen to approved, a terms save (after taking every active one out,
  `terms-changed`) and a deliveries save (after re-dating those of a re-dated delivery,
  `delivery-date-changed`) all end with it; step back and void take every active one out, close
  the forecasts. `outVersion` is the version the taking-out write produced. **Reads never create or
  change an obligation**; the two flags (`incomplete-terms`, `obligations-mismatch`) are computed
  when read, after area 1's, by one domain function, `settlementFlags(standing, finalAmount)` in
  `proforma-flags.ts`, which resolves the terms itself — the aggregate and the list handler's
  reader rows both call it. A missing term is derived at its amount against the final amount now,
  **capped in term order** so the active obligations never add up to more than that amount (design
  §3) — a final amount that fell since approval leaves the kept ones as they were and the new ones
  only the room left; a term left none gets no obligation. Not an aggregate invariant: a write that
  derives nothing (a close, a deliveries save) keeps amounts a fallen final amount may now be below,
  which `obligations-mismatch` signals.
- **The deliveries entry** reads «ثبت» (`register-deliveries`) only when the history holds none
  yet; an emptied schedule saved again is a change.
- **The reason** (trimmed, ≤ 500) is required only while approved and dropped while awaiting.
  A malformed body is the ValidationPipe's 400 `validation-error`, which comes **before** the
  404/409/409/400 checks the contract lists as 1–4, since the pipe runs before the handler.
- **Persistence**: migration `20261221101747_finance_settlement_terms`, tables `proforma_settlement_term` (as entered: a
  percentage's whole number in `amount`) and `proforma_delivery`, keyed by (reference,
  position/number) and **replaced whole** on every save, and `proforma_obligation`, keyed by the
  obligation's id (unique on reference and position): **never deleted** — a save inserts the
  obligations derived since the load (`obligationsSinceLoad`) after those stored, and updates those
  taken out since (`obligationsTakenOutSinceLoad`) only `WHERE state = 'active'`. All of it inside
  the version-guarded write. `PrismaProformaStatusReader`
  reads the terms, deliveries and active obligations' total for the list's flags.
- **Nosa** adds `pm_Name` (`LEFT JOIN dbo._PaymentMethods ON pm_Key = pr_PaymentMethodKey`) and
  `pr_Desc` to the **by-reference query only** (the detail page), trimmed, blank as `null`
  (`ProformaSummary.paymentTerms`); the list query stays without them, since the list shows neither
  and every list read hits live Nosa, so `proformasSince` answers them empty (the in-memory source
  too). Not yet checked by hand on staging. The seed takes optional `paymentMethod` / `description`.
- **Audit**: `Proforma` `TermsRegistered` / `TermsChanged` / `DeliveriesRegistered` /
  `DeliveriesChanged`, lines `settlementTerms`, `deliveries` and `reason` when given
  (`audit-logging/.../finance/settlement-audit-lines.ts`).
- **Records in use**: still no `DependentsProbe` and no System Admin exception — nothing outside
  the record references it.
- **Tests**: `settlement-terms.http.spec.ts`; `test/integration/finance-settlement-terms.int-spec.ts`.

## Invoice conversion (area 3)

Approach A again (design §6): conversions live **inside** the `ProformaStatus` aggregate, so a
conversion, the obligations it makes and takes out, its history entry and its audit entry commit
together, under the same version guard. The shapes, the check order and the Persian details are the
plan's pinned contract; beyond it:

- **The proposal is a pure function**, `proposeConversion` (`domain/value/conversion-proposal.ts`,
  design §5.2), and `assessConversionRequest` checks a request against it in the contract's order
  (rows outside the proposal → `ConversionRowsInvalid`, mapped to the framework's 400
  `validation-error` with `errors`; then the 400s 10–14). An active forecast left out of the request
  shrinks 0, its date kept. The aggregate's `proposeConversion` / `convertInvoice` /
  `undoConversion` run §5.1's refusals (`conversionRefusal`) after the version and the invoice's
  amount. A reason is required only when the request differs from the proposal; convert's and
  undo's `reason` are optional in the DTO, so a missing or blank one is 400
  `proforma-move-reason-required`, as area 1's moves.
- **`InvoiceConversion`** (`domain/value/invoice-conversion.ts`) is a local entity: invoice
  reference, `invoiceAmount` (I), `prepaymentShare` (s), `surplus`, the shrinks (forecast taken
  out, shrink, the row that came back or `null`), reason, who, when, and its undo (who, when,
  reason, the version it produced) — **never deleted**, only marked undone. A firm obligation from
  a conversion carries its `conversionId`; a `ProformaMove` carries `invoiceReference` (the two new
  moves only). The prepayment share used, U, is the active conversions' `prepaymentShare` sum.
- **What changes in areas 1–2** (§5.6): step back and void are refused while a conversion is active
  (`proforma-has-converted-invoices`) and left out of `allowedMoves` (area 7b narrows them further); a terms save is refused (`settlement-terms-locked-by-conversion`, after
  `settlement-not-editable`); deliveries stay editable, and a re-dating never moves a conversion's
  firm obligations. Derivation counts the active conversions: room is F + surplus − active total,
  a term is covered by its own (non-conversion) active obligation, and a missing forecast is the
  term's amount less its active shrinks. A reopen of a closed pro-forma restores **copies** of the
  forecasts that close took out (amount, date) **only for the terms an active conversion shrank**,
  in term order and capped by the room left, and only while the terms are complete; every other
  term is derived again, so with no active conversion a reopen is exactly area 2's. `obligations-mismatch` compares F with the active total **less the
  active conversions' surplus**. `assertObligationsConsistent` counts only non-conversion
  obligations per term.
- **Undo**: the conversion's firms out `conversion-undone`; for each shrink above 0, the term's
  active forecast now out `conversion-undone` and replaced at its amount + the shrink and its own
  date. When none is active: if this conversion shrank it to 0 and no forecast of the term was made
  since, a new forecast of the shrink dated like the row taken out — re-dated from the term only
  when the delivery it follows has another date than it had at the conversion (each shrink keeps
  that date, `delivery_date`); if it went out for another reason (a delivery made undated, say),
  nothing comes back for it. The undo then derives every missing term as area 2 does, the
  conversion no longer active. A shrink of 0 that only moved a remainder's date is not undone (the
  date stays).
- **Flags** `invoice-to-convert` / `invoice-mismatch` come after area 2's, any status, from
  `invoiceFlags(linked, activeConversions)` in `proforma-flags.ts`. The list reads invoices
  **once** (`invoicesLinkedSince(start)`, grouped by pro-forma), the detail and the commands
  `invoicesOfProforma(reference, start)`. An invoice's number in a view is `null` whenever Nosa
  does not link it to this pro-forma now (only the linked read is made).
- **Persistence**: migration `20261221154736_finance_invoice_conversion` — tables
  `proforma_invoice_conversion` (unique on reference and position; the undo's five columns set
  together) and `proforma_conversion_shrink` (with the followed delivery's date at the conversion), `proforma_obligation.conversion_id` (FK) and
  `proforma_status_move.invoice_reference`. The repository inserts the conversions made since the
  load with their shrinks **before** the obligations naming them, and updates those undone since
  only `WHERE undone_at IS NULL`. `PrismaProformaStatusReader` adds the active conversions and
  their surplus for the list's flags.
- **Audit**: `Proforma` `InvoiceConverted` (lines `invoice`, `invoiceAmount`, `prepaymentShare`,
  `firmObligations`, `forecastShrinks` — each of the last two left out when it has no row —,
  `surplus` above 0 only, `reason` when given) and `ConversionUndone` (`invoice` — the number, or the
  reference when Nosa no longer holds it — and `reason`) —
  `audit-logging/.../finance/conversion-audit-lines.ts`.
- **Records in use**: still no `DependentsProbe` and no System Admin exception.
- **Tests**: `invoice-conversion.http.spec.ts`;
  `test/integration/finance-invoice-conversion.int-spec.ts`.

## Invoices without a pro-forma (area 3b)

- **`InvoiceAgreement`** (`domain/invoice-agreement.aggregate.ts`), keyed by the sales data's reference,
  created by the first terms and never deleted: the `InvoiceTerms` in force (or none), its obligations
  and its history, whose length is the version. Terms must add up exactly to the invoice's unlinked
  part and are firm obligations at once; a save again or a removal takes every active one out
  (`terms-changed`), never while one is settled (409 `obligation-settled`). `resolve` and
  `termAmountsAgainst` (`value/term-amounts.ts`) are shared with a pro-forma's terms.
- **Never owed twice** (§5.4), each check read under the invoice's lock: terms are refused while the
  active conversions of the invoice (`InvoiceConversionReader.activeAmountOf`, any pro-forma) and its
  unlinked part exceed its total (`invoice-still-converted`); a conversion while the terms in force,
  those conversions and it do (`invoice-has-own-terms`, `assertConvertible`). An undo of a conversion
  only frees room, so it takes no invoice lock.
- **The invoice's lock**, `finance:invoice:<reference>`: a terms save, a removal, a conversion and every
  payment of the invoice take it. `exclusively()` (`customer-lock.ts`) sorts all of a write's keys,
  customers' and invoices' together. Undoing or returning a settlement does not take it: that only
  frees an obligation.
- **`ObligationSource`** (`value/account-amounts.ts`), `{ document: 'proforma' | 'invoice', reference }`,
  names whose obligation a settlement is, everywhere in area 4. An invoice is payable while Nosa holds
  it, wholly linked since or not. A row's refusals differ by document (`sales-invoice-not-found`,
  `invoice-settled-from-another-account`, `obligation-not-found` with the invoice's sentence).
- **A customer known only by an invoice with terms** has an account. Its name comes from receipts, then
  pro-formas, then those invoices, so `account-write.ts` reads the invoices last, once. One
  only an unlinked invoice without terms names is found by `unlinkedInvoiceOf` in a write, read only in
  place of a 404, and by the statement's own read on the page (area 8); the accounts list does not show it.
- **Flags** (`value/invoice-flags.ts`), computed when read; `openProformas` (§5.5) names approved
  pro-formas only, never a closed one, and warns, never refuses.
- **Persistence**: migrations `20261222175506_finance_invoice_agreement` (`invoice_agreement`,
  `invoice_term`, `invoice_obligation`, `invoice_agreement_entry`; the conditional write as area 1's)
  and `20261222203851_finance_invoice_settlements`: `invoice_reference` and `invoice_obligation_id`
  beside the pro-forma's pair on the account's settlements and entries, a hand-added CHECK letting one
  pair at most be set. Rows stored before are untouched.
- **Nosa**: `invoicesByReferences` (any date; a wholly linked invoice with amount 0). **Not yet checked by
  hand on staging**, nor is the start-date condition on the pro-formas that count as linked.
- **Audit**: `SalesInvoice` (System Admin only), subject «فاکتور <number>».
- **Records in use**: no `DependentsProbe` and no System Admin exception; a settled obligation protects
  the terms.
- **Tests**: `invoice.http.spec.ts`; `test/integration/finance-invoice-agreement.int-spec.ts`.

## Receipts, allocation and customer credit (area 4)

Approach A of this design (§6): a second aggregate, one per customer, because a receipt is the customer's, not a pro-forma's.
The shapes, the check order and the Persian details are the plan's pinned contract; beyond it:

- **`CustomerAccount`** (`domain/customer-account.aggregate.ts`), keyed by the customer's detail
  code: opening credit, `version` (its history's length — every write appends one `AccountEntry`
  per row), its settlements (`AccountSettlement`: `allocation` | `credit-move` | `credit-spend`,
  never deleted, only marked undone with who/when/reason/version) and set-asides (`SetAside`,
  brought back the same way). A customer with no record is `opened(code)` by its first write.
  Every getter hands out **frozen views** (`AccountSettlementView`, `SetAsideView`), never the
  entities, so nothing bypasses the root's checks; `concernedBy(kind, id)` names what an undo
  concerns. Nine events extending `CustomerAccountEvent` (`ReceiptAllocated`, `AllocationUndone`,
  `MovedToCredit`, `CreditMoveUndone`, `CreditSpent`, `CreditSpendUndone`, `ReceiptSetAside`,
  `ReceiptBroughtBack`, `OpeningCreditSet`); `CustomerAccountChanged` is the 409 exception, not an
  event. A reason is `ReasonRequired` in the domain, `proforma-move-reason-required` on the wire.
- **Amounts** (§5.2): a receipt's allocated, to credit and unallocated; a firm obligation's
  settled (active allocations + credit spends, **across every account**) and still owed, computed
  once, in `obligationSettled` (`domain/value/account-amounts.ts`), and gathered per pro-forma in
  `SettledObligations`; the credit balance. Flags (`account-flags.ts`) are read-time:
  `unallocated-receipt`, `cheque-mismatch`, `receipt-mismatch`, `customer-mismatch`
  (`customerMismatch`, also on the pro-forma's list and page). A settlement on a pro-forma another
  account has settled is refused (`proforma-settled-from-another-account`), so an obligation is
  never settled from two accounts.
- **The lock** (§5.8): a settling write and a pro-forma write that takes obligations out both take
  a **per-customer transaction-scoped advisory lock** — `UnitOfWork.runExclusively(customerLockKey(code))`,
  `pg_advisory_xact_lock(hashtext('finance:customer:<code>'))`, through
  `application/service/customer-lock.ts` — then read the other side. `exclusively(unitOfWork, keys, work)`
  is the one way to take several: every key of the write in one call, `customerLockKeys(codes)` and,
  for a write settling an invoice's obligation, its `invoiceLockKey(reference)` (area 3b), sorted together. Under Read Committed, one of two racing writes always sees the
  other's commit. **Nosa is read before the lock** (`account-write.ts`): inside it only the
  database reads and checks run, and a concern that moved meanwhile is refused as
  `CustomerAccountChanged`. `SettledObligations.readUnderLock` makes an unlocked read visible: the
  aggregates refuse to decide on one (a 500, a bug).
- **What changes in areas 1–3** (§5.7): an obligation with an active settlement never goes out.
  Step back, a terms save while approved and a conversion undo take the customer lock
  (`ProformaWriteLock`) and are refused with 409 `obligation-settled`, whose extension `obligations`
  names their titles; a void frees the payments first (area 7b). A
  delivery re-dating stays allowed (only forecasts go, never settled); `redateObligations` refuses a
  firm one. The pro-forma detail's `ObligationView` gains `settled`/`stillOwed` (numbers for firm,
  `null` for forecasts) and `settlements` (`obligationSettlements` in the read model).
- **Persistence**: migration `20261221191402_finance_receipts_credit` — tables `customer_account`
  (detail_code, opening_credit, version), `customer_account_settlement` (FK to
  `proforma_obligation.id`, the undo's five columns set together, unique on detail code and
  position), `customer_account_set_aside` (the bring-back's five columns) and
  `customer_account_entry` (keyed by detail code and position). `PrismaCustomerAccountRepository`
  is area 1's conditional write: insert at version 0, else `updateMany … WHERE version = <loaded>`;
  a miss or a P2002 is `CustomerAccountChanged`; undos and bring-backs update only
  `WHERE undone_at` / `brought_back_at IS NULL`. `PrismaObligationSettlements` (the active
  settlements on given pro-formas) is on `txHost.tx`; `PrismaCustomerAccountReader` (`all()` without
  histories, for the list) and `PrismaProformaObligationReader` on `PrismaService`.
- **Nosa** (`infrastructure/nosa/receipts.sql.ts`, §5.1): three queries per read (the third, area 5's
  moves, only when there is a cheque) — the credit lines of
  the receivables account (`acc_Code = N'1/103/01/01'`, `tr_Cre > 0`, the customer `tr_Det1Key` →
  `_Dets`, voucher `_Arts`, `art_Date >= @start`) and the received cheques (`_CFCDocs`,
  `cfcd_Type = 0`), each only in the voucher where it **enters the hand** (a debit on `1/103/02/02`:
  a cheque sent to the bank or bounced in a voucher was not received there) — grouped in
  `infrastructure/receipt-grouping.ts` per voucher and customer: no cheques, the lines are cash
  receipts; exactly one set of the lines adding up to the cheques (all of them, else any set of at
  most 12 lines), one receipt per cheque in its place and the other lines cash; otherwise every line
  as kind cheque, `cheque-mismatch`. A cheque entering the hand again (area 5) is a receipt in its
  first voucher alone; a later one's lines of it are dropped when they are one set, else read
  without it. Both amounts are read through `inRials`, so totals compare to the Rial. References `ln-<tr key>` / `chq-<cheque key>`, digits checked.
  The bank is always `NULL` (`cfcd_BankName` is empty on every received cheque). **Not yet checked by
  hand on staging**, the by-reference reads' `LIKE` over comma lists in place of `STRING_SPLIT` above
  all.
- **Audit**: `CustomerAccount` (System Admin only, like `Proforma`), the nine actions, subject
  «<name> (<detailCode>)» (`customerAccount`), lines `receipt`, `allocations`, `obligation`,
  `amount`, `openingCredit` (old → new) and `reason` when given —
  `audit-logging/.../finance/customer-account-audit-lines.ts`.
- **Records in use**: no `DependentsProbe` and no System Admin exception; the settlement's FK to
  `proforma_obligation` is a backstop (obligations are never deleted).
- **Tests**: `customer-account.http.spec.ts` (every route, problems, role 403s);
  `receipt-grouping.spec.ts`; `test/integration/finance-receipts-credit.int-spec.ts`.

## Cheques (area 5)

- **A cheque's standing** (`domain/value/cheque-standing.ts`, §5.2): `chequeStanding(moves)` turns its
  moves, by date then entry, into a state and the **bounce in force** — the latest move into the
  bounced account, unless the cheque is `cashed`; a bounced cheque sent out again still counts as
  bounced. Money that leaves the bank again reads as `in-collection` (not in the design's table).
  `Receipt.cheque.standing` carries it; `bounceOf(receipt)` is the one way to ask.
- **Moves from Nosa** (`nosa/cheque-moves.ts`, `RECEIPT_CHEQUE_MOVES_*_SQL`): the account codes become
  places there and nowhere else; an account not listed is left out with a warning. A later record of
  the same customer, number and amount whose first move is into the bounced account is the same cheque
  come back. A received cheque with no move found reads as in hand, with a warning.
- **While a bounce is in force** nothing is allocated or moved to credit from the cheque
  (`cheque-bounced`), and its leftover is not unallocated money — in no total and no flag. What it
  settled stays settled until someone decides, on `CustomerAccount`:
  - `returnChequeToUnpaid` undoes every active allocation and credit move of it in one version, with
    one reason and one event; everything is checked first, the credit moves **summed** against the
    balance, so a refusal changes nothing.
  - `awaitCheque` records a `StoredChequeWait` for **that bounce** (its reference): another bounce asks
    again. Never changed or deleted, kept after a return.
- **Flags** `bounced-cheque` / `bounced-cheque-awaiting`, last in all three lists: one per cheque, and
  only while something is active from it (`bouncedChequeFlag`). A pro-forma's come from its active
  allocations, at any status, never from credit; `ActiveSettlement.awaitedBounces` carries the
  account's waits there, and the pro-forma list reads the allocated receipts once. A cheque now another
  customer's raises `receipt-mismatch` on the account that used it, and no decision is offered there;
  the pro-forma still shows `bounced-cheque`, on purpose: the money is dead, and undoing the single
  allocation (`allocation-undo`) still works.
- **Persistence**: migration `20261222124141_finance_cheques`, one table,
  `customer_account_cheque_wait`. **Audit**: `ChequeReturnedToUnpaid` (lines `receipt`, `allocations`
  and `amount` when there are any, `reason`) and `ChequeAwaitingCollection`.
- **Records in use**: no probe and no System Admin exception.

## Sales plan (area 6)

Nothing is written: no table, event, audit entry or dependency rule. The rules are the design's §4;
beyond it:

- **`salesPlan`** (`domain/value/sales-plan.ts`) is the one place deciding what counts: pure, from
  `PlanProforma`s, `PlanInvoice`s and `PlanReceipt`s to dated `entries` and `decisions`, each amount in one of them at
  most. The order of precedence is the order of the `if`s in `placeReceipt`, `placeProforma` and `placeInvoice`.
  `planAmounts` adds entries up, for a row, the totals and `waiting.unallocated` alike, so a figure
  always equals its records.
- **Titles**: a cheque's is `receiptLabel`; any other receipt's is Nosa's description, `receiptLabel`
  when it has none; an obligation's is «<obligation> · <pro-forma number>», or «قسط 1 · فاکتور 10800» for
  an invoice's own (not `invoiceObligationTitle`, which is the account's form).
- **Invoices with terms of their own** (area 3b) are read by `invoiceTermsFlags`: one with
  `invoice-mismatch` or `customer-mismatch` is one `sales-invoice-mismatch` for all it still owes. One
  Nosa no longer holds has no customer, so a plan narrowed to a customer doesn't list it, as with
  `proforma-missing`. `invoicesWithoutTerms` counts the unlinked invoices with no terms in force.
- **`planPeriods`** (`plan-periods.ts`) splits the range into Jalali months or days. It stops at 120
  months / 366 days while building, so neither a wrong year in Nosa nor an asked range makes a long
  list: a range the data set is cut, an asked one refused. The query DTO takes the years 1900–2999 only.
- **`readSalesStanding`** (`application/queries/sales-standing.ts`, shared with the follow-ups since area 8)
  reads each source once: four sales-data reads in parallel, then finance's
  records, then `invoicesByReferences` once, only when an invoice with terms is not among the unlinked
  ones. It asks the obligations of every status record too, for the pro-formas Nosa dropped
  (`proforma-missing`), and makes a `PlanReceipt` with `receipt: null` for each receipt an account uses
  that is not held as that customer's. The customer filter applies before the range is chosen;
  `customers` is never filtered.
- **`waiting.unallocated`** counts only receipts in the plan, so a line under `cheque-mismatch` is not in
  it, though the customer list's «تخصیص‌نیافته» counts it.
- **`invoicesWithoutProformaSince`** answers each invoice for its lines with no series-20 pro-forma
  (`nosa/unlinked-invoices.sql.ts`). The SQL was run on Nosa on 2026-12-22, the adapter's mapping of it
  **not yet checked by hand on staging**.
- **Tests**: `sales-plan.spec.ts`, `plan-periods.spec.ts`, the handler's, `sales-plan.http.spec.ts`. In an
  HTTP spec the fixed clock must not run ahead of the real date: the token is signed in real time, so
  it reads as expired (401).

## Sales returns (area 7)

- **A return part** (`domain/value/return-part.ts`) is what one return takes from one invoice's lines of one
  pro-forma (or of none): the unit that is shown and decided. It stays the sales data's: only the decision
  is stored, with the part's reference and the amount decided on.
- **`proposeReturn`** (`value/return-split.ts`, §5.3): unpaid obligations first, the latest due giving way
  first, the rest credit. Its rows name every owing obligation, 0 where nothing is taken; the write refuses
  a 0 row. The split's total is not the person's choice (`return-reduction-mismatch`), only its rows.
- **The decision lives in `CustomerAccount`** (`decideReturn`, `undoReturn`): settlements of kinds `return`
  (one per obligation) and `return-credit`, tied by `returnDecisionId`, and one history entry. Both are
  undone only with the decision, never deleted. One decision is in force per part, across accounts (partial
  unique index).
- **Goods back into forecast** are an obligation of the pro-forma with the decision's id and no term
  (`putBackIntoForecast`, `takeBackFromForecast`), so such a decision writes **two aggregates** in one unit
  of work: the account first, then the pro-forma, each with its version (`AccountFollowUp` in
  `account-write.ts`). The room of a pro-forma grows by `returnedTotal`. A conversion may shrink that
  forecast; the decision can't be undone while one has (`returned-forecast-converted`), and undoing the
  conversions gives it back in any order.
- **Locks**: a decision and its undo take the customer's lock and the invoice's. A conversion undo and an
  invoice's terms save and removal read the decisions under the lock and refuse with
  `invoice-return-decided`, right after `obligation-settled` — each only for its own part of the invoice:
  the undo for decisions on that pro-forma, the terms for those behind none (`invoicesDecided`).
- **Reading** is one class, `SalesReturns` (`application/queries/sales-returns.ts`), for the account, the
  pro-forma, the invoice, their lists and the plan. `returnsSince` / `returnsOfCustomer` list the parts,
  `returnsByReferences` finds those a record holds. Nothing owed and credit given is no mismatch;
  `return-mismatch` rises when the invoice owes again, for each of its returns that gave credit. A part of an
  invoice from before the start (or not found) is flagged on the account only. One that moved to another
  customer reads `customer-mismatch` there while the old account's decision stands.
- **The invoice page** also answers for an invoice wholly linked to pro-formas once it has a return: no terms,
  no obligations, `canSaveTerms` false. A decision in force keeps it open after Nosa loses the invoice. The list does not show it.
- **`CustomerAccountReader`** reads on one snapshot (`readOnSnapshot`), as does the repository outside a
  transaction: the aggregate checks its settlements against its decisions when loaded, so reads torn by a
  concurrent decision would be a 500.
- **The sales plan** takes what an undecided or mismatched return holds out of the dated columns:
  one decision per invoice (`undecided-return`, `return-mismatch`), with both references `null`.
- **Persistence**: migration `20261222233615_finance_sales_returns`. **Audit**: `ReturnDecided` (lines
  `salesReturn`, then `obligations`, `credit`, `forecast` when there are any) and `ReturnDecisionUndone`
  (`salesReturn`, `reason`), on `CustomerAccount`.
- **Nosa**: `nosa/sales-returns.sql.ts`. The adapter is **not yet checked by hand on staging**.
- **Records in use**: no probe and no System Admin exception.
- **Tests**: `sales-returns.spec.ts`, `sales-returns.http.spec.ts`;
  `test/integration/finance-sales-returns.int-spec.ts`.

## Changes of agreement (area 7b)

- **An ending** (`value/proforma-ending.ts`) is what a void or a close would do now. `ProformaStatus.endingBy`
  is the one place it is worked out, for the page (`endings`), the candidates and the write. A void frees every
  payment; a close releases the part of the prepayment no converted invoice used, unpaid parts first, and
  frees what was paid of it. The obligation keeps its amount and stays active; `stillOwed` is amount −
  settled − released. A return's reduction is never freed.
- **`ENDING_BLOCKERS`** are in the order checked. `allowedMoves` follows the paid and invoiced state: paid →
  void, close; a converted invoice → close; an unconverted one → step back only.
- **The money moves on the account** (`CustomerAccount.freeProforma`): each payment is undone and given as
  credit, the part an invoice used allocated again, and each release is a settlement of kind `release`.
  `SettledObligations.settledOn` counts releases; `releasedOn` is that part alone.
- **`writeEnding` / `writeReopening`** (`commands/proforma-ending-write.ts`) are the shared writes. Nosa is read
  before the lock; under it the facts are read again, and a receipt not read before, or amounts other than the user
  saw, is `proforma-ending-changed`. The account is saved first, then the old pro-forma, then the new one, in one unit
  of work.
- **A reopen** undoes the releases on **the account that holds them**, locked with the current customer's, since
  Nosa may have changed the code (or lost it) after the close. A release it can't undo throws. Credit given
  stays credit. A replaced pro-forma can't be reopened until its link is removed.
- **A link** (`value/proforma-link.ts`) lives in the **new** pro-forma's record (`holder`), whose version guards
  it; removed, never deleted. One in force per new one, one replacement per old one (partial unique
  indexes; the second is a `ProformaAlreadyReplaced`). A removal reads Nosa only for names, so it works when
  either is gone; the page of a pro-forma Nosa lost stays 404.
- **Terms for an add-on** (`value/terms-proposal.ts`) are offered while it has none: fixed amounts scaled and
  rounded down, the last term taking the rest. No offer when the original's don't fit its own amount now.
- **One snapshot**: the page and the candidates read finance's records, settlements and links in one
  `UnitOfWork.readOnSnapshot`, invoices from Nosa before it and receipts after. An ending reads the record against
  the settlements, so a close or reopen committing between the two would be a 500 (`settlementsToFree` throws).
- **Reads**: the page reads `proformasSince` only when a link or its history names another pro-forma. History's
  `linkedProforma` and the account history's `proforma` carry a `null` number when Nosa lost it.
- **The sales plan** needed no change: what a close released is owed by no one, and freed money is
  `waiting.credit`, its receipt staying where it was.
- **Persistence**: migration `20261223094424_finance_proforma_links`. **Audit**: `ProformaLinked`, `ProformaLinkRemoved` on
  `Proforma`; `ProformaMoneyFreed`, `ReleaseUndone` on `CustomerAccount`.
- **Records in use**: no probe and no System Admin exception.
- **Tests**: `proforma-ending.spec.ts`, `customer-account.endings.spec.ts`, `proforma-status.endings.spec.ts`,
  `proforma-status.links.spec.ts`, the handlers', `agreement-changes.http.spec.ts`;
  `test/integration/finance-agreement-changes.int-spec.ts`.

## Follow-ups, statement and cheque list (area 8)

Read-only: no table, event, audit entry or dependency rule. The rules are the design's §5; beyond it:

- **`followUps`** (`domain/value/follow-ups.ts`) calls `salesPlan` and takes its decisions as they are, so the
  two pages can't disagree, then adds what the plan doesn't need. It drops the plan's return decisions for
  `standing.returns`: there a return counts by its own amount, once, even on a paid invoice.
- **`salesPlan().settledIssues`** holds the issues that owe nothing (a mismatch, incomplete terms, a missing
  pro-forma with active obligations). An issue is there or in `decisions`, never both. The plan's own page
  ignores them.
- **A new flag that needs a person needs a follow-up kind too**: `FOLLOW_UP_KINDS`, whose order is the page's.
- **A decided return the sales data moved to another customer** is one `return-mismatch`, on the account that
  decided it; undoing it there makes it the new customer's `undecided-return`.
- **The statement** (`value/customer-statement.ts`, rows in `queries/account-statement.ts`) is part of the
  account page: every active obligation, firm and forecast. `counted: false` marks one this account paid that is
  another customer's now, or whose document is gone; no total holds it. `obligations` stays firm only, for
  settling.
- **`invoicesWithoutProformaOf`** reads one customer's unlinked invoices, on every account page. Its SQL shares
  a CTE with `invoicesWithoutProformaSince`, whose customer joins moved into it. **Not yet checked by hand on
  staging**, nor are the two older queries since that move.
- **`ListChequesHandler`** reads the receipts and the accounts, nothing else. `mismatchedLines` counts every
  line unlike its voucher's cheques, except set-aside ones. A line used beyond its amount now is among them,
  though the follow-ups show it as `receipt-mismatch`.

## The toggle and the settings

`AppModule` reads `FeatureFlags.fromEnvironment(process.env)` (framework) at load time — from
`process.env` itself, which Compose fills from the stack's `env_file`. `ConfigModule` loading
`.env` comes too late for it, so a bare `npm run start` without the variables exported leaves
finance **off**.
`FINANCE_ENABLED` is `true`/`false`/unset (off); anything else stops the boot. Off, `FinanceModule`
is **not imported**: every `/api/finance/*` route is a 404 for everyone and nothing here is
constructed, Nosa least of all. `GET /api/features` (framework's `FeaturesModule`, any signed-in
user) answers `{ finance }` so the client hides the section.

On, `FinanceSettings.fromEnvironment(process.env)` reads the rest, each failure a boot-stopping
`Error` naming the setting:

| Setting | Rule |
|---|---|
| `FINANCE_START_DATE` | required; an existing ISO date. Nothing in the sales data dated before it exists for finance |
| `SALES_DATA_SOURCE` | `in-memory` or `nosa`; **forced `in-memory` at `NODE_ENV=test`** (Nosa is never reached from a test) |
| `NOSA_HOST`, `NOSA_PORT`, `NOSA_USER`, `NOSA_PASSWORD`, `NOSA_DATABASE` | required when the source is `nosa`; the port 1–65535 |
| `NOSA_TLS_CA` | required when the source is `nosa`, unless `NOSA_TLS_INSECURE=true`; Nosa's self-signed server certificate, PEM (line breaks may be written `\n`, since an env file is one line per setting). The server is verified against exactly it |
| `NOSA_TLS_INSECURE` | `true` to accept Nosa's certificate unverified instead — a deliberate opt-in, warned at startup; `false`/unset otherwise. Refused together with `NOSA_TLS_CA` |
| `NOSA_TLS_SERVER_NAME` | optional; the name that certificate carries, when it is not `NOSA_HOST`. Refused without `NOSA_TLS_CA` |

`FinanceModule.register(settings)` binds the two ports:

- `SALES_DOCUMENTS` → `NosaSalesDocuments` or `InMemorySalesDocuments`.
- `FINANCE_START_DATES` → `ConfiguredFinanceStartDates` (the setting, fixed) or, on the test
  stack, `SettableFinanceStartDates`.

`generate-swagger.ts` first imports `src/every-feature-on.ts`, which turns finance on (in memory)
before `AppModule` loads, so the committed
spec documents finance's routes whatever a machine's `.env` says.

## The domain and application

- `SalesDocuments` (`domain/service/sales-documents.port.ts`, token `SALES_DOCUMENTS`):
  `proformasSince(start)` — the series-20 pro-formas on or after the start; and
  `proformaByReference(reference, start)` — the one such pro-forma, or `null` (area 1);
  `invoicesLinkedSince(start)` and `invoicesOfProforma(reference, start)` — the sales invoices
  dated on or after the start linked to series-20 pro-formas, one `LinkedInvoice` per invoice and
  pro-forma (area 3); `invoicesWithoutProformaSince(start)` — what no such pro-forma stands behind
  (area 6), and `invoicesByReferences(references, start)` — these invoices, any date or link (area
  3b). The series never leaves the adapter. (Area 4) `receiptsSince(start)`,
  `receiptsOfCustomer(detailCode, start)` and `receiptsByReferences(references)` — the receipts
  grouped as §5.1 says, the last any date (it finds the receipts a record holds). May throw `SalesDataUnavailable` (`domain/exceptions/`).
- `FinanceStartDates` (`domain/service/finance-start-dates.port.ts`, token `FINANCE_START_DATES`):
  `current()`, asked on **every** read — the test stack moves it between scenarios.
- `ProformaSummary` (`domain/value/`): `customer` is `{ detailCode, name } | null`; `finalAmount`
  a `bigint` in whole Rials, not Nosa's stored unit (area 1 settles Rial against Toman for display).
- `CalendarDate` / `FinanceStartDate` (`domain/value/`): finance's own copy of the ISO-date
  convention `maintenance` uses (no module imports another), with `inTehranOf(instant)` and
  `plusDays(n)`; `FinanceStartDate.includes(date)` is `date >= start`.
- `ListProformasHandler` applies `includes` itself, whatever the port answered (an adapter bounds
  its read by the start too, for efficiency), then sorts. Unit specs use `application/support/`'s
  `StubSalesDocuments` (answers what it is given, unfiltered, or fails) and
  `FixedFinanceStartDates`.

## Nosa (`infrastructure/nosa/`)

SQL Server 2017, database `_AccXP_14055`, a read-only login, reached **across the public internet**
(a router port-forward) with the SQL password. `NosaSalesDocuments` connects **lazily** on the
first read (never at boot — the HTTP spec checks no connection opens at startup or with finance
off), encrypted, `readOnlyIntent`, TLS 1.2 at most, and:

- **The certificate.** With `NOSA_TLS_CA`, `trustServerCertificate: false` and the PEM as
  `cryptoCredentialsDetails.ca` (plus `serverName` from `NOSA_TLS_SERVER_NAME`): the server is
  verified against that pinned certificate. An unverified certificate is **opt-in only**: without
  `NOSA_TLS_CA` the boot is refused unless `NOSA_TLS_INSECURE=true`, and then the certificate is
  accepted unverified and the adapter logs one warning at startup.
- **`ciphers: 'DEFAULT:@SECLEVEL=0'` must stay.** Nosa signs the TLS handshake with SHA-1 only,
  which OpenSSL rejects at security level 1 and above, so the handshake fails outright (verified
  with the read-only explorer). Pinning the certificate does not change that. Any failure becomes `SalesDataUnavailable`, logged by kind:
«Connecting to Nosa or querying it failed» (the link, the login, the SQL) apart from «Nosa answered
a pro-forma finance cannot read» (a row the mapping cannot read, naming its reference — the
mapping needs a look). A failed connection is retried on the next read. The pool closes on module destroy.

One parameterised query per read, `PROFORMAS_SINCE_SQL` and (area 1) `PROFORMA_BY_REFERENCE_SQL`
(`proformas-since.sql.ts`), both the shared `PROFORMA_ROWS` select plus a `WHERE`, readable as plain
SQL so they can be run by hand. The one-pro-forma read adds
`CONVERT(varchar(40), p.pr_Key) = @reference` to the series and start bounds — the key compared as
text. A reference that is not 1–40 digits is answered `null` without a query: SQL Server ignores
trailing spaces in that comparison (`'123 '` would find 123) and the parameter would truncate a
longer one, so either would alias another pro-forma's key. The shared select: `dbo._Proformas` (`pr_Key`, `pr_Num`, `pr_Date`, `pr_ValidityDate`,
`pr_Series = @series`, `pr_Date >= @start`), the customer by `LEFT JOIN dbo._InvCenters` on
`ic_Key = pr_CustKey`, then `LEFT JOIN dbo._Dets` on `det_Key = ic_DetKey` (`det_Code`, `det_Name`;
a centre with no detail account → customer `null`) — never `_Dets` on `pr_CustKey` directly: that is
a centre's key, and the two tables' integer keys overlap, so it silently names an unrelated customer
(the bug fixed 2026-12-22) — and the final amount
`SUM(prtr_Price − prtr_DirectDiscount + prtr_DirectTax + prtr_DirectFare)` over
`dbo._ProformaTranses` by `prtr_ProformaKey`, each term `ISNULL`ed to 0, read in
Rials through `inRials` (below) as text into a `bigint`. Dates come back as `CONVERT(char(10), …, 23)`.

**Nosa stores money in hundreds of Rials**, its own screens showing it × 100, so every amount the
adapter reads goes through `inRials()` (`rial-amount.sql.ts`, the one place the scale is written) and
the rest of finance only ever sees Rials. The scale is the same for pro-forma lines (`prtr_*`), invoice
lines (`str_*`), the ledger (`tr_Cre`/`tr_Deb`) and cheques (`cfcd_Amount`); quantities and
percentages have none. It multiplies **before** the cast to a whole number, since stored amounts
carry up to two decimals (cheque `26990822.5800`) that are real Rials, and on a `decimal`, since
`money` × 100 stays `money` and can overflow. Established 2026-12-22 from the data and the screen
(pro-forma 1405090801: stored `165920000.0000`, shown 16,592,000,000; ledger lines stating quantity ×
rate), not from a setting: where Nosa's client applies it was not found. A new amount column needs
the same.

(Area 3) `INVOICES_LINKED_SINCE_SQL` and `INVOICES_OF_PROFORMA_SQL` (`linked-invoices.sql.ts`) run
design §2's query — invoice line `_SalesTranses.str_InvTransKey` → `_InvTranses` →
`_InvPreTranses.iptr_ProformaTransKey` → `_ProformaTranses` → `_Proformas` (series 20), header
`_SalesArts` (`sart_DocKind = 0`, number `sart_Series`), date `_Arts.art_Date >= @start` —
grouped per invoice and pro-forma, the linked lines' amount plus the invoice's total over every
line (a correlated sum on `str_ArtKey`), the same price − discount + tax + fare as the pro-forma's
final amount. The one-pro-forma read adds the key-as-text comparison and the digit check. **Not yet
checked by hand on staging.**

**No automated test touches this adapter, not even against a container** (ADR 0012). It is
verified by hand on staging (area 0's plan Task 6; area 1's Task 7 for `proformaByReference`,
**not yet checked**): the list against the query run by hand, and two final
amounts against Nosa's printed pro-forma (addition/deduction lines, `prtr_TransKind <> 0`, are
that check's open question).

**A dev stack may read the real Nosa** (`.env`, `NODE_ENV=development`, `SALES_DATA_SOURCE=nosa`),
but only from a machine whose IP the office router whitelists (the team server's is).
`.env.example` stays `in-memory`, so a fresh setup never reaches Nosa; the test stack is forced
in-memory whatever its env says. Such a stack sets `NOSA_HOST=95.38.53.86`, `NOSA_PORT=1433`,
`NOSA_DATABASE=_AccXP_14055`, the read-only login in `NOSA_USER`/`NOSA_PASSWORD` (never
committed), `NOSA_TLS_CA` = Nosa's self-signed certificate `CN=WMSvc-SERVER` (valid to 2029-03-03;
a SQL Server restart does not regenerate it) and `NOSA_TLS_SERVER_NAME=WMSvc-SERVER`, since the
certificate names that while `NOSA_HOST` is an IP. Verified on the dev stack 2026-12-09: pinning
that SHA-1, extension-less self-signed certificate is accepted. There, a 503
`sales-data-unavailable` means Nosa is unreachable (its server or the line is down), not a bug; and
it is the live accounting database on a read-only login, so keep exploratory calls light.
`openssl s_client` cannot fetch the certificate, because SQL Server wraps TLS inside TDS PRELOGIN:
it takes a small client that sends PRELOGIN with `ENCRYPTION=ON` and runs the TLS handshake inside
TDS packets — no login needed.

## Testing support (`infrastructure/testing/`)

`InMemorySalesDocuments` holds pro-formas as Nosa would (series included) and answers as the port
promises: series 20 only, from the start on, an unknown customer kept as `null`; references are
`in-memory-<n>`, `n` the place in the last seeding (so a reseed renumbers them, and a status record
of an earlier seeding may then match another pro-forma — truncate between scenarios). It is the source on the test stack and on a dev stack choosing `in-memory`
(where it stays empty).

`FinanceTestingModule.register(financeModule)` — mounted by `AppModule` only at `NODE_ENV=test`
with finance on, handed the same `FinanceModule` it imports so both share one instance:

- `POST /testing/finance/proformas` — `{ proformas: [{ series, number, date, validUntil,
  customer: { detailCode, name } | null, finalAmount }] }` replaces the held set (204).
  `customer: null` (a customer matching no detail account) is accepted beyond the pinned contract.
- `PUT /testing/finance/start-date` — `{ date }` replaces the start date (204); a date that does
  not exist is a 400.
- `POST /testing/finance/invoices` — `{ invoices: [{ number, date, totalAmount, customer?, lines:
  [{ proformaNumber, amount }] }] }` replaces every held invoice (204), area 3. `lines` may be `[]`
  (an invoice linked to no pro-forma), `customer` (`{ detailCode, name }`, area 6) may be absent or
  `null`, and `totalAmount` is never checked against the lines. A line
  names a held series-20 pro-forma by number; its lines are summed per pro-forma, and the invoice's
  reference is `inv-<number>`, so a reseed keeps references.
- `POST /testing/finance/receipts` — `{ receipts: [{ voucherNumber, date, customer, description,
  amount }], cheques: [{ voucherNumber, number, bank, dueDate, detailCode, amount }] }` replaces every
  held receipt line and cheque (204), area 4, grouped as Nosa's are; references `rcp-<voucher>-<k>`
  (the customer's k-th line in the voucher) and `chq-<voucher>-<number>`. A cheque may carry `moves:
  [{ to: collection | bank | bounced | passed-on | handed-back, date }]` (area 5), in order; none is
  in hand. Its nth bounce is `<cheque reference>-b<n>`.
- `POST /testing/finance/returns` — `{ returns: [{ number, date, customer, lines: [{ invoiceNumber,
  proformaNumber, amount }] }] }` replaces every held return (204), area 7. `customer`, `invoiceNumber` and
  `proformaNumber` may be `null`; a part's reference is `ret-<number>-<invoice>-<pro-forma>`.
- `FinanceTestDataReset` is a `PostTruncateHook`: `POST /testing/truncate` empties the set (the
  invoices and receipts too) and
  puts the start date back to `FINANCE_START_DATE`. The status records are ordinary tables, so
  the truncate itself wipes them.
- "Today" for the flags and the approval-date bounds is the framework clock (`POST /testing/clock`).
