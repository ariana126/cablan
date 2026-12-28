# Finance: each pro-forma's invoice count on the pro-forma list — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The pro-forma list (`/finance/proformas`) shows a new column «فاکتورها» with each pro-forma's invoice
count («-» for none), and its description says where those invoices are.

**Architecture:** The backend derives `invoiceCount` per pro-forma from the reads the list handler already makes,
the linked invoices and the status records' active conversions. One domain function does it, and the pro-forma
page's handler uses the same rule, so list and page can't disagree. The frontend shows the field as one more column.

**Tech Stack:** NestJS + CQRS (backend finance module), Angular + Material (frontend finance feature), Cucumber +
Serenity/JS Screenplay (acceptance tests).

**Spec:** [docs/superpowers/specs/2026-12-28-finance-proforma-list-invoice-count-design.md](../specs/2026-12-28-finance-proforma-list-invoice-count-design.md)

## Global Constraints

- Read the root `CLAUDE.md`, the project's `CLAUDE.md` and those of the folders you touch:
  `backend/src/modules/finance/CLAUDE.md`, `frontend/src/app/features/finance/CLAUDE.md`,
  `acceptance-tests/screenplay/finance/CLAUDE.md`.
- Each task belongs to one project and is done by that project's agent (`qa-engineer`, `backend-engineer`,
  `frontend-engineer`). `make sync-api-contract` is run by the main session between tasks 2 and 3.
- The text of `acceptance-tests/specs/**/*.feature` is agreed. No agent changes it.
- New response field, exactly: `ProformaView.invoiceCount`: integer, **required, never null**, `0` for none.
  `ProformaDetailView` inherits it. There is no other contract change: no endpoint, no request field and no
  problem type.
- Count rule: the distinct invoice references the sales data links to the pro-forma now, plus the active
  conversions whose `invoiceReference` is not among them. This is exactly the rows of the pro-forma page's
  «فاکتورها» section (`get-proforma.handler.ts#invoicesOf`).
- A list read never asks Nosa per row. Use only the reads `ListProformasHandler` already makes.
- UI copy, verbatim: header «فاکتورها»; zero «-»; description «پیش‌فاکتورهای فروش نوسا از تاریخ شروع مالی، جدیدترین
  در بالا. فاکتورهای صادرشده‌ی هر پیش‌فاکتور در صفحه‌ی همان پیش‌فاکتور است.»
- Column order: «شماره»، «تاریخ»، «اعتبار تا»، «مشتری»، «کد تفصیلی»، «مبلغ نهایی (ریال)»، **«فاکتورها»**، «وضعیت»، «هشدار».

## Review Focus

1. A converted invoice that Nosa no longer links to the pro-forma (or deleted): the count still includes it,
   as the page still lists it (`linked: false`). Pinned in Task 2's domain test and its list-handler test.
2. One invoice shared by two pro-formas: it counts 1 for each. Pinned by the second scenario and by Task 2's
   list-handler test.
3. A pro-forma without a status record (never acted on): count = its linked invoices, no crash on the missing
   record. Pinned in Task 2's list-handler test.
4. The same invoice answered twice for one pro-forma by the source: counted once. Pinned in Task 2's domain test.
5. Zero renders «-», not «۰»; a count renders in Persian digits («۲»). Pinned in Task 3's page spec.

---

### Task 1 (qa-engineer): make the agreed rule live (red)

**Files:**
- Modify: `acceptance-tests/specs/finance/invoice-conversion.feature`: remove only the tag line
  `@planned @task-finance-proforma-list-invoice-count` above the rule «لیست پیش‌فاکتورها تعداد فاکتورهای هر
  پیش‌فاکتور را نشان می دهد، همان تعدادی که روی صفحه آن دیده می شود».
- Delete: `acceptance-tests/step-definitions/finance/finance-proforma-list-invoice-count.planned.steps.ts`
- Modify: `acceptance-tests/step-definitions/finance/proforma-status.steps.ts`, beside
  «هشدارهای پیش‌فاکتورها به صورت زیر باشد». Mention the new step in the reuse comment at the top of
  `invoice-conversion.steps.ts`.

