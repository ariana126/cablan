# Customer Accounts Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One search box «جستجوی نام یا کد تفصیلی» on «مالی › حساب‌های مشتریان» that narrows the list, as you type, to the accounts whose customer name or detail code contains the text.

**Architecture:** Frontend only. `CustomerAccountsPage` already holds every account from `GET /api/finance/customer-accounts`; it gains a `query` signal fed by the shared `app-table-search`, filters with the shared `matchesSearch`, and shows a "no match" empty state with «پاک کردن جستجو». The acceptance suite drives the rule through the browser.

**Tech Stack:** Angular (signals, `rxResource`, Angular Material), Vitest (jsdom); Cucumber + Serenity/JS + Playwright for the acceptance suite.

**Spec:** [docs/superpowers/specs/2026-12-22-customer-accounts-search-design.md](../specs/2026-12-22-customer-accounts-search-design.md)

## Global Constraints

- Search label, exactly: `جستجوی نام یا کد تفصیلی`.
- No-match message, exactly: `حسابی با این نام یا کد تفصیلی یافت نشد.`; description: `املای نام را بررسی کنید یا بخشی از کد تفصیلی را جستجو کنید.`; action: `پاک کردن جستجو`.
- Matching: `matchesSearch(account.name, query) || matchesSearch(account.detailCode, query)` from `frontend/src/app/core/i18n/search-normalizer.ts`; a `null` name is skipped. Nothing else is searched (not amounts, not warning labels).
- Unchanged: columns, amounts, warnings, the account link, «حسابی یافت نشد.» for an empty list, the error banners, access (finance staff).
- No backend or API-contract change. No filter besides the search box.
- Follow `frontend/CLAUDE.md` (design system, `make lint-styles`, accessibility gate) and `acceptance-tests/CLAUDE.md` (Screenplay, lean page objects, `ASSUMPTION` comments on unconfirmed locators, 80-column Prettier).

## Review Focus

1. A customer with no name (`name: null`, e.g. `02/5/700`): searching by its code finds it, searching by any word finds nothing and doesn't throw — test in Task 1.
2. Searching while on page 2 of the list: results start on page 1 — `PagedRows(this.rows, this.query)` — test in Task 1.
3. Typing digits that appear only in amounts (e.g. «15000000»): no row matches by amount — test in Task 1.
4. Leading/trailing spaces and a Persian «ي»/«ك» typed from an Arabic keyboard still match — covered by the normalizer; one assertion in Task 1 («پارس » with a trailing space).
5. Nosa unavailable or a failed load: no search box is shown and the banners appear as today — test in Task 1.

---

### Task 1: Search on the customer accounts page (frontend)

