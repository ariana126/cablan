# Finance (`src/modules/finance/`)

The sales side of management's cash plan (BRD «مدیریت تعهدات و دریافتی‌های فروش»): ADR 0012,
design `docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md`. Area 0
(plan `docs/superpowers/plans/2026-12-08-finance-shell.md`) is the shell: two sales roles, a startup
toggle, and a read-only list of series-20 pro-formas read **live** from Nosa. Follows the
vertical-slice layout in `backend/CLAUDE.md`'s "Architecture" section.

## Where it stands among the modules

- **Isolated.** It imports no production or maintenance module and none imports it
  (`finance-apart-from-production-and-maintenance` and its reverse in `.dependency-cruiser.cjs`,
  on top of `modules-isolated`). It reaches identity and audit only through framework ports.
- **Nothing from Nosa is stored.** Every sales document is read when asked for; finance's own
  records (from area 1 on) hold references to Nosa documents, never copies of their amounts.
- **Only `infrastructure/nosa/` knows Nosa** — its tables, the SQL Server driver (`mssql`), its
  TLS quirks. `sql-server-driver-only-in-nosa` and `nosa-only-from-finance-infrastructure` enforce
  it. The domain and application see the sales data only through ports.

## Endpoints

| Route | Roles | Does |
|---|---|---|
| `GET /finance/proformas` | `FINANCE_ROLES` | `{ items: ProformaView[] }` — series 20, `date >= start`, date desc then number desc (numeric) |

`ProformaView` is `{ reference, number, date, validUntil, customer: { detailCode, name }, finalAmount }`
(the contract pinned in the plan): dates ISO `YYYY-MM-DD`, `validUntil` `null` when the pro-forma
has none, a customer matching no detail account as `{ detailCode: null, name: null }` (the domain
holds `customer: null`; `ProformaView.of` spreads it), `finalAmount` a JSON number in Rial — exactly, or a 500: an amount beyond
`Number.MAX_SAFE_INTEGER` is never rounded; `ProformaView.of` throws and the controller logs it
(the exception filter logs nothing for an unmapped error).
`reference` is opaque: the client never parses it. The sales data unreadable is **503
`sales-data-unavailable`** (`FinanceExceptionMapper`, registered in `exception.filter.ts`), detail
«اطلاعات نوسا در دسترس نیست»; the cause is logged, never sent.

`FINANCE_ROLES` (`@framework/domain`) is the system admin and the two sales roles,
`sales_accountant` («حسابدار فروش») and `sales_manager` («مدیر فروش»), who reach nothing outside
finance — `src/route-roles.spec.ts` pins both directions. `role` is a plain string column, so the
two roles needed no migration.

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
  `proformasSince(start)` — the series-20 pro-formas on or after the start; the series never
  leaves the adapter. May throw `SalesDataUnavailable` (`domain/exceptions/`).
- `FinanceStartDates` (`domain/service/finance-start-dates.port.ts`, token `FINANCE_START_DATES`):
  `current()`, asked on **every** read — the test stack moves it between scenarios.
- `ProformaSummary` (`domain/value/`): `customer` is `{ detailCode, name } | null`; `finalAmount`
  a `bigint` in Rial as Nosa stores it (area 1 settles Rial against Toman for display).
- `CalendarDate` / `FinanceStartDate` (`domain/value/`): finance's own copy of the ISO-date
  convention `maintenance` uses (no module imports another); `FinanceStartDate.includes(date)` is
  `date >= start`.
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

One parameterised query per read, `PROFORMAS_SINCE_SQL` (`proformas-since.sql.ts`), kept whole so
it can be run by hand: `dbo._Proformas` (`pr_Key`, `pr_Num`, `pr_Date`, `pr_ValidityDate`,
`pr_Series = @series`, `pr_Date >= @start`), `LEFT JOIN dbo._Dets` on `det_Key = pr_CustKey`
(`det_Code`, `det_Name`; no match → customer `null`), and the final amount
`SUM(prtr_Price − prtr_DirectDiscount + prtr_DirectTax + prtr_DirectFare)` over
`dbo._ProformaTranses` by `prtr_ProformaKey`, each term `ISNULL`ed to 0, cast to a whole
`decimal(38, 0)` and read as text into a `bigint`. Dates come back as `CONVERT(char(10), …, 23)`.

**No automated test touches this adapter, not even against a container** (ADR 0012). It is
verified by hand on staging (plan Task 6): the list against the query run by hand, and two final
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
`in-memory-<n>`. It is the source on the test stack and on a dev stack choosing `in-memory`
(where it stays empty).

`FinanceTestingModule.register(financeModule)` — mounted by `AppModule` only at `NODE_ENV=test`
with finance on, handed the same `FinanceModule` it imports so both share one instance:

- `POST /testing/finance/proformas` — `{ proformas: [{ series, number, date, validUntil,
  customer: { detailCode, name } | null, finalAmount }] }` replaces the held set (204).
  `customer: null` (a customer matching no detail account) is accepted beyond the pinned contract.
- `PUT /testing/finance/start-date` — `{ date }` replaces the start date (204); a date that does
  not exist is a 400.
- `FinanceTestDataReset` is a `PostTruncateHook`: `POST /testing/truncate` empties the set and
  puts the start date back to `FINANCE_START_DATE`.
