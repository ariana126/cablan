# The receipts table's row actions stay in view on a customer account

Plan: [2026-12-28-customer-account-receipt-actions-pinned](../plans/2026-12-28-customer-account-receipt-actions-pinned.md).
Area: finance area 4, customer accounts ([its design](2026-12-21-finance-receipts-credit-design.md)).

## Intent and the why

On a customer account's page (`/finance/customer-accounts/:detailCode`) the «دریافت‌ها» table has fifteen
columns. On a computer it is wider than its sheet and scrolls sideways. Each receipt's buttons («تخصیص»,
«انتقال به اعتبار», «خارج کردن», «بازگرداندن», «برگشت به پرداخت‌نشده», «در انتظار وصول») are in its last
column, which in the right-to-left layout is the far left edge. They only show once the table is scrolled
all the way. A stakeholder who wanted to allocate a receipt had to go looking for the button.

The «مرجوعی‌ها» table on the same page already pins its actions column to the table's inline-end edge
(`stickyEnd`), and `frontend/CLAUDE.md` ("Phones") already says that "a wide table's row actions take
`stickyEnd`". The receipts table was missed.

## What was agreed

- The receipts table's actions column always stays at the table's left (inline-end) edge, and the other
  columns scroll under it, exactly as in «مرجوعی‌ها».
- The buttons, what they do, which ones show, and the table's columns and their order don't change.
- The phone view, where each receipt is a card (container width below 40rem), is untouched.

## Goals, non-goals, anti-goals

- **Goal:** every receipt's actions are visible without scrolling the table sideways, on any width where
  the table is a table.
- **Non-goals:** removing, hiding or reordering columns. Changing the other tables on the page («تسویه‌های
  فعال» and «سابقه» are narrow and have no such problem; «مرجوعی‌ها» is already pinned). Changing other
  pages.
- **Anti-goals:** a change to the DOM order or the cell structure. The acceptance suite reads the table by
  role, name and position (the page's class comment is its contract), and the actions must stay in a
  `.cell-actions` `<div>` inside the `<td>` (`features/finance/CLAUDE.md`, and
  [the row-lines design](2026-12-22-customer-account-table-row-lines-design.md)). Also an anti-goal: a phone
  card that looks different from today's.

## Constraints

- RTL: "end" is the left edge. Material's `stickyEnd` follows the table's direction, which is what
  «مرجوعی‌ها» relies on today.
- `make lint-styles` forbids selectors on Material's own classes and physical properties, so no hand-written
  sticky CSS on `.mat-mdc-table-sticky`.
- The markup contract in the page's class comment stays as it is: no new `<dl>`, no new `role="status"`, the
  same headings and table names.

## Approaches

1. **`stickyEnd` on the receipts table's `actions` column (chosen).** One attribute, the same mechanism as
   «مرجوعی‌ها» on this page, `/boms`, the MI list and the QC and PM sheets. The DOM order doesn't change, so
   the acceptance suite and screen readers see the same table. In the phone's cards it already behaves on
   «مرجوعی‌ها», which uses the same sheet and the same card styles.
2. **Move the actions column to the start of the table** (right edge). It would always be visible without
   sticky positioning, but it changes the column order the acceptance suite and the card layout rely on (the
   first column is the card's title), and it puts the buttons before the date that identifies the receipt.
   Rejected.
3. **Hide less important columns on narrower desktop widths** (`column--secondary`, as `/boms` does). It
   would shorten the table, but it hides information the stakeholder didn't ask to lose, and at any width
   where it still overflows the buttons would still be off screen. Rejected; it could come later on its own
   if asked for.

## Technical decisions

- **Use Material's `stickyEnd` on the `matColumnDef="actions"` of the receipts table**, with no custom CSS.
  Reason: it is the project's documented rule and the same as the sibling table, and Material gives sticky
  cells their own background, so scrolled content passes under them cleanly.
- **No change to `customer-account-page.scss`** unless the browser check shows a problem. Reason: the returns
  table, with the same styles, renders correctly today.
- **A unit test pins it**, in the shape of `boms-page.spec.ts`'s "keeps every row action reachable" test:
  every `.mat-column-actions` cell of the «دریافت‌ها» table has `mat-mdc-table-sticky`. It also asserts that
  the returns table keeps it, so both tables are pinned by a test. jsdom has no layout, so the visual effect is
  checked by hand in a browser.
- **Update the page's class comment** to say that the receipts and returns tables pin their actions column,
  so the next change keeps it.
- **No Gherkin change.** No business rule changes. The acceptance suite finds the buttons by role and name,
  and Playwright scrolls an element into view before it clicks, so the suite can't see this either way. The
  change only affects how the page looks.
- **No backend change, no API change.**

## Decided by the technical person

None.

## Scenarios

None added, changed or removed.

## What's left to the builder

- Whether a visible edge (a border or shadow) on the pinned column is needed for it to read as pinned. Today
  «مرجوعی‌ها» has none. If the browser check shows the passing content is confusing, add an edge with design
  tokens and logical properties to both tables alike, and say so in the report.

## How to check it

On a computer (desktop width), open a customer account with an unallocated receipt and enough columns to
overflow. Without scrolling the table, «تخصیص» shows at the left edge of that receipt's row. Scrolling the
table sideways leaves the actions column in place while the other columns pass under it. At 375px the
receipts are cards, as before.
