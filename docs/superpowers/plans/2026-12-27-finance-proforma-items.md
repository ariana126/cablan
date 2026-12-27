# Finance: a pro-forma's line items on its page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a section «اقلام» to the pro-forma page (`/finance/proformas/:reference`). It shows
the pro-forma's lines as Nosa holds them: goods, quantity with unit, unit price, line amount, the
discount / tax / fare columns only when used, and «جمع اقلام». The lines are read through a separate
endpoint, so the page still opens when they can't be read.

**Architecture:**

- A new `SalesDocuments.proformaLines` port method, with a Nosa adapter query and an in-memory twin.
- A read-only query, `GetProformaLinesHandler`, behind `GET /finance/proformas/:reference/lines`.
- A frontend component, `ProformaItems`, with its own resource, placed on `ProformaPage` after the
  facts panel.
- Nothing is stored.

**Tech Stack:** NestJS + CQRS, `mssql` (Nosa adapter only), Angular 21 + Material, Vitest, Jest,
Cucumber + Serenity/JS.

**Spec:** [the design](../specs/2026-12-27-finance-proforma-items-design.md). Read it first,
especially "Technical decisions" and "Decided by the technical person". Read
the `CLAUDE.md` of each project before touching it, and the nested ones for finance:
`backend/src/modules/finance/`, `frontend/src/app/features/finance/` and
`acceptance-tests/screenplay/finance/`.

**Built after** [the `CLAUDE.md` restructure](../specs/2026-12-27-claude-md-restructure-design.md) has
landed: it creates the last two of those files.

**Who builds what:** Tasks 1–3 `backend-engineer`, Task 4 `frontend-engineer`, Task 5 `qa-engineer`.
Each stays in its own project. The main session runs `make sync-api-contract` after Task 2, and Task 6
is by hand.

## Global Constraints

- Every user-facing string is Persian, exactly as below.
- Section heading and table name: «اقلام».
- Column headers:
  - always: «کالا», «کد کالا», «مقدار», «قیمت واحد (ریال)», «مبلغ ردیف (ریال)»
  - only when used: «تخفیف (ریال)», «مالیات (ریال)», «کرایه (ریال)»
- The footer's first cell: «جمع اقلام».
- Messages:
  - no lines: «قلمی برای این پیش‌فاکتور در نوسا ثبت نشده است.»
  - 503: «اقلام پیش‌فاکتور از نوسا خوانده نشد.»
  - any other failure: «اقلام پیش‌فاکتور بارگذاری نشد.»
  - the retry button: «تلاش دوباره»
- An empty cell (a 0 in a shown money column, or no code, quantity or unit price on an adjustment
  line) reads «-».
- The line amount is `price − discount + tax + fare`, the expression of `FINAL_AMOUNT` in
  `proformas-since.sql.ts`. The total is the sum of the line amounts.
- Money is `bigint` in the domain and an exact JSON number in Rials on the wire (500 beyond
  `Number.MAX_SAFE_INTEGER`). `quantity` is a decimal string, never a number.
- Nosa money goes through `inRials()`. Quantities are never scaled.
- One parameterised query per read. Only `infrastructure/nosa/` knows Nosa.
- The route is `FINANCE_ROLES`. Every other role gets 403.
- Nothing is persisted: no migration, event or audit entry.
- The list page and `PROFORMAS_SINCE_SQL` are unchanged.
- Each task runs its own checks. The whole feature is done by root `CLAUDE.md`'s "Definition of done",
  run once, after the whole-branch review.
- `CLAUDE.md` files follow root's "Keeping these files small": add only a trap or a reason the code
  and the design don't say, in the finance file of the task's own project, and nothing if there is none.

## Review Focus

1. **An adjustment line** (`prtr_TransKind <> 0`, no goods). It must render a row with its title
   and «-» for code, quantity and unit price, and still count in the total. Tests: Task 1 (domain
   total), Task 4 (row rendering).
2. **A decimal quantity** (e.g. `12.5` metres). It must keep its decimals, shown in Persian digits
   as «۱۲٫۵ متر», never rounded. Tests: Task 1 (view keeps the string), Task 4 (formatter).
3. **A pro-forma with no lines in Nosa.** The answer is 200 with `items: []` and `total: 0`, and
   the page shows the no-lines sentence, not a 404. Tests: Task 2 (handler), Task 4 (component).
4. **A reference not in the sales data, or of another series, or before the start date.** The
   answer is 404 `proforma-not-found`, the same as the detail read. Tests: Task 2.
5. **A shown money column where only one line has a value.** Every other line reads «-» in it,
   never «۰». Tests: Task 4.

---