**Interfaces:**
- Consumes: `screenplay/finance/proforma-list.ts#EnsureTheProformaListIs(rows)`, which compares only the
  columns the table names, read by header text.
- Produces: the step `Then('تعداد فاکتورهای پیش‌فاکتورها به صورت زیر باشد', (table: DataTable) => …)`.

- [ ] **Step 1:** Remove the tag line and delete the planned steps file.
- [ ] **Step 2:** Define the step as
  `actorInTheSpotlight().attemptsTo(EnsureTheProformaListIs(table.hashes()))`. The «-» is the cell's literal
  text, so pass it unchanged (unlike the flags step, whose empty cell is written «-»). Check that
  `asTheGherkinWritesIt` turns the page's «۲» into «2». If it doesn't, normalise it there, not in the step.
- [ ] **Step 3:** Run `make check-steps` (exactly one definition each, everything parses), then `make lint`
  and `make typecheck`, all in `acceptance-tests/`. Expected: all pass.
- [ ] **Step 4:** If a stack can run it: `make run ACCEPTANCE_PATHS="specs/finance/invoice-conversion.feature"`.
  Expected: the two new scenarios FAIL with «(ستون نیست)» for «فاکتورها», and every other scenario is unchanged.
- [ ] **Step 5:** Commit: `test(finance): the pro-forma list's invoice count, live (red)`.

### Task 2 (backend-engineer): `invoiceCount` on the pro-forma list

**Files:**
- Create: `backend/src/modules/finance/domain/value/proforma-invoice-count.ts` and its `.spec.ts`
- Modify: `backend/src/modules/finance/application/queries/proforma.read-model.ts` (`ProformaListItem`)
- Modify: `backend/src/modules/finance/application/queries/list-proformas/list-proformas.handler.ts` and its spec
- Modify: `backend/src/modules/finance/application/queries/get-proforma/get-proforma.handler.ts` and its spec
- Modify: `backend/src/modules/finance/infrastructure/http/controllers/proforma/dto/proforma.view.ts`
  (`ProformaView`) and `proforma.view.spec.ts`
- Regenerated (never by hand): `backend/docs/openapi.json`, `.yaml`

**Interfaces:**
- Produces: `export function invoiceCountOf(linked: readonly { readonly reference: string }[], activeConversions: readonly ConvertedInvoiceStanding[]): number`.
  `ConvertedInvoiceStanding` comes from `domain/value/proforma-flags.ts`.
- Produces: `ProformaListItem.invoiceCount: number`. `ProformaDetail` inherits it.
- Produces, on the wire: `ProformaView.invoiceCount`, decorated
  `@ApiProperty({ type: 'integer', minimum: 0, description: …, example: 2 })`.

- [ ] **Step 1: Failing domain tests** in `proforma-invoice-count.spec.ts`:
  - `[]`, `[]` → `0`
  - linked `[a, b]`, no conversions → `2`
  - linked `[a, a]` → `1` (counted once)
  - linked `[a]`, conversions of `a` → `1` (a converted invoice still linked is not counted twice)
  - linked `[a]`, conversions of `a` and `c` → `2` (an unlinked active conversion counts)
- [ ] **Step 2:** Run `npx jest src/modules/finance/domain/value/proforma-invoice-count.spec.ts` (in `make sh`).
  Expected: FAIL, the module is not found.
- [ ] **Step 3:** Implement `invoiceCountOf`, as the size of a `Set` of the linked references plus the
  conversions' `invoiceReference`s.
- [ ] **Step 4: Failing list-handler tests** in `list-proformas.handler.spec.ts`. Use the in-memory sources the
  spec already uses:
  - a pro-forma with two linked invoices → `invoiceCount: 2`, one with none → `0`
  - one invoice linked to two pro-formas → `1` on each
  - a pro-forma whose record has an active conversion of an invoice no longer linked, plus one linked
    invoice → `2`
  - a pro-forma with linked invoices and no status record → their count
