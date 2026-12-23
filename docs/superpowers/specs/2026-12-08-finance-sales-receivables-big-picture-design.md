# Finance: sales commitments and receipts — big picture and breakdown

- **Date:** 2026-12-08
- **Status:** Approved 2026-12-08
- **Source:** `.tmp/BRD_Cablan_Sales_Business_V2.md` (BRD v2.0, 16 Azar 1405), as amended by the
  decisions below. Where this document and the BRD disagree, this document wins.
- **Scope of this document:** the shape of the whole finance phase and its breakdown into areas.
  Each area gets its own brainstorm, approved Gherkin and design before it is built.

## 1. Intent

Management plans the company's money in an Excel «تراز» (a dated schedule of sources and uses,
not an accounting balance sheet). Phase 1 moves the **sales side** of it into the ERP: for every
Jalali day and month, for all customers or one, how much was received, how much is owed for
certain, and how much is only forecast — with **no amount ever counted twice** and with the cases
that need someone's decision made visible.

Nosa (the office accounting app) stays the system of record for every document: pro-formas,
invoices, goods-issue slips, warehouse receipts, receipt vouchers, cheques and correction
documents. The ERP never writes to Nosa. It adds what Nosa does not hold: a pro-forma's commercial
status, its structured settlement terms, the obligations derived from them, which receipt pays
which obligation, the customer's operational credit, and the report.

Success (BRD §10): management can plan the timing and amount of future receipts from sales data;
firm, forecast and received amounts are distinct; nothing is counted twice; mismatches and
undecided items are identifiable. The Excel runs in parallel until the full تراز exists.

## 2. Decisions taken in the brainstorm (amending the BRD)

| # | Decision |
|---|---|
| D1 | **A new, isolated `finance` area.** One backend module, one frontend feature area, a new menu category «مالی». No QC module depends on it and it depends on no QC module. |
| D2 | **Feature toggle, read at startup.** One backend setting (on for staging, off for production until published). When off: the «مالی» category and its routes are hidden, every finance endpoint answers 404, and nothing connects to Nosa. Staging and production run the same images, so the toggle cannot be a build-time flag. Publishing = flip the value in the Hamravesh panel and restart. |
| D3 | **Roles.** The CEO is the existing System Admin. Two new roles: **sales accountant** (`حسابدار فروش`) and **sales manager** (`مدیر فروش`). There is no sales-expert role. Users keep **one role each** — no change to identity's model. «مالی» is reached by those three only: the System Admin may do every finance action; the two sales roles reach nothing outside finance (like the maintenance roles reach nothing outside maintenance); Management, Factory Manager and the QC roles do not see «مالی». Each area's Gherkin fixes which of the two sales roles may do what in it. |
| D4 | **Nosa is read live, never copied.** No Nosa document, amount or status is stored in Postgres. The ERP's own records hold only a *reference* to a Nosa document (its identity in Nosa) and the customer's detail code. |
| D5 | **Change detection in Nosa is dropped.** The BRD's "a backdated document changed a balance already seen must be detectable" and "a base document edited after an obligation was created" (§3.2, §3.4) are out. Mismatches that can be computed at read time stay (e.g. obligations of an invoice not adding up to its amount; a document of a customer without a detail code). No scheduler, no sync job — ADR 0005 holds. |
| D6 | **Reviewing a past تراز is dropped** (BRD §8, "the balance as visible on a past date"). The report always shows Nosa as it is today. ERP records keep the usual created/updated times only — no bitemporal history. |
| D7 | **Audit log unchanged.** Still "who changed what". The BRD's mandatory reasons (changing an obligation, moving a forecast date, voiding, closing, reopening, removing an allocation) are fields of the finance command and of its domain event, so they land in the existing audit log. Finance records are never deleted: void, close and exclude take a record out of the totals and keep it. |
| D8 | **Nosa only in infrastructure.** Domain and application see sales data only through ports (interfaces) in the finance module, shaped in finance's own language. One infrastructure adapter implements them against Nosa's SQL Server; a different source later means a new adapter and nothing else. |
| D9 | **No test connects to Nosa.** Unit, integration and acceptance tests run against a test implementation of the sales-data ports. The Nosa adapter is not tested in CI at all — not even against a Nosa-shaped SQL Server container. Its connection and mapping are verified **by hand on staging**, which reaches the real server. |
| D11 | **A start date bounds everything read from Nosa.** Finance reads only Nosa documents dated on or after the start date (document date, not entry time); nothing before it exists for finance. It is a first-class rule from area 0 on, not a go-live detail: every sales-data port applies it, and the domain knows it, because rules depend on which side of it a document falls (obligations from before it are entered by hand as opening obligations; a receipt after it may pay one of those; a correction or return after it that refers to a document before it is flagged for a decision). Set per environment, like the toggle (proposal — see §7). |
| D10 | **Gherkin is the PRD, one area at a time.** The BRD's open points (§11) are settled per area with Sina (sales manager) when that area is specified, not up front. Ali Agha and Sina accept the phase. |