### Task 1: Domain value, port method and in-memory source

**Files:**
- Create: `backend/src/modules/finance/domain/value/proforma-line.ts` (+ `proforma-line.spec.ts`)
- Modify: `backend/src/modules/finance/domain/service/sales-documents.port.ts`
- Modify: `backend/src/modules/finance/infrastructure/testing/in-memory-sales-documents.ts`
  (+ its spec)
- Modify: every other `SalesDocuments` implementer the compiler names (`application/support/`'s
  `StubSalesDocuments`, `NosaSalesDocuments`). In the Nosa one, a placeholder that throws until
  Task 3.

**Interfaces:**
- Produces:
  ```ts
  export type ProformaLineKind = 'goods' | 'adjustment';
  export interface ProformaLine {
    readonly kind: ProformaLineKind;
    readonly goods: { readonly code: string; readonly name: string } | null;
    readonly title: string;            // goods name, or Nosa's adjustment title
    readonly quantity: string | null;  // decimal string, unscaled
    readonly unit: string | null;
    readonly unitPrice: bigint | null;
    readonly discount: bigint;
    readonly tax: bigint;
    readonly fare: bigint;
    readonly amount: bigint;           // price − discount + tax + fare
  }
  export function proformaLinesTotal(lines: readonly ProformaLine[]): bigint;
  // SalesDocuments:
  proformaLines(reference: string, start: FinanceStartDate): Promise<ProformaLine[] | null>;
  // InMemorySalesDocuments:
  replaceProformaLinesWith(lines: readonly HeldProformaLine[]): void;
  makeProformaLinesAvailable(available: boolean): void;
  ```
  `HeldProformaLine` is `{ proformaNumber, kind?, title?, goodsCode, goodsName, quantity: string,
  unit, unitPrice: bigint, discount: bigint, tax: bigint, fare: bigint }`.

- [ ] **Step 1: Write the failing tests.**
  - `proforma-line.spec.ts`: `proformaLinesTotal([])` is `0n`. For two goods lines of `90000000n`
    and `75920000n` plus an adjustment line of `-1000000n`, it is `164920000n`.
  - `in-memory-sales-documents.spec.ts`:
    - after seeding pro-formas 1405091401 and 1405090801 (series 20) and the feature's three lines,
      `proformaLines('in-memory-2', start)` returns the two lines of 1405090801 in seeding order,
      with the first one's `amount` `90000000n` (1000 × 95000 − 5000000).
    - an unknown reference, a series-10 pro-forma and one dated before `start` give `null`.
    - a held pro-forma with no lines gives `[]`.
    - after `makeProformaLinesAvailable(false)`, `proformaLines` rejects with `SalesDataUnavailable`
      while `proformaByReference` still answers.
- [ ] **Step 2: Run them and see them fail.** `make sh` in `backend/`, then
  `npx jest src/modules/finance/domain/value/proforma-line.spec.ts src/modules/finance/infrastructure/testing/in-memory-sales-documents.spec.ts`.
  Expected: FAIL (module or method missing).
- [ ] **Step 3: Implement.**
  - Add the port method, with a doc comment in the style of its neighbours: `null` means no such
    series-20 pro-forma on or after `start`, `[]` means no lines, and it may throw
    `SalesDataUnavailable`.
  - In-memory:
    - lines are matched by the held pro-forma's number, through `since(start)`, so the reference
      and the series and start bounds behave exactly like `proformaByReference`.
    - a goods line's amount is `quantity × unitPrice − discount + tax + fare`. Multiply the decimal
      quantity exactly (scale by its decimals in `bigint`), and refuse a fractional Rial result
      with an `Error`.
    - an adjustment line's `goods`, `quantity`, `unit` and `unitPrice` are `null`, and its amount
      is `unitPrice` read as the line's price.
  - `replaceWith` keeps the held lines. Only the reset clears them.
- [ ] **Step 4: Run the tests again.** Expected: PASS. `make lint-architecture` is green.
- [ ] **Step 5: Commit.** `feat(finance): a pro-forma's lines in the sales-data port`

### Task 2: Query, endpoint and test-stack doors

**Files:**
- Create: `backend/src/modules/finance/application/queries/get-proforma-lines/get-proforma-lines.query.ts`,
  `get-proforma-lines.handler.ts` (+ `.handler.spec.ts`)
- Create: `backend/src/modules/finance/infrastructure/http/controllers/proforma/dto/proforma-line.view.ts`
- Modify: `backend/src/modules/finance/infrastructure/http/controllers/proforma/proforma.controller.ts`
- Modify: `backend/src/modules/finance/infrastructure/testing/finance-testing.controller.ts`, a new
  `dto/seed-proforma-lines.dto.ts`, `finance-test-data-reset.ts`
