# Nosa (`src/modules/finance/infrastructure/nosa/`)

Nosa is the office's accounting app: SQL Server 2017, database `_AccXP_14055`, a read-only login. Finance reads it
**live, across the public internet**. Only this folder knows its tables, its driver (`mssql`) and its TLS quirks;
the rest of finance sees the `SalesDocuments` port. Each `*.sql.ts` says which tables it reads and why.

- **No test connects to Nosa, of any kind**, not even a container shaped like it (ADR 0012). The adapter is
  checked **by hand on staging after every change to it**, so keep each query plain SQL that can be run by hand.
- **Every query hits the live accounting database.** One query per read, never one per row or per customer, and no
  column the caller doesn't show: the list leaves the payment method and description out.
- Any failure is `SalesDataUnavailable`, a 503 whose cause is only in the log. The log tells «Connecting to Nosa
  or querying it failed» (the link, the login, the SQL) from a row the mapping can't read, which it names.
- It connects on the first read, never at boot, and retries a failed connection on the next read.

## Not yet checked by hand on staging

Remove a line once it is checked.

- `proformaByReference`, with the payment method and description it adds.
- `proformaLines`: run on a dev stack only, on 2026-12-27, and never compared with Nosa's screen or printed
  pro-forma.
- The linked invoices of a pro-forma: run on the dev stack only, and before the invoice's total was added to the
  query, so the total is unchecked anywhere. Also `invoicesByReferences`.
- Receipts and cheques, above all the `LIKE` over comma-joined keys of the by-reference reads, which stands in for
  `STRING_SPLIT`.
- The mapping of unlinked invoices. Their SQL was run on Nosa on 2026-12-22, but without the condition that a
  linked pro-forma is dated from the start date on, and before the customer joins moved into the shared CTE. The
  query for one customer (`@detailCode`) has never been run there.
- The mapping of sales returns, and two of their three queries. Only the one over all returns (`RETURNS_SINCE_SQL`)
  was run, on 2026-12-22. No run is recorded of `RETURNS_OF_CUSTOMER_SQL`, nor of `RETURNS_BY_REFERENCES_SQL` (a
  `LIKE` over joined keys), which deciding and undoing a return read before they change a customer's credit.
- **Open question:** whether a pro-forma's final amount is right when it has addition or deduction lines
  (`prtr_TransKind` 2), above all whether a deduction's price is stored as a negative. No pro-forma had one on
  2026-12-27; compare the first two with Nosa's printed pro-forma.

## Traps in the data

- **Nosa stores money in hundreds of Rials**; its own screens show it × 100. Every amount column goes through
  `inRials()` (`rial-amount.sql.ts`, which says how this was established). **A new amount column needs it too.** It
  scales before casting to a whole number, since the stored decimals are real Rials, and widens to `decimal` first,
  since `money` × 100 can overflow. Quantities and percentages have no scale.
- **A document's customer key is a centre's key** (`_InvCenters`), and the centre names the detail account
  (`_Dets`). Never join `_Dets` on it directly: the two tables' keys overlap, so it silently names an unrelated
  customer.
- **SQL Server ignores trailing spaces in `=`**, and a parameter cuts a longer value. So a reference that isn't
  1–40 digits is answered without a query, and a customer's rows are filtered again for the exact code. Otherwise
  either would be an alias of another key.
- **A cheque sent to the bank, or bounced, in a voucher was not received there.** Only the voucher where it enters
  the hand counts.
- **A bounced cheque that was passed on comes back as a new record** of the same customer, number and amount, which
  is the same cheque (`cheque-moves.ts`). A move on an account not listed there is left out, with a warning.
- **A sales return credits the customer on the receivables account**, so its lines are left out of the receipts: no
  money came in.
- `cfcd_BankName` is empty on every received cheque, so a cheque's bank is always `null`.
- **Nosa's own link between pro-formas is always empty.** Links are Cablan's.

## The connection

- **`ciphers: 'DEFAULT:@SECLEVEL=0'` must stay.** Nosa signs the TLS handshake with SHA-1 only, which OpenSSL
  refuses at level 1 and above. Pinning the certificate doesn't change that.
- **The certificate is pinned** (`NOSA_TLS_CA`), because the SQL password crosses the internet. An unverified one is
  accepted only with `NOSA_TLS_INSECURE=true`, and warned about at startup. Setting both stops the boot.
- It is self-signed, `CN=WMSvc-SERVER`, valid to 2029-03-03; restarting SQL Server doesn't make a new one. Since
  `NOSA_HOST` is an IP, `NOSA_TLS_SERVER_NAME=WMSvc-SERVER` is needed too.
- **`openssl s_client` can't fetch it**, because SQL Server wraps TLS inside TDS PRELOGIN. It takes a small client
  that sends PRELOGIN with `ENCRYPTION=ON` and runs the handshake inside TDS packets; no login is needed.

## Reading the real Nosa from a dev stack

- **Only from a machine whose IP the office router whitelists**: the team server's and production's are, GitHub's
  runners are not, so nothing in CI can reach it.
- In `backend/.env`: `SALES_DATA_SOURCE=nosa`, `NOSA_HOST=95.38.53.86`, `NOSA_PORT=1433`,
  `NOSA_DATABASE=_AccXP_14055`, the read-only login (never committed or printed), and the two certificate settings.
  `.env.example` stays `in-memory`, so a fresh setup never reaches Nosa.
- A 503 `sales-data-unavailable` there means Nosa is unreachable, not a bug. Keep exploratory calls light.