## 3. Goals, non-goals, anti-goals

**Goals:** the areas in §6, in order; the report of §6 area 6; every BRD business rule not
amended in §2.

**Non-goals (BRD §2.4 plus D5/D6):** issuing, numbering, pricing or editing any sales document in
the ERP; writing to Nosa; the full تراز (purchases, payments, payroll, bank and cash balances);
customer scoring; CRM; Nosa's "detail-code sets"; storing receipt/cheque images; Excel export or
print of the report; detecting changes made in Nosa; reviewing a past تراز.

**Anti-goals — it fails even if it "works" when:**
- any receipt is counted more than once in sources (allocation, credit transfer, re-allocation,
  return, forecast-to-firm conversion all move money between buckets, never create it);
- a firm obligation from a real sale disappears without a recorded, reasoned decision;
- a cheque appears as cash, or at a date other than its own due date;
- goods settlement (e.g. copper) reads as cash in the plan;
- the QC side breaks, slows or changes because finance exists, or finance leaks into production
  before it is published;
- Nosa table or column names appear anywhere outside the finance module's infrastructure layer.

## 4. Constraints

- **Nosa:** SQL Server 2017 RTM on the office Windows server, database `_AccXP_14055` (it stays
  the live database in later fiscal years). Read-only login. The server needs **TLS 1.2 at most and
  SHA-1 handshake signatures** (OpenSSL `@SECLEVEL=0`); the Node driver must be configured
  accordingly. The team server (staging) and the production (Hamravesh) IP are whitelisted;
  GitHub runners are not. A read-only explorer lives in `~/cablan-windows-server-right-hand/`.
  Tables seen so far (names only, not yet mapped): `_Proformas`, `_ProformaTranses`,
  `_ProformaTransDueDates`, `_SalesArts`, `_SalesTranses`, `_InvArts`/`_InvTranses`,
  `_CFCDocs`, `_Dets`, `_Arts`/`_Transes`, `_Rcts`. Queries must stay light — it is production.
- **Nosa availability:** when Nosa is unreachable, finance pages show an error; nothing else in
  the ERP is affected.
- **Existing rules apply to finance:** modular monolith (ADR 0003), module-owned tables (0004),
  in-process buses (0005), fitness functions (0006), transactional audit trail (0007), flat modules
  (0009); the repo-wide "records in use can't be edited or deleted" rule (root `CLAUDE.md`) — in
  finance it is stricter still, since nothing is deleted at all; Persian RTL UI on Material tokens.
- **Calendar and money:** reporting periods are Jalali days and months. Amounts must be exact
  integers (Rial or Toman — settled in area 1 against what Nosa stores); never floating point.
- **Data at go-live:** no history migration. From the start date (D11), Nosa documents dated on
  or after it are in scope; remaining obligations from before are entered once, by hand; customer credit
  starts at zero unless an opening balance is entered.