- Test: `backend/src/modules/finance/infrastructure/proforma-lines.http.spec.ts`
- Regenerate: `make generate-swagger`. The main session then runs `make sync-api-contract` and commits
  the frontend's copy, before Task 4.

**Interfaces:**
- Consumes: Task 1's `proformaLines`, `ProformaLine` and `proformaLinesTotal`.
- Produces: `GET /finance/proformas/:reference/lines` answering `ProformaLinesView`:
  ```ts
  { items: Array<{ kind: 'goods' | 'adjustment'; goodsCode: string | null; title: string;
      quantity: string | null; unit: string | null; unitPrice: number | null;
      discount: number; tax: number; fare: number; amount: number }>;
    total: number }
  ```
  It also produces two test-stack doors:
  - `POST /testing/finance/proforma-lines` with `{ lines: HeldProformaLine-shaped JSON }`
    (amounts as numbers, `quantity` as a string) → 204.
  - `PUT /testing/finance/proforma-lines-availability` with `{ available: boolean }` → 204.

- [ ] **Step 1: Write the failing tests.**
  - Handler spec, with `StubSalesDocuments` and `FixedFinanceStartDates`:
    - lines are answered in order with `total` as their sum
    - `null` from the port throws `ProformaNotFound`
    - `[]` gives `{ items: [], total: 0n }`
    - `SalesDataUnavailable` propagates
  - HTTP spec (`signedInTestApp`, in-memory source seeded):
    - 200 with the feature's 1405090801 lines (`amount` 90000000 and 75920000, `total` 165920000,
      `quantity` `"1000"`)
    - 404 `proforma-not-found` for `in-memory-99`
    - 503 `sales-data-unavailable` after availability false
    - 403 for a non-finance role (e.g. `production_manager`)
    - an amount above `Number.MAX_SAFE_INTEGER` gives a 500
- [ ] **Step 2: Run them and see them fail.** `npx jest src/modules/finance/application/queries/get-proforma-lines src/modules/finance/infrastructure/proforma-lines.http.spec.ts`
- [ ] **Step 3: Implement.**
  - The handler reads `FinanceStartDates.current()` on every call.
  - `ProformaLinesView.of` throws on an unsafe amount, as `ProformaView.of` does.
  - The route sits beside `GET :reference`, with the same guard and Swagger decorators, and
    documents the 404 and 503.
  - The test doors call Task 1's methods. The reset clears the lines and sets availability back to
    true.
- [ ] **Step 4: Run the tests again.** Expected: PASS. `make lint-swagger` is green. After the
  main session's sync, so is `make lint-api-contract`.
- [ ] **Step 5: Commit.** `feat(finance): GET /finance/proformas/:reference/lines`

### Task 3: The Nosa adapter

**Files:**
- Create: `backend/src/modules/finance/infrastructure/nosa/proforma-lines.sql.ts`
- Modify: `backend/src/modules/finance/infrastructure/nosa/nosa-sales-documents.ts`
- Modify, only for a trap Step 1 turns up (what `prtr_TransKind` means, say) and for the "not yet checked
  by hand on staging" status: the finance `CLAUDE.md` that holds the Nosa notes

**Interfaces:**
- Consumes: the `ProformaLine` value from Task 1.
- Produces: the real `NosaSalesDocuments.proformaLines`.

No automated test reaches Nosa (ADR 0012). This task's check is by hand, on the read-only login and
then on staging.

- [ ] **Step 1: Find the columns.** Use light, hand-run queries on the read-only login, from a
  whitelisted machine (finance `CLAUDE.md`, "Nosa"). Find:
  - the goods table and its key in `dbo._ProformaTranses`
  - the goods' code and name
  - the quantity column
  - the unit (its table or column)
  - the unit-price column
  - what `prtr_TransKind`'s values mean, and where an adjustment line's title is
  - which column gives Nosa's own line order

  If there is no unit-price column, **stop and ask a technical person**. Don't divide price by
  quantity.
- [ ] **Step 2: Write `PROFORMA_LINES_SQL`.**
  - `FROM dbo._Proformas AS p LEFT JOIN dbo._ProformaTranses AS t ON t.prtr_ProformaKey = p.pr_Key`,
    plus the goods and unit LEFT JOINs.
  - `WHERE p.pr_Series = @series AND p.pr_Date >= CAST(@start AS date) AND CONVERT(varchar(40), p.pr_Key) = @reference`.
  - `ORDER BY` the line-order column.
  - Money columns are `ISNULL(…, 0)` through `inRials`, `CONVERT`ed to text. The quantity is
    `CONVERT(varchar(40), …)` of the decimal.
  - The doc comment names every table and column found in Step 1. Export a `ProformaLineRow`
    interface.
