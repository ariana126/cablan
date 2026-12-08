# Finance shell (area 0) — plan

> **For agentic workers:** run this through `/develop-feature` (the repo's outside-in workflow),
> which dispatches `qa-engineer`, `backend-engineer` and `frontend-engineer` and invokes the
> superpowers skills per agent. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put an isolated, toggleable «مالی» area into Cablan, with two new sales roles and a
read-only list of series-20 pro-formas read live from Nosa, behind a port that no test ever
connects to Nosa through.

**Architecture:** A new flat backend module `finance` (ADR 0009 style) whose domain/application
see sales documents only through a `SalesDocuments` port. `infrastructure/nosa/` implements it
against SQL Server; `infrastructure/testing/` implements it in memory and is the only one bound
under `NODE_ENV=test`. A startup setting turns the whole module on or off (menu, routes, API).

**Tech Stack:** NestJS + `@nestjs/cqrs` + Prisma (backend), Angular 21 + Material (frontend),
Cucumber + Serenity/JS (acceptance), an established Node SQL Server driver (builder's choice,
e.g. `mssql`/`tedious`) for the Nosa adapter only.

**Spec:** `docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md`
(decisions D1–D11, area 0 of §6).

## Global Constraints

- `finance` imports no QC/maintenance module, and none imports `finance` (dependency-cruiser rule).
- No Nosa table, column, connection or driver import outside `backend/src/modules/finance/infrastructure/nosa/` (dependency-cruiser rule).
- No test of any kind connects to Nosa; the Nosa adapter has no automated test (D9). It is verified by hand on staging (Task 6).
- Nothing from Nosa is written to Postgres (D4).
- Every Nosa read is limited to `pr_Series = 20` **and** document date `>= FINANCE_START_DATE` (D11).
- Toggle off ⇒ «مالی» absent from menu and home, its routes unreachable, every `/api/finance/*` route answers **404**, and no Nosa connection is ever opened.
- Finance is reached by `system_admin`, `sales_accountant`, `sales_manager` only; the two sales roles reach nothing outside finance (D3).
- UI copy Persian, RTL, Jalali dates, Persian digits, Material tokens only.

## Review Focus

1. **Nosa unreachable** (staging network, wrong password, server down): the page shows a Persian error, not a spinner forever or a 500 page; the rest of the app works. → Backend test: port throws `SalesDataUnavailable` ⇒ 503 `sales-data-unavailable`; frontend spec renders the error state.
2. **Toggle off but a user bookmarks `/finance/proformas`** → frontend spec: guard redirects home; backend test: 404 with the toggle off even for `system_admin`.
3. **A pro-forma with no validity date** (all 8 current series-20 rows in Nosa have none) → shown as «ثبت نشده», not an empty cell or a crash. Covered by a Gherkin example.
4. **A pro-forma whose customer key matches no detail code** → listed with customer «نامشخص», not dropped (it will be a mismatch in area 1). → Backend in-memory test + adapter uses a LEFT JOIN.
5. **Bad or missing `FINANCE_START_DATE` while the toggle is on** → the backend refuses to start with a clear message (startup config validation test), rather than silently reading all of Nosa.

---

## Contract (pinned)

**Settings** (backend env; add to `backend/.env.example`, `backend/.env.test.example`,
`deploy/staging/.env.example` + `deploy/staging/compose.yml`):

| Key | Values | dev example | test example | staging | production |
|---|---|---|---|---|---|
| `FINANCE_ENABLED` | `true`/`false`, default `false` | `true` | `true` | `true` | unset (= off) |
| `FINANCE_START_DATE` | ISO Gregorian date `YYYY-MM-DD`; required when enabled | `2026-10-01` | `2026-10-23` (= 1405/08/01, the Gherkin's start) | chosen by hand | at go-live |
| `SALES_DATA_SOURCE` | `in-memory` / `nosa`; forced `in-memory` under `NODE_ENV=test` | `in-memory` | — | `nosa` | `nosa` |
| `NOSA_HOST`, `NOSA_PORT`, `NOSA_USER`, `NOSA_PASSWORD`, `NOSA_DATABASE` | required when source is `nosa`; database `_AccXP_14055` | empty | — | env file on server | Hamravesh panel |

**HTTP**

- `GET /api/features` → 200 `{ "finance": boolean }`. Any authenticated user. (Lives in
  `framework`, reads the setting; not in `finance`, so it exists when finance is off.)
- `GET /api/finance/proformas` → 200
  `{ "items": [ { "reference": string, "number": string, "date": "YYYY-MM-DD", "validUntil": "YYYY-MM-DD" | null, "customer": { "detailCode": string | null, "name": string | null }, "finalAmount": number } ] }`
  - only series 20, `date >= FINANCE_START_DATE`; ordered `date` desc, then `number` desc.
  - `reference` is opaque (the Nosa key as a string); the client never parses it.
  - roles: `system_admin`, `sales_accountant`, `sales_manager`; others 403.
  - toggle off → 404 for everyone. Sales source unreachable → 503 `sales-data-unavailable`.
- Testing (only `NODE_ENV=test`): `POST /api/testing/finance/proformas` with body
  `{ "proformas": [ { "series": number, "number": string, "date": "YYYY-MM-DD", "validUntil": "YYYY-MM-DD" | null, "customer": { "detailCode": string, "name": string }, "finalAmount": number } ] }`
  replaces the in-memory set; the suite's existing between-scenario reset clears it too.

**Roles:** `sales_accountant` («حسابدار فروش»), `sales_manager` («مدیر فروش») added to `Role`
(backend enum + Prisma + OpenAPI + frontend labels).

**Nosa mapping for the adapter** (from read-only exploration, 2026-12-08; verify in Task 6):

- header `dbo._Proformas`: `pr_Key` → reference, `pr_Num` → number, `pr_Date` → date,
  `pr_ValidityDate` → validUntil, `pr_Series` (= 20), `pr_CustKey` → `dbo._Dets.det_Key`
  (LEFT JOIN) giving `det_Code` → detailCode, `det_Name` → name.
- final amount: `SUM(prtr_Price - prtr_DirectDiscount + prtr_DirectTax + prtr_DirectFare)` over
  `dbo._ProformaTranses` where `prtr_ProformaKey = pr_Key`. Lines with `prtr_TransKind <> 0`
  (additions/deductions) exist in other series; how they enter the total is checked against the
  pro-forma as Nosa prints it in Task 6. Currency unit (Rial/Toman) is area 1's question; area 0
  shows the number as Nosa stores it.
- Connection: TLS 1.2 max, `ciphers: 'DEFAULT:@SECLEVEL=0'`, server certificate not verified
  (self-signed). One query per request; no per-row queries.

**Menu:** a `NavigationCategory` `{ id: 'finance', label: 'مالی' }` with one page
`{ path: 'finance/proformas', label: 'پیش‌فاکتورها', roles: [system_admin, sales_accountant, sales_manager] }`,
shown only when `GET /api/features` says `finance: true`. Home shortcuts for both sales roles:
group «مالی», shortcut «پیش‌فاکتورها».

---

### Task 1: ADR and Gherkin (orchestrator, user approves)

**Files:**
- Create: `docs/adrs/0012-finance-module-sales-data-port-and-toggle.md`; add a line in `docs/adrs/README.md`
- Create: `acceptance-tests/specs/finance/viewing-proformas.feature`
- Modify: `acceptance-tests/specs/home/*.feature` (two examples), `acceptance-tests/specs/authentication/registring-user.feature` (the forbidden-users outlines gain the two sales personas)

- [ ] **Step 1:** Write ADR 0012: finance as one module (option A), sales data through ports with Nosa only in infrastructure, live reads, no Nosa in tests, startup toggle (option 1), start date. Status Accepted, citing the design.
- [ ] **Step 2:** Write the feature below and the two home examples; show the user; apply their edits.

```gherkin
# language: fa
قابلیت: مشاهده پیش‌فاکتورهای فروش
  حسابدار فروش، مدیر فروش و مدیرعامل پیش‌فاکتورهای سری ۲۰ نوسا را از تاریخ شروع به بعد می‌بینند
  تا پیگیری تعهدات فروش از روی همان اسناد انجام شود

  زمینه:
    با در نظر گرفتن اینکه تاریخ شروع مالی ۱۴۰۵/۰۸/۰۱ باشد
    و پیش‌فاکتورهای زیر در نوسا ثبت شده باشند
      | سری | شماره      | تاریخ      | اعتبار تا  | کد تفصیلی  | مشتری           | مبلغ نهایی |
      | 20  | 1405091401 | 1405/09/14 |            | 02/1/001 | بازرگانی آرین سیم | 168520000  |
      | 20  | 1405090801 | 1405/09/08 | 1405/09/20 | 02/1/002 | الکتریک پارس    | 165920000  |
      | 10  | 1405090501 | 1405/09/05 | 1405/09/15 | 02/1/003  | نور تابان        | 50000000   |
      | 20  | 1405072001 | 1405/07/20 | 1405/07/30 | 02/1/003  | نور تابان        | 99000000   |

  قانون: فقط پیش‌فاکتورهای سری ۲۰ از تاریخ شروع به بعد دیده می‌شوند، جدیدترین اول

    مثال: حسابدار فروش لیست پیش‌فاکتورها را می‌بیند
      با در نظر گرفتن اینکه فرهادی وارد سیستم شده باشد
      وقتی فرهادی لیست پیش‌فاکتورها را مشاهده می کند
      انتظار می رود لیست پیش‌فاکتورها دقیقاً به صورت زیر باشد
        | شماره      | تاریخ      | اعتبار تا | مشتری           | کد تفصیلی  | مبلغ نهایی  |
        | 1405091401 | 1405/09/14 | ثبت نشده  | بازرگانی آرین سیم | 02/1/001 | 168,520,000 |
        | 1405090801 | 1405/09/08 | 1405/09/20 | الکتریک پارس  | 02/1/002 | 165,920,000 |

  قانون: فقط مدیرعامل، حسابدار فروش و مدیر فروش به بخش مالی دسترسی دارند

    الگوی سناریو: نقش‌های مالی لیست را می‌بینند
      با در نظر گرفتن اینکه <کاربر> وارد سیستم شده باشد
      وقتی <کاربر> لیست پیش‌فاکتورها را مشاهده می کند
      انتظار می رود ۲ پیش‌فاکتور نمایش داده شود

      نمونه ها:
        | کاربر |
        | یاشار |
        | کریمی |

    الگوی سناریو: سایر نقش‌ها بخش مالی را نمی‌بینند
      با در نظر گرفتن اینکه <کاربر> وارد سیستم شده باشد
      وقتی <کاربر> تلاش می کند لیست پیش‌فاکتورها را مشاهده کند
      انتظار می رود لیست پیش‌فاکتورها نمایش داده نشود
      و پیغام خطای عدم دسترسی نشان داده شود

      نمونه ها:
        | کاربر   |
        | مصطفی   |
        | نیکروش  |
        | سینا    |
        | مسلمی   |
        | رضازاده |
        | کامرانی |
```

Personas: فرهادی = sales accountant, کریمی = sales manager (new). Home: فرهادی and کریمی each see
exactly `| مالی | پیش‌فاکتورها |`; یاشار's existing home example gains that row.

- [ ] **Step 3:** Commit ADR + approved Gherkin: `docs(finance): ADR 0012 and the area-0 Gherkin`.

### Task 2: QA — automate the scenarios

**Interfaces:** Consumes the HTTP and testing contract above.

- [ ] **Step 1:** Business Flow: steps for the start date, "pro-formas in Nosa" (seeded through `POST /api/testing/finance/proformas`, dates converted Jalali → ISO, empty «اعتبار تا» → `null`; the start date is the test stack's `FINANCE_START_DATE`, so the `زمینه` step asserts the value rather than setting it — QA flags this if it prefers a testing endpoint, see Task 3 Step 5), the list question, the forbidden question. UI voice for the list (role `table`, accessible name «پیش‌فاکتورها»); forbidden through the API (403) like `registring-user`.
- [ ] **Step 2:** Two new personas (فرهادی, کریمی) in the cast with their roles; home examples.
- [ ] **Step 3:** `make acceptance-tests/typecheck` clean; commit.

### Task 3: Backend — module, port, toggle, roles

**Files (create under `backend/src/modules/finance/`):** `CLAUDE.md`;
`domain/sales-data/sales-documents.port.ts`; `domain/sales-data/proforma-summary.ts`;
`domain/sales-data/sales-data-unavailable.error.ts`; `domain/finance-start-date.ts`;
`application/list-proformas.query.ts` + handler; `infrastructure/http/proformas.controller.ts` + DTOs;
`infrastructure/nosa/nosa-sales-documents.ts` + connection factory;
`infrastructure/testing/in-memory-sales-documents.ts` + `finance-testing.module.ts` + controller;
`finance.module.ts`.
**Modify:** `backend/src/framework/domain/role.ts`, Prisma role enum (+ migration via `make migrate`),
`backend/src/app.module.ts` (import `FinanceModule` only when enabled; `FinanceTestingModule` under test),
framework features endpoint + config validation, `.dependency-cruiser.cjs`, both env examples,
`backend/docs/openapi.*` (regenerated), `backend/CLAUDE.md` (module list).

**Interfaces:**
- Produces:
  - `interface SalesDocuments { proformasSince(start: FinanceStartDate): Promise<ProformaSummary[]> }` (token `SALES_DOCUMENTS`)
  - `ProformaSummary { reference: string; number: string; date: LocalDate; validUntil: LocalDate | null; customer: { detailCode: string | null; name: string | null }; finalAmount: bigint }` — the port filters series 20 itself; the series never leaves the adapter.
  - `class SalesDataUnavailable extends Error` → mapped to 503 `sales-data-unavailable`.
  - `ListProformasQuery` → `ProformaSummary[]` sorted date desc, number desc.

- [ ] **Step 1: failing tests** — `list-proformas.handler.spec.ts`: with the in-memory port holding the Gherkin's four rows and start `2026-10-23` (1405/08/01), returns exactly the two series-20 rows on/after it, newest first; a row with `validUntil: null` passes through; port throwing `SalesDataUnavailable` propagates. `in-memory-sales-documents.spec.ts`: filters series ≠ 20 and dates before start; unknown customer kept with `null`s.
- [ ] **Step 2:** run, see them fail; implement domain + application; run, pass. Book review per `/develop-feature` step 3.
- [ ] **Step 3: failing tests** — controller/e2e-style module tests: 200 shape for each of the three roles; 403 for `management`; 404 for every role with `FINANCE_ENABLED=false`; 503 body `{ type: 'sales-data-unavailable' }`; `GET /api/features` reflects the setting. Config validation: enabled with missing/invalid `FINANCE_START_DATE` fails startup; `SALES_DATA_SOURCE=nosa` with a missing `NOSA_*` fails startup; `NODE_ENV=test` binds in-memory regardless.
- [ ] **Step 4:** implement infrastructure, Nosa adapter per the mapping (single query, parameters for series and start date, LEFT JOIN `_Dets`, legacy TLS options, read-only), toggle wiring; the adapter is **not** unit-tested against a database (D9) — keep its SQL in one constant so Task 6 can run it by hand; add the two dependency-cruiser rules and prove each fails on a deliberate violation once.
- [ ] **Step 5:** testing endpoint; reset with the existing between-scenario reset. If QA asks to set the start date per scenario, add `PUT /api/testing/finance/start-date { "date": "YYYY-MM-DD" }` (test-only).
- [ ] **Step 6:** roles in enum + Prisma migration + user DTO validation; `make backend/lint backend/run-unit-tests lint-architecture generate-swagger`; commit.

### Task 4: Frontend — features gateway, menu, roles, list page

**Files:** `core/features/feature-flags-store.ts` (+spec); `core/identity/navigation.ts` (+spec);
`core/identity/permissions.ts`; role labels in `core/i18n`; `core/finance/proformas-gateway.ts` (+spec);
`features/finance/proformas-page.ts` (+spec); `app.routes.ts`; `a11y/accessibility.spec.ts`.

**Interfaces:** Consumes `GET /api/features`, `GET /api/finance/proformas` via the generated client
(`make sync-api-contract` first, by the orchestrator).

- [ ] **Step 1: failing specs** — navigation: with `finance: false` no «مالی» category for any role; with `true`, shown to the three roles only and never to the others; route guard redirects to home when off or role not allowed; page renders the table (accessible name «پیش‌فاکتورها»; columns شماره، تاریخ، اعتبار تا، مشتری، کد تفصیلی، مبلغ نهایی) with Jalali dates, «ثبت نشده» for `null` validity, «نامشخص» for an unknown customer, thousands-separated amount; 503 renders «اطلاعات نوسا در دسترس نیست»; empty list renders «پیش‌فاکتوری یافت نشد».
- [ ] **Step 2:** implement; user-management form offers the two new roles; home shortcuts for sales roles.
- [ ] **Step 3:** `make frontend/lint lint-styles format frontend/run-unit-tests`; register the route in the a11y spec; commit.

### Task 5: Staging wiring and guardrails (orchestrator)

**Files:** `deploy/staging/compose.yml` (pass `FINANCE_ENABLED`, `FINANCE_START_DATE`,
`SALES_DATA_SOURCE`, `NOSA_*` to `backend`), `deploy/staging/.env.example`, root `CLAUDE.md`
(projects/feature list + finance toggle and Nosa settings in the staging/production sections),
`acceptance-tests/CLAUDE.md` row (by QA).

- [ ] **Step 1:** edit the files; `actionlint` unaffected; commit.
- [ ] **Step 2:** `make fix-violations`, then the wip-branch CI run (CLAUDE.local.md); route failures; green.
- [ ] **Step 3:** squash onto `main` with the real commits (confirm messages with the user).

### Task 6: By-hand verification on staging (orchestrator + user)

- [ ] **Step 1:** user adds `FINANCE_ENABLED=true`, `FINANCE_START_DATE`, `SALES_DATA_SOURCE=nosa`, `NOSA_*` to `/home/github-runner/cablan-staging.env`; promote to staging.
- [ ] **Step 2:** log in as a sales accountant on staging; the list matches what the read-only explorer returns for the adapter's SQL; pick two pro-formas and compare the final amount with Nosa's printed pro-forma (including any addition/deduction lines). Fix the mapping if they differ (back to Task 3 Step 4).
- [ ] **Step 3:** confirm a Management user sees no «مالی»; confirm production (toggle unset) shows no «مالی» and `/api/finance/proformas` is 404 after the next production deploy.