## 5. Architecture

### 5.1 Approaches considered

**Partitioning the backend**

| Option | Trade-off | Decision |
|---|---|---|
| **A. One `finance` module, a component directory per area** | Areas share one vocabulary (تعهد، پیش‌بینی، تخصیص، اعتبار) and one invariant — each receipt counted once — that spans allocations, credit, returns and conversions; keeping it inside one boundary avoids cross-module carve-outs on every write. Same reasoning as ADR 0009 for `products`; a module directory is cheap to split later, a context boundary is not (Vernon, ch. 9) | **Chosen** |
| B. Four or five modules (`sales-agreements`, `receivables`, `collections`, `sales-reports`) | Clearer seams on paper; the no-double-count rule crosses boundaries through query carve-outs on nearly every write — the coupling ADR 0009 removed from `products` | Rejected |
| C. A generic ledger (accounts and postings, Evans ch. 11) | "Counted once" by construction, stretches to payables later; speculative and heavy for phase 1, and the BRD says not to design for suppliers yet | Rejected |

**The toggle**

| Option | Trade-off | Decision |
|---|---|---|
| **1. Backend setting read at startup; frontend asks the backend; finance endpoints 404 when off** | Real isolation (the API is off too); one value to flip, no rebuild | **Chosen** |
| 2. A switch the CEO flips in the app | No restart; a screen, a stored setting and audit entries for a one-time developer decision | Rejected |
| 3. Frontend-only config served by nginx | Hides the menu but leaves the API live in production | Rejected |

### 5.2 Shape

```
backend/src/modules/finance/
  domain/
    sales-data/        ← ports: what finance needs to know about sales documents, in finance's language
    proformas/         ← commercial status, settlement terms, delivery schedule, links
    obligations/       ← forecast and firm obligations, invoice conversion
    receipts/          ← allocation, customer credit account, cheques
    ...                  (component directories grow per area; names fixed in each area's design)
  application/
  infrastructure/
    nosa/              ← the ONLY place Nosa exists: SQL, table mapping, legacy TLS, connection
    testing/           ← in-memory sales-data implementation + FinanceTestingModule seeding endpoint
```

- **Sales-data ports (D8).** The domain/application layer defines interfaces such as "the
  pro-formas of series 20 for a customer", "the invoices linked to a pro-forma (through the goods
  request slip)", "the receipts in a customer's detail ledger", "the cheques with their due dates
  and bounce state". They return finance's own value types (document reference, customer detail
  code, Jalali date, money, lines), never Nosa rows. Exactly which ports exist is decided area by
  area — a port appears when an area needs it.