- [ ] **Step 3: Implement `proformaLines`.**
  - Reuse the 1–40-digit reference check (`null` without a query).
  - No row means `null`. One row with a `NULL` line key means `[]`.
  - Trim the text, and read blanks as `null`.
  - A row the mapping can't read is logged as «Nosa answered a pro-forma line finance cannot read»
    with its reference, and thrown as `SalesDataUnavailable`, like the other reads.
  - Strip trailing zeros from the quantity string (`1000.0000` → `1000`).
- [ ] **Step 4: Verify on a dev stack reading Nosa.** For two pro-formas (one with a discount, and
  one with an addition or deduction line if any exists), check that:
  - the lines match Nosa's printed pro-forma
  - the total equals the page's «مبلغ نهایی (ریال)»
  - the `@series` and `@start` bounds give 404 for a series-10 pro-forma

  Write the result in the SQL doc comment as "checked by hand on <date>". Leave "not yet checked
  by hand on staging" until staging is checked.
- [ ] **Step 5: Run `make run-unit-tests` and `make lint-architecture`.** Both green.
- [ ] **Step 6: Commit.** `feat(finance): read a pro-forma's lines from Nosa`

### Task 4: The «اقلام» section on the pro-forma page

**Files:**
- Modify: `frontend/src/app/core/finance/proformas-gateway.ts` (+ `.spec.ts`)
- Create: `frontend/src/app/features/finance/proforma-line-labels.ts` (+ `.spec.ts`)
- Create: `frontend/src/app/features/finance/proforma-items.ts`, `proforma-items.scss`
  (+ `proforma-items.spec.ts`)
- Modify: `frontend/src/app/features/finance/proforma-page.ts` (place `<app-proforma-items
  [reference]="reference()" />` directly after the facts `<section>`, before «هشدارها») and its
  spec

**Interfaces:**
- Consumes: Task 2's `ProformaLinesView`, through the generated client.
- Produces:
  ```ts
  // proformas-gateway.ts
  export interface AppProformaLine { kind: 'goods' | 'adjustment'; goodsCode: string | null; title: string;
    quantity: string | null; unit: string | null; unitPrice: number | null;
    discount: number; tax: number; fare: number; amount: number }
  export interface AppProformaLines { items: readonly AppProformaLine[]; total: number }
  lines(reference: string): Observable<AppProformaLines>;
  // proforma-line-labels.ts
  export type AdjustmentColumn = 'discount' | 'tax' | 'fare';
  export function shownAdjustmentColumns(lines: readonly AppProformaLine[]): AdjustmentColumn[]; // fixed order
  export function quantityText(line: AppProformaLine): string; // «۱٬۰۰۰ متر», «۱۲٫۵ متر», «-»
  export function lineMoneyText(value: number | null): string; // 0 or null → «-»
  ```

- [ ] **Step 1: Write the failing tests.**
  - `proforma-line-labels.spec.ts`:
    - `shownAdjustmentColumns` gives `['discount']` for the feature's 1405090801 lines, `[]` for
      1405091401's, and `['discount','tax','fare']` when each is set on a different line.
    - `quantityText` gives «۱٬۰۰۰ متر» for `'1000'`/`'متر'`, «۱۲٫۵ متر» for `'12.5'`, the bare
      number with no unit, and «-» for an adjustment.
    - `lineMoneyText(0)` and `lineMoneyText(null)` are «-», and `lineMoneyText(5000000)` is
      «۵٬۰۰۰٬۰۰۰».
  - `proforma-items.spec.ts`, with a stubbed gateway:
    - a `<table>` named «اقلام» whose header cells are exactly «کالا، کد کالا، مقدار، قیمت واحد
      (ریال)، تخفیف (ریال)، مبلغ ردیف (ریال)» for the 1405090801 lines, and the same without
      «تخفیف (ریال)» for 1405091401's
    - the second row's discount cell is «-»
    - the footer row reads «جمع اقلام» and «۱۶۵٬۹۲۰٬۰۰۰»
    - an adjustment row shows its title, then «-» for code, quantity and unit price
    - `items: []` shows the no-lines sentence
    - a 503 `sales-data-unavailable` shows `role="alert"` «اقلام پیش‌فاکتور از نوسا خوانده نشد.»
      with «تلاش دوباره», which calls the gateway again
    - a 500 shows «اقلام پیش‌فاکتور بارگذاری نشد.»
  - `proforma-page.spec.ts`: when `lines` errors, the facts `<dl>` and the history still render.
  - `proformas-gateway.spec.ts`: `lines('r1')` GETs `/api/finance/proformas/r1/lines`.