- [ ] **Step 5:** Set `invoiceCount` in `ListProformasHandler.execute`, with
  `invoiceCountOf(linked.get(reference) ?? [], record?.activeConversions ?? [])`. Add it to `ProformaListItem`
  with a one-line doc comment.
- [ ] **Step 6: Page handler.** In `GetProformaHandler.execute`, set `invoiceCount` to the length of the
  `invoices` it builds. Add a test to `get-proforma.handler.spec.ts`: for a pro-forma with one linked invoice
  and one unlinked active conversion, `invoiceCount === detail.invoices.length === 2`.
- [ ] **Step 7: View.** Add `invoiceCount` to `ProformaView` and map it in `ProformaView.of`. Add a
  `proforma.view.spec.ts` case that it is copied as a number, `0` included.
- [ ] **Step 8:** `make lint`, `make lint-architecture`, `make lint-swagger`, `make run-unit-tests` in
  `backend/`. Then, from the repo root, `make fix-violations`, which regenerates the OpenAPI spec. Expected:
  all green, and `openapi.json` shows `invoiceCount` as a required integer on `ProformaView`.
- [ ] **Step 9:** Check `backend/src/modules/finance/CLAUDE.md`. Probably no change is needed: prefer none.
- [ ] **Step 10:** Commit: `feat(finance): each pro-forma's invoice count on the list API`.

### Main session: `make sync-api-contract`

- [ ] Run it at the root after Task 2, then commit the frontend's contract copy:
  `chore(frontend): sync the API contract`.

### Task 3 (frontend-engineer): the «فاکتورها» column and the description

**Files:**
- Modify: `frontend/src/app/core/finance/proformas-gateway.ts` (`AppProforma`, `toAppProforma`) and its spec
- Modify: `frontend/src/app/features/finance/proformas-page.ts`, its spec and, if needed, `proformas-page.scss`

**Interfaces:**
- Consumes: the generated `ProformaView.invoiceCount: number`.
- Produces: `AppProforma.invoiceCount: number`, mapped as `view.invoiceCount ?? 0`.

- [ ] **Step 1: Failing tests.** In `proformas-gateway.spec.ts`, `invoiceCount` is mapped (`2` → `2`, missing
  → `0`). In `proformas-page.spec.ts`:
  - `thead th` texts are exactly «شماره»، «تاریخ»، «اعتبار تا»، «مشتری»، «کد تفصیلی»، «مبلغ نهایی (ریال)»،
    «فاکتورها»، «وضعیت»، «هشدار»
  - a row with `invoiceCount: 2` shows «۲» in the «فاکتورها» cell, and one with `0` shows «-»
  - the page description reads exactly the copy in Global Constraints
- [ ] **Step 2:** `make run-unit-tests` in `frontend/`. Expected: the new cases FAIL.
- [ ] **Step 3:** Add `invoiceCount` to `AppProforma` and `toAppProforma`. In the page, add `'invoices'` to
  `DISPLAYED_COLUMNS` after `'finalAmount'`. Its `matColumnDef`:
  - header `<th mat-header-cell>فاکتورها</th>`
  - cell: `<span class="cell-end">{{ count | persianNumber }}</span>` when the count is above 0, else
    `<span class="cell-missing">-</span>`
  Change the `description`, and update the class comment's markup contract (the header list, the description).
- [ ] **Step 4:** `make lint`, `make lint-styles`, `make format`, `make run-unit-tests` in `frontend/`.
  Expected: all green.
- [ ] **Step 5:** Check `frontend/src/app/features/finance/CLAUDE.md`. Probably no change is needed: prefer none.
- [ ] **Step 6:** Commit: `feat(finance): the invoice count and its hint on the pro-forma list`.

### Finishing (main session)

- [ ] Whole-branch review, then the Definition of done in the root `CLAUDE.md`: `make run-guardrails`, or a
  scoped CI run whose areas cover `make acceptance-scope`'s floor (at least `finance`). The two new scenarios
  in `invoice-conversion.feature` must pass, and so must `viewing-proformas.feature`, which is unaffected.
- [ ] Run record (`make run-record`, `make run-index`) and landing, as the root `CLAUDE.md` says.