- **Binding.** Which implementation backs the ports is chosen at startup: the Nosa adapter on
  staging and production; the in-memory one under `NODE_ENV=test` (the acceptance suite seeds it
  through a `FinanceTestingModule` endpoint, as other modules' testing modules do). For the dev
  stack the default is the in-memory one, with Nosa selectable by setting (builder's call, below).
- **Nosa credentials** are runtime settings: staging's env file on the team server and the
  Hamravesh panel for production. Never committed.
- **ERP-owned records** (aggregates in Postgres, owned by `finance`) hold references to Nosa
  documents, never their amounts. Anything shown from a Nosa document is read live.
- **Isolation fitness function:** a dependency-cruiser rule that `finance` imports no QC module
  and no QC module imports `finance`; a second rule that nothing outside
  `finance/infrastructure/nosa` mentions the Nosa adapter. `finance` reaches identity and audit
  only through the existing framework ports (`ActorContext`, domain events), like every module.
- **Frontend:** `features/finance/*` pages and `core/finance/*` gateways and stores, a new
  `NavigationCategory` «مالی» in `core/identity/navigation.ts`, shown only when the backend says
  finance is enabled and the user's role reaches a page inside it. Routes are guarded on the same
  two conditions.

### 5.3 Domain language (first cut — each area refines it)

| فارسی | English (code) | Meaning |
|---|---|---|
| پیش‌فاکتور | pro-forma | A Nosa document (series 20) offering a sale. External, read live. |
| وضعیت تجاری | commercial status | ERP-owned: awaiting approval, approved, void, closed. Reopen and step back allowed, with a reason. |
| شرایط تسویه | settlement terms | ERP-owned: prepayment (amount or share), installments, due basis (fixed date or relative to approval / delivery / invoice), payment methods; per pro-forma or per line; must sum exactly to the document's final amount incl. VAT. |
| تعهد پیش‌بینی | forecast obligation | Expected from an approved pro-forma, not yet firm. Never negative. |
| تعهد قطعی | firm obligation | Owed now: a dated prepayment after approval, or derived from an invoice. |
| تعهد انجام‌شده | settled portion | The part of an obligation settled by a valid allocation (not necessarily cash — a cheque may not be due yet). |
| دریافت | receipt | A Nosa entry in the customer's detail ledger: cash/transfer, one cheque, or goods settlement. External, read live. |
| تخصیص | allocation | ERP-owned: which part of a receipt pays which obligation. Many-to-many; one cheque is the unit. |
| حساب مشتری | customer credit account | ERP-owned operational credit keyed by detail code; not Nosa's ledger balance. Moving credit never creates money. |
| مغایرت / نیازمند تعیین تکلیف | mismatch / needs a decision | A computed work item: excluded from the current تراز until someone decides, never hidden or deleted. |
| تراز فروش | sales cash plan | The report: per Jalali day or month, received / cheques by due date / firm / forecast / unallocated / owner-unknown, goods settlement shown apart. |

Aggregate boundaries are **not** fixed here. Each area's design picks them with Vernon's rules:
true invariants inside one aggregate, reference others by identity, one aggregate per
transaction, eventual consistency only where the experts accept a delay ("whose job is it?").

## 6. Breakdown

Each area below goes through the repo's usual path: brainstorm with the user → Gherkin settled
with Sina (the area's PRD, D10) → design doc → `/develop-feature` (QA, backend, frontend). Each
area also maps the Nosa tables it needs with the read-only explorer before its Gherkin is
written, so the scenarios use data Nosa can really provide; the mapping is recorded in the area's
design. The Nosa adapter's part is verified by hand on staging after the area lands.

| # | Area | Contents | Depends on |
|---|---|---|---|
| 0 | **Finance shell** | ADR 0012 (finance module, sales-data ports, toggle); `finance` module skeleton with isolation rules; the toggle end to end (setting, enabled endpoint, hidden menu and routes, 404s); two new roles in identity and the frontend; the start date (D11) as a setting applied by every port; the sales-data port with its Nosa adapter (connection with legacy TLS, credentials) and its in-memory test implementation with seeding endpoint. Walking skeleton: **a read-only list of series-20 pro-formas** read live from Nosa (customer, number, date, amount, validity date) — proves the whole path on staging. | — |
| 1 | **Pro-forma status** | Commercial status (awaiting → approved / void / closed; reopen and step back with reason); approval date by the user; validity: flagged from three days before expiry, never auto-voided; missing validity date flagged as incomplete; customer without detail code flagged. Settles Rial vs Toman. | 0 |
| 2 | **Settlement terms and obligations** | Terms per pro-forma or line, all payment methods, mixed-method installments, due basis fixed or relative to approval/delivery/invoice; staged delivery dates, changing one with a reason moves dependent forecasts; on approval: firm prepayment obligations and forecast obligations; approved-with-incomplete-terms flagged. | 1 |
| 3 | **Invoice conversion** | *Narrowed by area 3's design (`2026-12-21-finance-invoice-conversion-design.md`):* invoices linked in Nosa through the goods-request slip only (Cablan never links); convert each (invoice, pro-forma) to firm obligations by the invoice's amount and terms, prepayment share deducted pro rata even if unpaid, surplus beyond the prepayment share spread by the installment ratio; the user may adjust amounts and dates (total fixed, reason) and picks which forecasts shrink, forecast never negative; undo with a reason; a link changed in Nosa shows as a mismatch, fixed by undo. | 2 |
| 3b | **Invoices without a pro-forma** | Split from row 3 (user, 2026-12-21). *Designed in `2026-12-22-finance-invoices-without-proforma-design.md`:* an authorised user enters an invoice's terms, one invoice at a time, and they become firm obligations at once; until then it isn't owed. Until an invoice has terms, the تراز only says how much is missing. | 3; built after 5 and 6 |
| 4 | **Receipts and customer credit** | *Narrowed by area 4's design (`2026-12-21-finance-receipts-credit-design.md`):* receipts are credit lines on the customer's receivables ledger, a cheque line split into its cheques (Nosa's cheque records), every other line cash/transfer; allocate many-to-many to **firm** obligations by authorised users (agreed methods shown, not enforced); surplus to customer credit; spend credit on obligations; set aside non-sales receipts (reversible); opening credit per customer (System Admin); a settled obligation never leaves the totals. | 3 |
| 4b | **Goods settlement and unknown deposits** | Split from row 4 (user, 2026-12-21): goods settlement (copper, recorded in Nosa as a purchase from the customer cleared with «تعدیل حساب» lines) valued and kept distinct from cash; owner-unknown deposits shown apart, original deposit date kept once the customer is set. Waits for the sales accountant's account of how each is recorded in Nosa. | 4 |
| 5 | **Cheques** | *Narrowed by area 5's design (`2026-12-22-finance-cheques-design.md`):* every received cheque shows its state now, read from its moves in Nosa; a cheque is a receipt only in the voucher where it entered the hand; a bounced cheque that paid something is flagged (customer list, account, pro-forma) and stays settled until a person decides, with a reason: back to unpaid (all its allocations and credit moves in one step) or awaiting collection (for that one bounce); the flag clears by itself once it is cashed. A replacement payment is an ordinary receipt, not matched. What the تراز does with a bounced cheque: that design's §5.6. | 4 |
| 6 | **Sales cash plan (تراز فروش)** | *Narrowed by area 6's design (`2026-12-22-finance-sales-cash-plan-design.md`):* one read-only page per Jalali month or day, each period on its own (no running balance), all customers or one: received by receipt date, cheques by due date, firm and forecast by due date, with the unallocated part of the first two shown as a detail; computed live, nothing stored. Overdue firm obligations and forecasts, bounced cheques that paid something, mismatches, pro-formas Nosa dropped and approved pro-formas with incomplete terms are left out and listed for a decision, each amount in one place. It says what it can't see: invoices without a pro-forma (3b), goods settlements and owner-unknown deposits (4b). | 3, 4, 5 |
| 7 | **Sales returns** | *Narrowed by area 7's design (`2026-12-22-finance-sales-returns-design.md`):* a return is never a receipt; each part of one (one invoice, for one pro-forma or none) is decided whole: the invoice's unpaid obligations first, the rest to customer credit, and on an approved pro-forma back to forecast only if the user says so; undone whole, with a reason; undecided and mismatched returns are flagged and leave the تراز's firm amounts. Price corrections need nothing new: the office edits the invoice, which raises area 3's mismatch. | 3, 3b, 4, 5, 6 |
| 7b | **Changes of agreement** | Split from row 7 (`2026-12-22-finance-agreement-changes-design.md`): voiding a paid pro-forma (its money to customer credit), closing one (the unused prepayment settled), replacement and add-on pro-formas. Nosa's own link field is empty on every pro-forma, so Cablan holds the link. | 7 |
| 8 | **Follow-up work and customer statement** | *Narrowed by area 8's design (`2026-12-22-finance-follow-up-design.md`):* three read-only views, nothing stored. «پیگیری‌ها» lists every open item that needs a person, grouped by kind, and an item leaves only when its cause is gone; a statement of the customer's firm and forecast obligations by due date, with totals, on the customer's account, for the team only; «چک‌های دریافتی» lists every received cheque by due date, filtered by customer, period and state. | 1–7b, 3b |
| 9 | **Go-live** | Start date with the business; entering remaining pre-start obligations and opening credit once (by the development team); validating them; how post-start corrections to pre-start sales are handled; parallel run against the Excel; publishing = turning the toggle on in production. | all |

Outside the code, alongside area 0–1: the **Nosa operating protocol** (BRD §3.3) — series 20 for
every in-scope pro-forma, a validity date always set, never editing an issued document in place
(new pro-forma or a correction document instead) — but prices are corrected that way
today, so management should allow it for prices or stop it; Cablan flags the edit either way (area 7's design §9), detail code per customer, every invoice of a pro-forma issued through the goods-request slip (area 3) — written by the team
from what the Nosa mapping shows and handed to management to announce.

## 7. Calls made while writing this (open to correction)

- **This document is the roadmap, not area 0's design.** The next plan covers area 0 only and
  starts by writing its Gherkin (the read-only pro-forma list, and the menu being absent when the
  toggle is off), then builds it.
- **The start date is a runtime setting per environment**, read at startup like the toggle:
  staging can use a recent date to work against real recent data, production gets the agreed
  go-live date. Changing it is a developer action, not an in-app one.
- **No caching of Nosa reads at first** (D4 asks for live reads). Ports are shaped so one query
  serves a whole period or all customers, not one query per customer. An in-memory cache in the
  adapter is added only if staging shows the report is slow or Nosa feels the load.
- **The toggle's off state is tested below acceptance level**: backend and frontend tests cover
  hidden menu, guarded routes and 404s with the setting off. No second acceptance stack in CI. After
  each production deploy before publishing, check by hand that «مالی» is absent.

## 8. Left to the builder

- Names of ports, aggregates, component directories, endpoints and settings.
- The Node SQL Server driver and how the legacy TLS options are passed to it (prefer the
  established package, per root `CLAUDE.md`).
- Whether the dev stack defaults to the in-memory sales data or to Nosa (proposal: in-memory by
  default; this machine is whitelisted, so Nosa can be selected by setting).
- Exact role-to-action matrix per area — proposed in each area's Gherkin and approved with Sina.
- How the «مالی» category is hidden when the toggle is off (as long as menu, routes and API all
  agree).

## 9. Where things stand (kept up to date as areas land)

**Last updated 2026-12-23.**

### Done

- **Area 0 (finance shell)** — design §6 row 0, ADR 0012, plan
  `docs/superpowers/plans/2026-12-08-finance-shell.md`, Gherkin `acceptance-tests/specs/finance/viewing-proformas.feature`,
  retro `docs/retros/2026-12-09-finance-shell.md`. Commits `bef51f0`, `c6e282b` (and docs/CI after).
  Deviations from the plan: no Prisma migration (the role column is a string); a wrong-role visitor
  to a finance URL gets the not-found page.
- **Area 1 (pro-forma status)** — issue #168, design
  `docs/superpowers/specs/2026-12-20-finance-proforma-status-design.md`, plan of the same date (its
  "Pinned contract"), Gherkin `acceptance-tests/specs/finance/proforma-status.feature`. Amounts shown
  in Rial («ریال»). Still to do by hand on staging: the one-pro-forma Nosa read
  (`PROFORMA_BY_REFERENCE_SQL`), and whether Nosa has a shared «متفرقه» customer account to flag.
- **Area 2 (settlement terms and obligations)** — issue #172, design
  `docs/superpowers/specs/2026-12-21-finance-settlement-terms-design.md`, plan of the same date (its
  "Pinned contract", amended as built), Gherkin `acceptance-tests/specs/finance/settlement-terms.feature`.
  Terms for the whole pro-forma only; obligations are stored, each with its own id, never deleted. Calls
  made while building: an obligation derived for a term that had none (reopen from closed, a delivery
  dated again) is capped so the active total never exceeds today's final amount; area 1's
  expired-and-approved example now also shows «شرایط تسویه ناقص» (business, 2026-12-21). Still to do by
  hand on staging: the `_PaymentMethods` join in `PROFORMA_BY_REFERENCE_SQL` (and that `pm_Key` is
  unique), and entering one real pro-forma's terms against the sales team's text.
- **Area 3 (invoice conversion)** — issue #174, design
  `docs/superpowers/specs/2026-12-21-finance-invoice-conversion-design.md`, plan of the same date (its
  "Pinned contract"), Gherkin `acceptance-tests/specs/finance/invoice-conversion.feature`, commit `6b52ee2`.
  Still to do by hand on staging: the linked-invoices SQL.
- **Area 4 (receipts, allocation and customer credit)** — issue #175, design
  `docs/superpowers/specs/2026-12-21-finance-receipts-credit-design.md`, plan of the same date (its
  "Pinned contract"), Gherkin `acceptance-tests/specs/finance/receipts-and-credit.feature`, commit `7f6d7c5`.
  One customer-account record per detail code; firm obligations only; opening credit by the System Admin.
  Calls made while building: «تسویه از اعتبار» is offered only while the account has credit; a receipt
  moved to another customer in Nosa is flagged on the old account only and shows as fresh money on the
  new one (design §5.6, no pairing). Still to do by hand on staging (plan Task 7): the receipt SQL —
  the `tr_AccKey` join, the cheque side (`tr_Deb > 0`, `tr_CFCDocRel = 2`), the cheque's bank (not read
  yet, always empty), the by-reference read — voucher 10978 splitting into four cheques, voucher 11130
  showing «مغایرت چک», one customer's receipts against Nosa's ledger screen.
- **Area 5 (cheques)** — issue #183, design
  `docs/superpowers/specs/2026-12-22-finance-cheques-design.md`, plan of the same date (its "Pinned
  contract"), Gherkin `acceptance-tests/specs/finance/cheques.feature`. Also narrows area 4's cheque
  reading to cheques entering the hand, and splits a voucher holding cheques and cash. Still to do by
  hand on staging (plan Task 9, Step 3): one customer's cheque states against Nosa's screens, including
  one passed on that came back; the 6 errand-runner cheques read as «وصول‌شده» with no bank entry; the
  count of vouchers still showing «مغایرت چک» (about 1 expected); allocations made before it that now show
  «مغایرت دریافت», to be redone.
- **Area 6 (sales cash plan, تراز فروش)** — issue #184, design
  `docs/superpowers/specs/2026-12-22-finance-sales-cash-plan-design.md`, plan of the same date (its
  "Pinned contract"), Gherkin `acceptance-tests/specs/finance/sales-cash-plan.feature`. Still to do by hand
  on staging (plan Task 8, Step 3): one past month's «وصول‌شده» and one coming month's «چک‌های دریافتی»
  against the Excel تراز; the count of invoices without a pro-forma against Nosa's invoice list (88 on
  2026-12-22); the page's load time (over about 5 seconds, raise the short cache of its design §7).
- **Area 3b (invoices without a pro-forma)** — issue #185, design
  `docs/superpowers/specs/2026-12-22-finance-invoices-without-proforma-design.md`, plan of the same date (its
  "Pinned contract"), Gherkin `acceptance-tests/specs/finance/invoices-without-proforma.feature`. A line of a
  pro-forma from before the start date now counts as unlinked, in the تراز too. Still to do by hand on
  staging (plan Task 11, Step 3): the list's count and three amounts against Nosa's invoice list (92 on
  2026-12-22), with 10347 not listed; one real invoice's terms entered, paid, found in the تراز, then
  undone; the warning on invoice 5132.
- **Nosa certificate pinned**: self-signed `CN=WMSvc-SERVER`, valid to 2029-03-03, not regenerated on
  SQL Server restart; `NOSA_TLS_SERVER_NAME=WMSvc-SERVER` because `NOSA_HOST` is an IP. Pinning it
  works (dev and staging, 2026-12-09). `NOSA_TLS_INSECURE` is only an emergency fallback for a changed
  certificate (then `NOSA_TLS_CA` must be cleared).

- **Area 7, sales returns: built** (#186). Still to do by hand on staging (its plan, Task 11 Step 3): run the
  returns query from 2026-09-01 and compare return 7811's two amounts (17,553,270,000 for 10259,
  4,422,500,000 for 10263) with Nosa's own screen; check 7811 is missing from the receipts; decide and undo
  the first real return dated after the start.
- **Area 7b, changes of agreement: built** (#187). It reads nothing new from Nosa. Still to do by hand on staging,
  with the user (its plan, Task 10 Step 3): link two real pro-formas of one customer as an add-on, check both pages,
  and remove the link; try a void or a replacement only on a pro-forma the sales team says is really cancelled or
  replaced.
- **Area 8, follow-up work, customer statement and cheque list: built** (#188), design
  `docs/superpowers/specs/2026-12-22-finance-follow-up-design.md`, Gherkin `follow-up.feature`,
  `customer-statement.feature` and `cheque-list.feature` under `acceptance-tests/specs/finance/`. Still to do by hand
  on staging, with the user (its plan, Task 10 Step 3): run the new customer query for one customer and compare it with
  that customer's rows in the invoice list; compare the follow-ups' common kinds with the تراز's «نیازمند تعیین تکلیف»,
  and one coming month of the cheque list with its «چک‌های دریافتی»; go through the first day's list with Sina.

### Environments

| Environment | Finance | Sales data | Notes |
|---|---|---|---|
| Dev on the team server (`backend/.env`) | on, from 2026-12-22 | **real Nosa** | so agents can check against actual data; a 503 `sales-data-unavailable` there = Nosa unreachable |
| Test stacks (local, CI) | on, from 2026-10-23 | in-memory, forced by `NODE_ENV=test` | no test ever reaches Nosa (D-decision, user 2026-12-08) |
| Staging | **on**, from 2026-12-22 | real Nosa | settings in `/home/cablan-deploy/cablan-staging.env` |
| Production | **off** | — | ships `34f1c66`. Decided: the finance settings may be pre-set in the Hamravesh panel with `FINANCE_ENABLED=false` (exactly `true`/`false`/empty — anything else stops the boot); while off, the other values are not even validated, so copy them from staging's working file |

Production's connection to Nosa was tested by the user on 2026-12-09 and works. Still open before
publishing: the go-live start date (area 9).

### Open questions carried on from area 1

- **Final amount vs Nosa's printed pro-forma**: the list sums lines (price − discount + tax + fare);
  addition/deduction lines (`prtr_TransKind <> 0`) may change the printed total. The by-hand staging
  comparison is the user's check, pending as of 2026-12-09.
- **No series-20 pro-forma has a validity date** (all 8 from 2026-10-29 to 2026-12-05) — area 1's
  "incomplete" flag will fire on all of them; the operating protocol (BRD §3.3) should fix it at source.
- **Pro-forma 1405061721** is dated 2026-10-29 (1405/08/07) in Nosa while its number suggests
  1405/06/17 — late registration or a re-dated document; ask the sales accountant, since the start
  date (D11) goes by Nosa's date.

### Next

Area 4b (goods settlement and deposits with no known customer) waits on the sales accountant's account
of how each is recorded in Nosa (design 4 §10).

Area 9 (go-live) is next, and is not designed yet. The start date it settles decides how long the first day's
follow-up list is.
