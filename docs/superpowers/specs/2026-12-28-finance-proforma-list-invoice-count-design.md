# Finance: each pro-forma's invoice count on the pro-forma list — design

Status: agreed with the stakeholder on 2026-12-28 (Cablan Director). Plan:
[2026-12-28-finance-proforma-list-invoice-count](../plans/2026-12-28-finance-proforma-list-invoice-count.md).
Scenarios: [invoice-conversion.feature](../../../acceptance-tests/specs/finance/invoice-conversion.feature)
(the last rule).

Area: finance area 1 (the pro-forma list) and area 3 (a pro-forma's invoices). Background:
[area 3's design](2026-12-21-finance-invoice-conversion-design.md),
[area 3b's design](2026-12-22-finance-invoices-without-proforma-design.md).

## Intent and why

The finance staff see the menu entry «فاکتورهای بدون پیش‌فاکتور» and ask where the invoices *with* a
pro-forma are. Those invoices appear only inside each pro-forma's page, in its «فاکتورها» section. The
pro-forma list (`/finance/proformas`, «مالی › پیش‌فاکتورها») gives no hint of them. The only hint is the
«فاکتور تبدیل‌نشده» flag, and it disappears once every invoice has been converted.

The stakeholder first suggested renaming the menu entry. We kept the name, because the page lists
pro-formas, one per row. A name like «پیش‌فاکتورها و فاکتورها» would make people expect a list of
invoices and leave them confused again. The page itself shows the way instead:

1. The page description under the heading gets one more sentence: «فاکتورهای صادرشده‌ی هر پیش‌فاکتور در
   صفحه‌ی همان پیش‌فاکتور است.»
2. A new column «فاکتورها», after «مبلغ نهایی (ریال)», shows how many invoices each pro-forma has. It shows
   «-» when there are none.
3. **The count is always the number of rows the pro-forma's own «فاکتورها» section shows.** An invoice
   shared by two pro-formas is counted for each.

## Goals, non-goals, anti-goals

- Goal: from the list, a person can see which pro-formas have invoices and how many, and knows to open the
  pro-forma to see them.
- Non-goals: no list of all invoices with a pro-forma, no notification when Nosa issues an invoice, no
  change to the menu name, the status filter, the flags or the follow-ups. Who can reach the page does not
  change (`FINANCE_ROLES`).
- Anti-goal: a count that differs from what the pro-forma's page shows. If the list says «۲» and the page
  shows three rows, the column misleads, which is worse than having no column.

## Constraints

- **A list read never asks Nosa per row** (`backend/src/modules/finance/CLAUDE.md`). The list handler
  already reads every linked invoice in one call (`SalesDocuments.invoicesLinkedSince`), and every status
  record (`ProformaStatusReader.currentStatuses`, whose rows carry `activeConversions`). The count needs
  nothing more.
- **Reading never writes; nothing from Nosa is stored.** The count is computed when read.
- The pro-forma page's «فاکتورها» section (`get-proforma.handler.ts#invoicesOf`) shows every invoice Nosa
  links to the pro-forma now (`invoicesOfProforma`), then every invoice of an **active conversion** that Nosa
  no longer links (`linked: false`). The count must follow exactly that rule.
- The page markup is a contract with the acceptance suite. The column is found by its header text
  «فاکتورها», and the list step reads columns by header (`proforma-list.ts#TheProformaRowsIn`). The existing
  scenario «لیست پیش‌فاکتورها دقیقاً به صورت زیر باشد» compares only the columns it names, so a new column
  does not break it.

## Approaches

1. **A count computed by the backend on the list item (chosen).** The list API adds `invoiceCount` to each
   pro-forma. It is derived from the linked invoices and the active conversions the handler already reads,
   by one domain function that the page's handler uses too. *Trade-off:* a small contract change (one new
   response field). In return the rule lives in one place and the count matches the page by construction.
2. **The frontend asks each pro-forma's page for its invoices.** This means one detail request per row,
   and each of them reads Nosa. It breaks "a list read never asks Nosa per row" and is slow. Rejected.
3. **Count linked invoices only, ignoring active conversions Nosa no longer links.** Simpler, but then the
   number differs from the page for a pro-forma flagged «مغایرت فاکتور». That is the anti-goal. Rejected.

The stakeholder's own idea, renaming the menu entry, was discussed and set aside, as explained above.

## Design

### Backend (finance module)

- **Domain:** a new pure function, `invoiceCountOf(linked, activeConversions): number`, in a new file
  `backend/src/modules/finance/domain/value/proforma-invoice-count.ts`. It returns the number of distinct
  invoice references in `linked`, plus the active conversions whose `invoiceReference` is not among them. It
  takes the existing standing types (`LinkedInvoiceStanding`-like `{ reference }` and
  `ConvertedInvoiceStanding`), so the list can pass a status row's conversions and the page can pass the
  aggregate's.
- **Read model:** `ProformaListItem` (`application/queries/proforma.read-model.ts`) gets
  `readonly invoiceCount: number`. `ProformaDetail` extends it and inherits the field.
- **List handler** (`list-proformas.handler.ts`): sets
  `invoiceCount: invoiceCountOf(linked.get(reference) ?? [], record?.activeConversions ?? [])`. A pro-forma
  without a status record has no conversions.
- **Page handler** (`get-proforma.handler.ts`): sets `invoiceCount` to the length of the `invoices` it
  builds. A unit test checks that this equals `invoiceCountOf` for the same inputs, so the two can't drift
  apart.
- **HTTP contract — new field:** `ProformaView.invoiceCount`: `number`, integer, **required, never null**,
  `0` when there are none. `@ApiProperty({ type: 'integer', minimum: 0, description: 'How many invoices the
  pro-forma's page lists: every invoice the sales data links to it now, plus those of an active conversion
  it no longer links', example: 2 })`. `ProformaDetailView` inherits it. No new endpoint, no new problem
  type, no request change.

### Frontend (finance feature)

- `AppProforma` (`core/finance/proformas-gateway.ts`) gets `readonly invoiceCount: number`, mapped as
  `view.invoiceCount ?? 0`.
- `proformas-page.ts`:
  - description: «پیش‌فاکتورهای فروش نوسا از تاریخ شروع مالی، جدیدترین در بالا. فاکتورهای صادرشده‌ی هر
    پیش‌فاکتور در صفحه‌ی همان پیش‌فاکتور است.»
  - a column `invoices` between `finalAmount` and `status`, with the header `<th>` «فاکتورها». Its cell shows
    the count in Persian digits (the `persianNumber` pipe, like the amount) inside `.cell-end`. For `0` it
    shows «-» in a `.cell-missing` span.
  - the class comment's markup contract lists the new header and the new description.
- On a phone the column is one more labelled line on each card, between «مبلغ نهایی (ریال)» and «وضعیت»,
  as the sketch shown to the stakeholder had it. Nothing else on the card changes.

### Acceptance tests

- The new sentence «تعداد فاکتورهای پیش‌فاکتورها به صورت زیر باشد» reads the list the actor opened, on the
  columns the table names, like «هشدارهای پیش‌فاکتورها به صورت زیر باشد» does
  (`proforma-status.steps.ts`, `EnsureTheProformaListIs`). The «-» is the literal text of the cell, so it
  is compared as it is written.

## Technical decisions

- **The count is the backend's, not the page's**: the rule for which invoices a pro-forma has (linked now,
  plus active conversions no longer linked) is the backend's. Duplicating it in the client would let the
  two drift apart.
- **One domain function, used by both handlers and tested against each other**: this is the only way to
  keep the anti-goal (list ≠ page) from happening silently.
- **The field sits on `ProformaView`, so the detail carries it too**: `ProformaDetailView extends
  ProformaView` and `ProformaDetail extends ProformaListItem`. Keeping the field off the detail would need
  a split of those types for no gain. The page doesn't display it.
- **Distinct references**: `invoicesLinkedSince` promises one entry per invoice and pro-forma. Counting
  distinct references still guards against a source that answered an invoice twice.
- **«-» for zero**, as agreed. The list writes «—» for a missing detail code, but the agreed text and the
  pro-forma page's own invoices both use «-», and the column is about invoices.
- **No ADR**: no architecturally significant decision is made. This is one derived read field.
- **No new follow-up kind or flag**: the column is information, not something a person must act on.

## Decided by the technical person

None.

## Design checklist (root and backend `CLAUDE.md`)

- New response field: `ProformaView.invoiceCount` (marked **new** above). No field is removed.
- Screen: yes, the pro-forma list. The scenarios are about it.
- Existing tables that pin the screen: `viewing-proformas.feature` «لیست پیش‌فاکتورها دقیقاً …» compares
  only the columns it names, so it is unaffected.
- Implicit records: the background's two pro-formas (1405091001 awaiting, 1405090801 approved). Both are in
  the default «باز» filter, newest first. The scenarios pin both rows.
- Reads over growing tables: none new. The two reads the list already makes are reused.
- Refusals: none.
- Audit: no new record type or action.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/invoice-conversion.feature | rule | "لیست پیش‌فاکتورها تعداد فاکتورهای هر پیش‌فاکتور را نشان می دهد، همان تعدادی که روی صفحه آن دیده می شود" | new | - | - |

## Left to the builder

- The exact wording of the `@ApiProperty` description, and of the comments.
- Whether `invoiceCountOf` takes `{ reference }` objects or plain references, provided both handlers use it.
