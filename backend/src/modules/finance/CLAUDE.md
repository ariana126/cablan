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
record too. Follows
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

Every route is `FINANCE_ROLES`; every other role gets 403.

| Route | Does |
|---|---|
| `GET /finance/proformas` | `{ items: ProformaView[] }` — series 20, `date >= start`, date desc then number desc (numeric), **every status** (filtering by status is the client's) |
| `GET /finance/proformas/:reference` | `ProformaDetailView`, or 404 `proforma-not-found` when the reference is not in the sales data now |
| `POST /finance/proformas/:reference/approval` | `{ expectedStatus, approvalDate? }` (absent = today in Tehran) → 204 |
| `POST /finance/proformas/:reference/step-back` | `{ expectedStatus, reason }` → 204 |
| `POST /finance/proformas/:reference/voiding` | the same → 204 |
| `POST /finance/proformas/:reference/closure` | the same → 204 |
| `POST /finance/proformas/:reference/reopening` | the same → 204 |
| `PUT /finance/proformas/:reference/settlement-terms` | `{ expectedVersion, reason?, terms: [...] }` → 204 (area 2) |
| `PUT /finance/proformas/:reference/deliveries` | `{ expectedVersion, reason?, deliveries: [...] }` → 204 (area 2) |
| `GET /finance/proformas/:reference/invoices/:invoiceReference/conversion-proposal` | the proposal (area 3), with the record's `version` |
| `POST /finance/proformas/:reference/invoices/:invoiceReference/conversion` | `{ expectedVersion, expectedInvoiceAmount, reason?, firm: [...], shrinks: [...] }` → 204 (area 3) |
| `POST /finance/proformas/:reference/invoices/:invoiceReference/conversion-undo` | `{ expectedVersion, reason? }` → 204 (area 3) |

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
  (`proforma-has-converted-invoices`, after `proforma-move-not-allowed`) and left out of
  `allowedMoves`; a terms save is refused (`settlement-terms-locked-by-conversion`, after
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
  pro-forma (area 3). The series never leaves the adapter. May throw `SalesDataUnavailable` (`domain/exceptions/`).
- `FinanceStartDates` (`domain/service/finance-start-dates.port.ts`, token `FINANCE_START_DATES`):
  `current()`, asked on **every** read — the test stack moves it between scenarios.
- `ProformaSummary` (`domain/value/`): `customer` is `{ detailCode, name } | null`; `finalAmount`
  a `bigint` in Rial as Nosa stores it (area 1 settles Rial against Toman for display).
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
`pr_Series = @series`, `pr_Date >= @start`), `LEFT JOIN dbo._Dets` on `det_Key = pr_CustKey`
(`det_Code`, `det_Name`; no match → customer `null`), and the final amount
`SUM(prtr_Price − prtr_DirectDiscount + prtr_DirectTax + prtr_DirectFare)` over
`dbo._ProformaTranses` by `prtr_ProformaKey`, each term `ISNULL`ed to 0, cast to a whole
`decimal(38, 0)` and read as text into a `bigint`. Dates come back as `CONVERT(char(10), …, 23)`.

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
- `POST /testing/finance/invoices` — `{ invoices: [{ number, date, totalAmount, lines:
  [{ proformaNumber, amount }] }] }` replaces every held invoice (204), area 3. `lines` may be `[]`
  (an invoice linked to no pro-forma) and `totalAmount` is never checked against the lines. A line
  names a held series-20 pro-forma by number; its lines are summed per pro-forma, and the invoice's
  reference is `inv-<number>`, so a reseed keeps references.
- `FinanceTestDataReset` is a `PostTruncateHook`: `POST /testing/truncate` empties the set (the
  invoices too) and
  puts the start date back to `FINANCE_START_DATE`. The status records are ordinary tables, so
  the truncate itself wipes them.
- "Today" for the flags and the approval-date bounds is the framework clock (`POST /testing/clock`).