**Files:**
- Modify: `frontend/src/app/features/finance/account-labels.ts` (the three new texts)
- Modify: `frontend/src/app/features/finance/customer-accounts-page.ts`
- Test: `frontend/src/app/features/finance/customer-accounts-page.spec.ts`
- Modify: `frontend/CLAUDE.md` (area 4's «The list» bullet, ~line 940: add the search box, its label, what it matches and the no-match state)

**Interfaces:**
- Produces (markup contract for Task 2): inside the `app-data-sheet` «فهرست حساب‌ها», an `<input type="search">` whose accessible name is «جستجوی نام یا کد تفصیلی», present only when the list loaded with ≥ 1 account; the table keeps `aria-label="حساب‌های مشتریان"`; no match → `app-empty-state` whose message `<p>` reads «حسابی با این نام یا کد تفصیلی یافت نشد.» and a button «پاک کردن جستجو».
- Exports from `account-labels.ts`: `ACCOUNT_SEARCH_LABEL`, `NO_ACCOUNT_MATCHES`, `NO_ACCOUNT_MATCHES_HINT` (strings above). Reuse the literal «پاک کردن جستجو» as other pages do.

- [ ] **Step 1: Write the failing tests** in `customer-accounts-page.spec.ts`, using its `loaded()`, `table()` and `text()` helpers and a `search(root, value)` helper that sets the searchbox's value and dispatches `input`, then `await fixture.whenStable()`:
  - `it('narrows the list by part of the name in «جستجوی نام یا کد تفصیلی»')`: search «پارس» → `table(root).rows.map(r => r[0])` equals `['02/1/002']`; the sheet's `[role="status"]` reads `۱ نتیجه`.
  - `it('narrows by part of the detail code, Persian digits included')`: «۰۲/۱» → `['02/1/001', '02/1/002']`; «02/5» → `['02/5/700']` (the account with `name: null`).
  - `it('searches only the name and the code')`: «15000000» → no table, the no-match message; «پارس » (trailing space) → `['02/1/002']`.
  - `it('says no account matched and clears the search')`: «تهران» → `text(...)` contains «حسابی با این نام یا کد تفصیلی یافت نشد.» and not «حسابی یافت نشد.» alone; click «پاک کردن جستجو» → three rows, the searchbox value `''`.
  - `it('returns to the first page on a new search')`: flush 30 accounts (codes `02/9/001`…`02/9/030`, names `مشتری N`), go to page 2 with the paginator's next button, search «02/9/00» → the first row is `02/9/001`.
  - `it('offers no search while loading, on failure or for an empty list')`: no `input[type="search"]` while loading, after a 503 `sales-data-unavailable` flush, and after `{ items: [] }` (which still shows «حسابی یافت نشد.»).

- [ ] **Step 2: Run them and see them fail**

Run: `make -C frontend run-unit-tests`
Expected: the six new tests FAIL (no searchbox); the existing ones pass.

- [ ] **Step 3: Implement** in `customer-accounts-page.ts`, following `materials-page.ts`: import `TableSearch` and `matchesSearch`; `protected readonly query = signal('')`; `all = computed<AppCustomerAccountSummary[]>` (today's `rows`); `rows = computed(() => this.all().filter(a => matchesAccount(a, this.query())))` with a module-level `function matchesAccount(account: AppCustomerAccountSummary, query: string): boolean`; `paged = new PagedRows(this.rows, this.query)`; the sheet's `count` from `rows().length`; `@if (all().length > 0) { <app-table-search sheetSearch [label]="searchLabel" [(value)]="query" /> }`; empty branches in the spec's order (`all().length === 0` → «حسابی یافت نشد.», then `rows().length === 0` → `app-empty-state` with message, description, `actionLabel="پاک کردن جستجو"`, `(action)="query.set('')"`). Update the class doc comment's markup contract with the search box and the no-match state.

- [ ] **Step 4: Run the tests and the gates**

Run: `make -C frontend run-unit-tests && make -C frontend lint && make -C frontend lint-styles && make -C frontend format`
Expected: all pass. Then, with the dev stack up, `make -C frontend lint-accessibility` passes.

- [ ] **Step 5: Update `frontend/CLAUDE.md`** (area 4, «The list») with one sentence on the search box and the no-match state; `make -C frontend format` passes.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/app/features/finance/account-labels.ts frontend/src/app/features/finance/customer-accounts-page.ts frontend/src/app/features/finance/customer-accounts-page.spec.ts frontend/CLAUDE.md
git commit -m "feat(finance): search customer accounts by name or detail code"
```

### Task 2: Automate the scenarios and retire the planned tags (acceptance suite)

**Files:**
- Modify: `acceptance-tests/specs/finance/receipts-and-credit.feature` (remove `@planned @task-customer-accounts-search` from the last rule's tag line — the whole line, since it holds nothing else; change no other text)
- Delete: `acceptance-tests/step-definitions/finance/customer-accounts-search.planned.steps.ts`
- Modify: `acceptance-tests/step-definitions/finance/receipts-and-credit.steps.ts` (the real definitions)
- Modify: `acceptance-tests/screenplay/ui/customer-accounts-page.ts` (locators)
- Modify: `acceptance-tests/screenplay/finance/receipts-and-credit.ts` (tasks and questions)
- Modify: `acceptance-tests/CLAUDE.md` (the `finance/receipts-and-credit` row of "Which door a step goes through": one sentence on the search steps)

**Interfaces:**
- Consumes: Task 1's markup contract.
- Existing, reused unchanged: `Given('دریافت‌های زیر در نوسا ثبت شده باشند')`, `Given('{actor} وارد سیستم شده باشد')`, `Given('اینکه {actor} وارد سیستم شده باشد')`, and `viewTheAccountList(actor)` in `screenplay/finance/receipts-and-credit.ts`.
- Produces, in `screenplay/finance/receipts-and-credit.ts`: `searchTheAccountList(actor: Actor, text: string)`, `ClearTheAccountSearch()`, `EnsureOnlyTheseAccountsAreShown(rows: Array<{ 'کد تفصیلی': string; مشتری: string }>)`, `EnsureTheAccountSearchMessageIs(message: string)`.
- Produces, in `ui/customer-accounts-page.ts`: `CustomerAccountsPage.search()` (`By.role('searchbox', { name: 'جستجوی نام یا کد تفصیلی', exact: true })`), `CustomerAccountsPage.noMatchMessage()` (`By.cssContainingText('p', 'حسابی با این نام یا کد تفصیلی یافت نشد')`), `CustomerAccountsPage.clearSearchButton()` (`By.role('button', { name: 'پاک کردن جستجو', exact: true })`) — each with an `ASSUMPTION` comment until a suite run confirms it.

- [ ] **Step 1: Remove the planned markers.** Delete the `@planned @task-customer-accounts-search` line above «قانون: فهرست حساب‌های مشتریان با بخشی از نام مشتری یا کد تفصیلی جستجو می شود», and delete the `.planned.steps.ts` file.

- [ ] **Step 2: See the steps undefined**

Run: `make acceptance-tests/check-steps` (from the monorepo root)
Expected: non-zero exit, `undefined` for «فرهادی در لیست حساب‌های مشتریان "…" را جستجو می کند» (×3), «فقط حساب‌های مشتریان زیر دیده شوند», «پیغام "حسابی با این نام یا کد تفصیلی یافت نشد." نشان داده شود», «فرهادی جستجو را پاک کند».

- [ ] **Step 3: Define the steps** in `receipts-and-credit.steps.ts`, UI door:
  - `When('{actor} در لیست حساب‌های مشتریان {string} را جستجو می کند', …)` → `searchTheAccountList(actor, text)`: `viewTheAccountList(actor)`, wait for `search()` with `isPresent()` (an empty unfocused field's label covers the input — see the products-page note in `acceptance-tests/CLAUDE.md`), `Clear` and `Enter.theValue(text)`, then wait until nothing loads and either rows or `noMatchMessage()` are present.
  - `When('{actor} جستجو را پاک کند', …)` → `ClearTheAccountSearch()`: click `clearSearchButton()`, wait for the table.
  - `Then('فقط حساب‌های مشتریان زیر دیده شوند', (table: DataTable) => …)` → `EnsureOnlyTheseAccountsAreShown(table.hashes())`: read the table by column header («کد تفصیلی», «مشتری»), compare exactly and in order, Latin digits, ZWNJ preserved (reuse the reader behind `EnsureTheAccountListIs`).
  - `Then('پیغام {string} نشان داده شود', …)` → `EnsureTheAccountSearchMessageIs(message)` against `noMatchMessage()`'s text, whitespace collapsed. No existing definition takes «پیغام {string} …» with a quoted argument today; the Gherkin's wording is fixed, so if a future step makes this ambiguous, keep one definition and dispatch inside it on the page context (`common/finance-page-context.ts`).
  - Add the step texts to the comment block of the file that lists which steps live elsewhere, as the file does for its others.

- [ ] **Step 4: Check the steps resolve and run the rule**

Run: `make acceptance-tests/check-steps`, then (both test stacks up) `make -C acceptance-tests run ACCEPTANCE_PATHS="specs/finance/receipts-and-credit.feature"`
Expected: check-steps exits 0; the three new scenarios and every existing one in the file pass. Then remove the `ASSUMPTION` comments the run confirmed.

- [ ] **Step 5: Lint, format, typecheck**

Run: `make -C acceptance-tests lint && make -C acceptance-tests format && make -C acceptance-tests typecheck`
Expected: all pass.

- [ ] **Step 6: Update `acceptance-tests/CLAUDE.md`'s `finance/receipts-and-credit` row** with: the search rule is **UI** — «… در لیست حساب‌های مشتریان "…" را جستجو می کند» opens the list and types into the searchbox «جستجوی نام یا کد تفصیلی»; «فقط حساب‌های مشتریان زیر دیده شوند» reads «کد تفصیلی» and «مشتری» exactly, in order; «… جستجو را پاک کند» clicks «پاک کردن جستجو».

- [ ] **Step 7: Commit**

```bash
git add acceptance-tests/specs/finance/receipts-and-credit.feature acceptance-tests/step-definitions/finance acceptance-tests/screenplay/ui/customer-accounts-page.ts acceptance-tests/screenplay/finance/receipts-and-credit.ts acceptance-tests/CLAUDE.md
git commit -m "test(finance): automate the customer accounts search rule"
```
