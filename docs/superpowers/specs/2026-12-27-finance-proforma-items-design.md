# Finance: a pro-forma's line items on its page — design

Task `finance-proforma-items`. Plan: [the implementation plan](../plans/2026-12-27-finance-proforma-items.md).
Scenarios: [proforma-items.feature](../../../acceptance-tests/specs/finance/proforma-items.feature).
Background: [finance's module notes](../../../backend/src/modules/finance/CLAUDE.md) and
[ADR 0012](../../adrs/0012-finance-module-sales-data-port-and-toggle.md).

## Intent and why

The sales accountant, the sales manager and the CEO open a pro-forma from «مالی › پیش‌فاکتورها»
(`/finance/proformas/:reference`). That page shows the pro-forma's facts, status, settlement terms,
obligations, invoices and history, but not **what was sold**. To see the goods, the metres and the
prices, people still go to Nosa. This task adds a section «اقلام» to the page. It reads the
pro-forma's lines live from Nosa, the way everything else about the document is read.

## Goals

- Under «مشخصات و وضعیت», a section «اقلام» with one row per line of the pro-forma in Nosa:
  - «کالا»: the goods' name, or Nosa's own title for an addition or deduction line
  - «کد کالا»
  - «مقدار»: the quantity with its unit, e.g. «۱٬۰۰۰ متر»
  - «قیمت واحد (ریال)»
  - «مبلغ ردیف (ریال)»
- «تخفیف (ریال)», «مالیات (ریال)» and «کرایه (ریال)» appear as columns **only when at least one line
  of that pro-forma has a non-zero amount there**. In a column that is shown, a line with 0 reads «-».
- Under the rows, «جمع اقلام»: the sum of the line amounts. It is computed exactly like the
  pro-forma's final amount, so it equals «مبلغ نهایی (ریال)».
- Lines of addition or deduction (Nosa's `prtr_TransKind = 2`, the only kind without goods, e.g. a freight charge on the whole
  pro-forma) are rows of their own under their own title, so the total still equals the final amount.
- Rows come in Nosa's order.
- When Nosa can't give the lines, the rest of the page opens as usual. Only the section shows
  «اقلام پیش‌فاکتور از نوسا خوانده نشد.» with «تلاش دوباره».

## Non-goals

- The pro-forma list does not change: no lines there, and no extra Nosa read when it opens.
- Nothing about the lines is stored in Cablan: no table, event, audit entry or history.
- No printing, export or editing of lines.
- No new flag or warning for a total that differs from the final amount. By construction it can't
  differ (see Technical decisions).

## Anti-goals

- A wrong join that shows another document's goods or metres without any error (cf. the
  `_Dets`-on-`pr_CustKey` bug fixed 2026-12-22). The mapping is verified by hand on staging before
  the task is called done.
- A failing lines read that takes the whole pro-forma page down. This is the reason the lines have
  an endpoint of their own.

## Constraints

- Nosa is read-only, live, over the public internet, with one parameterised query per read and
  never a query per row (ADR 0012). Only `infrastructure/nosa/` knows Nosa.
- Nosa stores money in hundreds of Rials, so every money column goes through `inRials()`.
  Quantities have no such scale.
- No automated test reaches Nosa. The adapter is checked by hand on staging. The test stack uses
  `InMemorySalesDocuments`.
- The route has the same roles as every finance route (`FINANCE_ROLES`). Every other role gets 403.

## Approaches

1. **Lines inside the detail read (`GET /finance/proformas/:reference`)**, through a new port method
   called by `GetProformaHandler`. One request for the page, and the existing pattern. But a failing
   lines query returns a 503 for the whole page.
2. **Lines as a second result set of `PROFORMA_BY_REFERENCE_SQL`.** One round-trip, but it couples
   the header's mapping to the lines' mapping, and an unreadable line fails the whole page.
3. **A separate endpoint, `GET /finance/proformas/:reference/lines`**, which the page loads on its
   own with a separate loading and error state. The page still opens when the lines can't be read.
   The cost is one more endpoint and one more loading state on the page.

**Chosen: 3**, by the technical person (below). It is the safer choice while the column mapping is
still unverified, and it is the only one that gives the agreed behaviour: «the rest of the page
opens as usual».

## Decided by the technical person

- **Option 3 (C).** The line items are read from Nosa through a separate endpoint,
  `GET /finance/proformas/:reference/lines`, backed by a new `SalesDocuments` port method and one
  parameterised query against `dbo._ProformaTranses`.
  - The query uses the same digit check and key-as-text guard as `PROFORMA_BY_REFERENCE_SQL`, and
    every money column goes through `inRials`.
  - The detail page loads the lines on its own, with a separate loading and error state, so the
    page still opens when the lines can't be read.
  - The list page and `PROFORMAS_SINCE_SQL` are unchanged, and nothing is stored.
  - Reason: a lines read that fails, or that meets a row the mapping can't read, must not take the
    pro-forma page down while the mapping is unverified.
- **Left to the implementer by the technical person:** the goods table and its join key from
  `_ProformaTranses`; the quantity, unit and unit-price columns; and what the values of
  `prtr_TransKind` mean. The implementer identifies them on Nosa, running light queries by hand on
  the read-only login, and verifies them by hand on staging, as with every other Nosa adapter.

## Technical decisions

- **Port.** `SalesDocuments.proformaLines(reference, start): Promise<ProformaLine[] | null>`.
  - It returns `null` when there is no series-20 pro-forma with that reference dated on or after
    `start`, which is the same "not found" as `proformaByReference`. It returns `[]` for a
    pro-forma without lines.
  - Like every other method, it may throw `SalesDataUnavailable`.
  - Reason: one query answers both "does the pro-forma exist" and "what are its lines", so there is
    no second Nosa read just to tell a 404 from an empty list.
