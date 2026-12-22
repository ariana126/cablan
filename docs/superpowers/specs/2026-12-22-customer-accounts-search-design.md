# Customer accounts search — design

Date: 2026-12-22 · Task slug: `customer-accounts-search` · Size: a small change (frontend only)

Plan: [customer-accounts-search plan](../plans/2026-12-22-customer-accounts-search.md) ·
Scenarios: [receipts-and-credit.feature](../../../acceptance-tests/specs/finance/receipts-and-credit.feature)
(the last rule, tagged `@planned @task-customer-accounts-search`).

## Intent and why

«مالی › حساب‌های مشتریان» (`/finance/customer-accounts`, finance area 4 — see
[the receipts and credit design](2026-12-21-finance-receipts-credit-design.md)) lists every customer
with a receipt, a credit or a firm obligation, by detail code, a page of rows at a time. To find one
customer, the sales accountant, the sales manager or the CEO pages through the list. They want to
type a customer's name or detail code into one search box and see only the matching customers at
once.

## Goals

- One search box, labelled «جستجوی نام یا کد تفصیلی», in the list's data-sheet bar.
- As the visitor types, the list keeps only the accounts whose **customer name or detail code
  contains** the text (any part of it, not only the start). The result count («N نتیجه») follows the
  filtered rows, and paging restarts from the first page on a new search.
- Persian, Arabic-Indic and Latin digits are equal, and so are the Persian and Arabic forms of «ی» and «ک»
  (and the other folds the shared search normalizer applies): «۰۲/۱» finds «02/1/001».
- No match: the empty state «حسابی با این نام یا کد تفصیلی یافت نشد.» with an action
  «پاک کردن جستجو» that empties the box and brings the whole list back.

## Non-goals

- No other filter (by warning, balance, credit…). The stakeholder said so explicitly: one search
  box, nothing else.
- No change to the columns, amounts, warnings, the link to each account, the access rule (finance
  staff only) or the empty-list message «حسابی یافت نشد.» when there are no accounts at all.
- No backend change and no new API parameter.

## Anti-goals

- A search that also matches on other columns (amounts, warning labels) — typing «0» or «02» must
  not pull in rows by their balances.
- Losing the search when the list reloads after «تلاش دوباره» is acceptable; showing a stale
  filtered count while loading is not (the count stays hidden while loading or failed, as today).

## Constraints

- `GET /finance/customer-accounts` already returns every account in one answer (the page holds them
  all and pages in the browser with `PagedRows`).
- The detail code holds «/» and Latin digits; the name may be `null` (Nosa names none) — then only
  the code is searched.
- The page's markup is a contract with the acceptance suite
  (`acceptance-tests/screenplay/ui/customer-accounts-page.ts`). The existing empty-list locator looks
  for a `<p>` containing «حسابی یافت نشد», which the new message («حسابی با این نام یا کد تفصیلی یافت
  نشد.») does not contain contiguously, so the two never collide.

## Approaches

1. **Filter in the browser with the shared `app-table-search` and `matchesSearch`** (chosen). Exactly
   how the materials list («جستجوی نام یا کد»), components, equipment and orders pages search: the
   list is already whole in memory, the normalizer already folds digits and letter forms, and the
   wording and look match the rest of the product. Trade-off: if the account list ever grows past
   what one answer can carry, search must move to the server — not a concern at today's size.
2. **A server-side `q` parameter on `GET /finance/customer-accounts`.** Scales without limit, but
   adds a backend change, a contract change (OpenAPI sync), a request per keystroke (debouncing) and
   a second normalizer in the backend — all for a list the browser already holds whole. Rejected.
3. **A generic column-filter / filter-chip strip like the maintenance activities page.** More than was
   asked; the stakeholder declined any filter beyond the search box. Rejected.

## Technical decisions

- **Browser-side filtering with `matchesSearch`** from `core/i18n/search-normalizer` over `name`
  (when not null) and `detailCode`: substring match after folding case, digit script, Persian/Arabic
  letter forms, ZWNJ and diacritics. Reason: the product's one search rule; it gives the agreed
  «۰۲/۱» → «02/1/…» behaviour for free.
- **`app-table-search` in the sheet's `[sheetSearch]` slot**, `label="جستجوی نام یا کد تفصیلی"`, type
  `search` (a searchbox role). Shown only once the list has at least one account (as materials do) —
  there is nothing to search in an empty list or while loading or failed.
- **State**: `query = signal('')`; `all` = every account (empty while loading/failed); `rows` =
  `all` filtered by the query; `paged = new PagedRows(this.rows, this.query)` so a new search returns
  to page one; the sheet's `count` is `rows().length`.
- **Empty states, in order**: loading → nothing; Nosa unavailable / error → the banners as today;
  `all().length === 0` → «حسابی یافت نشد.» (unchanged); `rows().length === 0` →
  `app-empty-state` «حسابی با این نام یا کد تفصیلی یافت نشد.», description «املای نام را بررسی کنید
  یا بخشی از کد تفصیلی را جستجو کنید.», action «پاک کردن جستجو» that sets the query to `''`.
- **Wording lives in `account-labels.ts`** next to the page's other words (the file's header says the
  acceptance suite reads them verbatim).
- **Acceptance door: UI.** The rule is what the page offers (a screen-specific logic — BDD in Action
  ch10), so «… در لیست حساب‌های مشتریان "…" را جستجو می کند» opens the list like
  «… لیست حساب‌های مشتریان را مشاهده می کند», types into the searchbox and waits until the rows
  answer; «فقط حساب‌های مشتریان زیر دیده شوند» reads the table's «کد تفصیلی» and «مشتری» columns and
  compares them exactly, in order; «پیغام "…" نشان داده شود» reads the empty state; «… جستجو را پاک
  کند» clicks «پاک کردن جستجو». The precondition steps already exist.

## Decided by the technical person

None.

## What's left to the builder

- Whether the search box keeps focus after «پاک کردن جستجو» (the orders page refocuses it; either is
  fine).
- The exact step-definition shapes, as long as no step becomes ambiguous
  (`make acceptance-tests/check-steps`).

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/receipts-and-credit.feature | rule | "فهرست حساب‌های مشتریان با بخشی از نام مشتری یا کد تفصیلی جستجو می شود" | new | - | - |