- [ ] **Step 2: Run them and see them fail.** `make run-unit-tests` (frontend Vitest).
- [ ] **Step 3: Implement.**
  - `ProformaItems` is an `app-data-sheet` («اقلام», with its `loading` input) holding a native
    `<table mat-table class="table--labelled-title">` with a `matFooterRowDef`.
  - The columns list is computed from `shownAdjustmentColumns`.
  - It uses the design system's tokens and components only (`make lint-styles`). Follow
    `proforma-page.ts` for the error banner (`app-error-banner`) and the 503 detection
    (`PROBLEM.salesDataUnavailable`).
  - Document the markup contract in the component's doc comment, as `proforma-page.ts` does.
- [ ] **Step 4: Run the checks.** `make run-unit-tests`, `make lint-styles` and
  `make lint-accessibility` are green.
- [ ] **Step 5: Commit.** `feat(frontend): a pro-forma's lines on its page`

### Task 5: Automate the scenarios

**Files:**
- Modify: `acceptance-tests/specs/finance/proforma-items.feature`: remove the
  `@planned @task-finance-proforma-items` line above `قابلیت:`, and change nothing else.
- Remove: `acceptance-tests/step-definitions/finance/finance-proforma-items.planned.steps.ts` (its
  pending definitions are replaced by real ones).
- Create: `acceptance-tests/step-definitions/finance/proforma-items.steps.ts`
- Create or modify under `acceptance-tests/screenplay/`:
  - `finance/sales-documents.ts`: `AddProformaLinesInNosa(lines)` and
    `LetProformaLinesBeUnreadable()`, calling Task 2's doors
  - `ui/proforma-page.ts`: the «اقلام» table, its footer and its alert
  - a `finance/proforma-items.ts` of tasks and questions

**Interfaces:**
- Consumes: Tasks 2 and 4. The existing steps «اینکه تاریخ شروع مالی … باشد», «پیش‌فاکتورهای زیر
  در نوسا ثبت شده باشند», «اینکه {actor} وارد سیستم شده باشد» and «{actor} پیش‌فاکتور {string} را
  مشاهده می کند» stay where they are. Don't redefine them.

- [ ] **Step 1: Write the real step definitions**, replacing the pending ones word for word but
  with parameters:
  - Given `'اقلام زیر برای پیش‌فاکتورها در نوسا ثبت شده باشند'` (DataTable: «پیش‌فاکتور», «کد کالا»,
    «کالا», «مقدار», «واحد», «قیمت واحد», «تخفیف», «مالیات», «کرایه»). It is passive, so it goes
    through the API (`performAsTheSystemAdmin`).
  - Given `'اقلام پیش‌فاکتورها از نوسا خوانده نشود'`
  - Then `'اقلام پیش‌فاکتور دقیقاً به صورت زیر باشد'`: the table's header and rows equal the
    DataTable, digits compared through `withLatinDigits`.
  - Then `'جمع اقلام پیش‌فاکتور {string} باشد'`
  - Then `'مشخصات پیش‌فاکتور {string} نمایش داده شود'`: the `<h1>` is «پیش‌فاکتور <number>» and the
    facts `<dl>` is shown.
  - Then `'در بخش اقلام پیغام {string} نشان داده شود'`: the alert inside the «اقلام» section.
- [ ] **Step 2: Run `make acceptance-tests/check-steps`.** Expected: every step has exactly one
  match.
- [ ] **Step 3: Run the feature**, only `specs/finance/proforma-items.feature`
  (`acceptance-tests/CLAUDE.md`, "Commands"). Expected: 3 scenarios pass and none is pending. Where
  heavy checks run in CI, report it as left to the main session, which dispatches it.
- [ ] **Step 4: Commit.** `feat(acceptance): a pro-forma's lines`

After Task 5 the main session has the whole branch reviewed, then meets the Definition of done
(`make acceptance-scope` gives the floor) and lands the work.

### Task 6: Check by hand on staging

- [ ] **Step 1:** After promotion to staging, open two pro-formas: one with a discount, and one with
  an addition or deduction line if Nosa has one. Compare «اقلام» with Nosa's printed pro-forma, and
  «جمع اقلام» with «مبلغ نهایی (ریال)».
- [ ] **Step 2:** Replace "not yet checked by hand on staging" in the SQL doc comment and in the
  finance `CLAUDE.md` that holds the Nosa notes with "checked by hand on staging <date>". Commit
  `docs(finance): pro-forma lines checked on staging`.
