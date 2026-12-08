# 0012. Finance is one isolated module that reads Nosa live through ports, behind a startup toggle

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

Phase 1 of finance (BRD «مدیریت تعهدات و دریافتی‌های فروش», design
`docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md`) adds the
sales side of management's cash plan: pro-forma status, settlement terms, forecast and firm
obligations, receipt allocation, customer credit and a report. It shares nothing with the QC and
maintenance side except identity and the audit trail.

Every sales document — pro-formas, invoices, receipts, cheques, corrections — lives in Nosa, the
office's accounting application (SQL Server 2017, database `_AccXP_14055`, read-only login, TLS 1.2
with SHA-1 signatures only). The ERP never writes to it. CI cannot reach it, and must not.

Finance is built over months while staging and production run the same images
([0010](0010-promote-through-environment-branches.md)), so it must stay invisible in production
until the business publishes it.

Alternatives considered:

| Option | Against |
|---|---|
| Several finance modules (`sales-agreements`, `receivables`, `collections`, `sales-reports`) | The rule "each receipt is counted once" spans allocations, credit, returns and conversions; splitting puts query carve-outs on nearly every write — the coupling [0009](0009-module-structure.md) removed from `products` |
| A generic ledger (accounts and postings) | Speculative and heavy for phase 1; the business said not to design for suppliers yet |
| Copying Nosa's documents into Postgres on a schedule | The business wants Nosa read live and no longer needs to detect changes made in it; a sync would need the scheduler [0005](0005-synchronous-in-process-communication.md) rules out |
| A build-time or frontend-only toggle | Images are environment-agnostic; a frontend-only flag leaves the API live in production |
| An in-app switch | A screen, a stored setting and audit entries for a one-time developer decision |

## Decision

We will build finance as **one flat module, `finance`**, with a component directory per area
(pro-formas, obligations, receipts, report, …). It depends on no QC or maintenance module, and none
depends on it. It reaches identity and audit only through the framework's ports, like every module.

We will read sales documents **live, through ports**. The domain and application layers declare
what finance needs to know (`SalesDocuments` and its successors) in finance's own language; only
`finance/infrastructure/nosa/` knows Nosa's tables, driver and TLS quirks. Finance's own records
hold references to Nosa documents, never copies of their amounts. A different source later means a
new adapter, nothing else.

We will bind an **in-memory implementation under `NODE_ENV=test`**, seeded through a test-only
endpoint. **No test connects to Nosa, and the Nosa adapter has no automated test**; its connection
and mapping are verified by hand on staging, which reaches the real server.

We will bound every read by a **start date**, `FINANCE_START_DATE`: nothing in Nosa dated before it
exists for finance. Obligations from before it are entered by hand at go-live.

We will gate the whole module with a **startup setting**, `FINANCE_ENABLED` (default off). Off means
the «مالی» menu and routes are hidden, every `/api/finance/*` route answers 404, and no connection
to Nosa is opened. `GET /api/features` tells the frontend. Publishing is flipping the setting on the
production backend and restarting.

## Consequences

- Finance can grow on staging against real Nosa data while production is untouched.
- When Nosa is down, finance pages fail with `sales-data-unavailable` (503); nothing else does.
- Every finance page costs a query against Nosa's production database. Adapters must query per
  period or for all customers at once, never per row; a cache may be added if staging shows the
  need.
- The Nosa mapping is only as good as the last hand check. A Nosa upgrade that renames a column
  breaks staging, not CI.
- Reviewing a past cash plan as it then looked is impossible: Nosa is always read as it is today.

## Compliance

- dependency-cruiser: `finance` ↔ QC/maintenance modules forbidden both ways; nothing outside
  `finance/infrastructure/nosa/` imports from it or the SQL Server driver.
- Backend tests: every finance route 404s with the setting off; startup fails when the setting is
  on and the start date or Nosa settings are missing.

## Notes

Decided with the user on 2026-12-08 during the finance big-picture brainstorm.