- **SQL (`PROFORMA_LINES_SQL`, `infrastructure/nosa/proforma-lines.sql.ts`).**
  - `FROM dbo._Proformas AS p LEFT JOIN dbo._ProformaTranses AS t ON t.prtr_ProformaKey = p.pr_Key`,
    then LEFT JOIN to the goods table and the unit table as the implementer finds them.
  - The `WHERE` is the same as `PROFORMA_BY_REFERENCE_SQL`'s: `p.pr_Series = @series`,
    `p.pr_Date >= CAST(@start AS date)`, `CONVERT(varchar(40), p.pr_Key) = @reference`.
  - A reference that is not 1–40 digits is answered `null` without a query, as today.
  - Rows are ordered by the line's own key (`prtr_Key`), or by a row-number column if Nosa has one
    (the implementer checks which one Nosa's screen follows).
  - A header row with a `NULL` line key means a pro-forma with no lines.
  - Money columns are price, discount, tax, fare and unit price, each `ISNULL`ed to 0 and read
    through `inRials` as text into a `bigint`. The quantity is read as a decimal string, unscaled.
- **Line amount = `prtr_Price − prtr_DirectDiscount + prtr_DirectTax + prtr_DirectFare`**, exactly
  the expression `FINAL_AMOUNT` sums. The total is the sum of the lines' amounts, worked out in the
  domain (`ProformaLines.total`), so «جمع اقلام» equals «مبلغ نهایی (ریال)» by construction, whatever
  `prtr_TransKind` is.
- **Value (`domain/value/proforma-line.ts`).** `ProformaLine` has these fields:
  - `kind`: `goods` | `adjustment`
  - `goods: { code, name } | null`: `null` for an adjustment
  - `title`: the goods' name, or Nosa's title for an adjustment
  - `quantity: string | null` and `unit: string | null`
  - `unitPrice: bigint | null`
  - `discount`, `tax`, `fare` and `amount`, all `bigint`

  Money is `bigint`, as everywhere in finance. An adjustment line shows «-» for code, quantity and
  unit price.
- **Endpoint.** `GET /finance/proformas/:reference/lines` returns
  `{ items: ProformaLineView[], total: number }`.
  - Money is a JSON number in Rials. It must be exact or the response is a 500, as
    `ProformaView.of` does. `quantity` is a string, so a decimal quantity is never rounded.
  - Errors: 404 `proforma-not-found` when the port answers `null`, and 503 `sales-data-unavailable`
    through the existing `FinanceExceptionMapper`. `FINANCE_ROLES` only.
  - Query: `GetProformaLinesQuery` / `GetProformaLinesHandler` under
    `application/queries/get-proforma-lines/`.
- **Which money columns show** is a pure frontend function, `shownAdjustmentColumns(lines)`, in a
  new `proforma-line-labels.ts`. It is presentation only, and the backend answers every column.
- **Frontend.**
  - `ProformasGateway.lines(reference)`.
  - The section is a new component, `ProformaItems` (`proforma-items.ts`), with an `rxResource` of
    its own keyed by the reference. `ProformaPage` places it directly after the facts panel and
    before «هشدارها».
  - It is an `app-data-sheet` with the heading «اقلام» and a native `<table mat-table>` named
    «اقلام». The total is its footer row, whose first cell reads «جمع اقلام» and whose amount sits in
    the «مبلغ ردیف (ریال)» column.
  - Other states:
    - loading: the sheet's progress bar
    - no lines: «قلمی برای این پیش‌فاکتور در نوسا ثبت نشده است.»
    - 503: «اقلام پیش‌فاکتور از نوسا خوانده نشد.» with «تلاش دوباره»
    - any other failure: «اقلام پیش‌فاکتور بارگذاری نشد.» with «تلاش دوباره»

  It re-reads only on its own retry. A move on the page does not change Nosa's lines.
- **Quantity display.** Persian digits, thousands grouped, the decimal part kept as Nosa gives it
  without trailing zeros, then a space and the unit («۱٬۰۰۰ متر»). With no unit, just the number.
- **Test stack.**
  - `POST /testing/finance/proforma-lines`, with the body
    `{ lines: [{ proformaNumber, goodsCode, goodsName, quantity, unit, unitPrice, discount, tax, fare }] }`,
    replaces the held lines (204).
  - An optional `kind: 'adjustment'` with a `title` is accepted for unit specs.
  - The line's amount is `quantity × unitPrice − discount + tax + fare`, the way Nosa's price is
    quantity × unit price.
  - `PUT /testing/finance/proforma-lines-availability` with `{ available: boolean }`. While it is
    false, `InMemorySalesDocuments.proformaLines` throws `SalesDataUnavailable`, and every other
    read still answers.
  - The truncate hook (`FinanceTestDataReset`) clears both.
  - Reason: the third scenario needs the lines, and only the lines, to fail.
- **Docs.** The OpenAPI spec is regenerated and synced. A `CLAUDE.md` changes only for a trap or a reason
  the code doesn't say, in the finance file of the project concerned (root `CLAUDE.md`, "Keeping these
  files small").

## What's left to the builder

- The Nosa columns and joins above. The builder writes down what they found in the SQL file's doc
  comment, and any trap in the finance `CLAUDE.md` that holds the Nosa notes, marked "checked by hand on staging <date>" only once that
  check is done.
- If Nosa has no unit-price column at all, stop and ask a technical person. Don't derive it by
  dividing, which can round.
- The exact markup beyond what the scenarios read, within the design system's components and
  tokens.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/proforma-items.feature | feature | "اقلام پیش‌فاکتور" | new | - | - |
