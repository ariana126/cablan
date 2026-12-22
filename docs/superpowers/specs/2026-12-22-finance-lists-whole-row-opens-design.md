# Finance lists: a click anywhere on a row opens it

Date: 2026-12-22 · Slug: `finance-lists-whole-row-opens` · Plan:
[2026-12-22-finance-lists-whole-row-opens.md](../plans/2026-12-22-finance-lists-whole-row-opens.md)

## Intent

On «مالی › پیش‌فاکتورها» (`/finance/proformas`) and «مالی › حساب‌های مشتریان»
(`/finance/customer-accounts`) a row opens only when the visitor hits the one link in it: the
pro-forma's number, or the customer's name. That is slow, and on a phone, where the rows are cards,
taps miss it easily. `/orders` already opens from anywhere on its row (and its card), and the
stakeholder wants these two lists to behave the same way.

Agreed with the stakeholder (the card, in Persian, is the sign-off):

- On the pro-formas list, a click (a tap on a phone) anywhere on a row or card opens that
  pro-forma's page, `/finance/proformas/:reference`.
- On the customer-accounts list, anywhere on a row or card opens that customer's account,
  `/finance/customer-accounts/:detailCode`.
- On a desktop the row tints under the pointer and the pointer becomes a hand.
- On a phone each card shows a small arrow at its end edge.
- Columns, the «وضعیت» filter, paging, and the number and name links themselves stay as they are.

## Goals, non-goals, anti-goals

- **Goals:** the whole row is the target, on both lists, at every width; same look and mechanism as
  `/orders`.
- **Non-goals:** no hint sentence above the list (the orders list has one; it wasn't agreed here); no
  change to columns, wording, ordering, filtering, paging, or the detail pages; no Gherkin change,
  since no business rule changes.
- **Anti-goals:** a row that can be clicked but not reached by keyboard, or a second control per row
  that screen readers announce twice; any change to the accessible names the acceptance suite uses
  (the link named by the pro-forma number alone, the link named by the customer's name or the code).

## Today (what the code does)

- `frontend/src/app/features/finance/proformas-page.ts`: the «شماره» cell holds
  `<a class="cell-id proforma-link" [routerLink]="['/finance/proformas', reference]">`. The other
  cells hold text and non-interactive pills. `proformas-page.scss` already tints `tr[mat-row]:hover`.
- `frontend/src/app/features/finance/customer-accounts-page.ts`: «کد تفصیلی» is the first column
  (plain text). The «مشتری» cell holds `<a class="account-link" [routerLink]="['/finance/customer-accounts', detailCode]">`.
  No other cell is interactive. `customer-accounts-page.scss` already tints on hover.
- `/orders` (`features/orders/orders-page.ts` / `.scss`) and `/products` stretch one control's hit
  area over the row: `tr[mat-row] { position: relative; cursor: pointer }` and `::after { position:
  absolute; inset: 0; content: '' }` on the control. On a phone a decorative `mat-icon appIcon="next"`
  chevron (`aria-hidden`, `pointer-events: none`) sits at the card's end edge. `_stacked-table.scss`
  documents that pattern: a page that stretches a hit area anchors it on its own row.

## Approaches

1. **Stretch the existing link over its row (chosen).** CSS only, plus a decorative chevron: the row
   gets `position: relative` and `cursor: pointer`, the link's `::after` covers the row. One focusable
   control per row, as today. Accessible names, DOM and the acceptance suite's locators stay as they
   are. Ctrl/middle-click still open in a new tab, because the target is a real link. Trade-off: text
   in the row can no longer be selected by dragging (the overlay takes the pointer), as on `/orders`.
   No row has any other interactive element that the overlay would cover.
2. **A `(click)` handler on the `tr` that calls `router.navigate`.** It works for the pointer, but the
   row is not a control: no keyboard, no new-tab, no link semantics. `/orders` explicitly forbids
   this ("never a click handler on the `tr`"). Making the `tr` focusable with a role would break the
   table semantics and add a second control next to the link. Rejected.
3. **Wrap every cell's content in its own link to the same page.** Every cell becomes a link, so a
   screen reader and the Tab key meet six to eight identical links per row, and the acceptance
   suite's "link named by the number" would find duplicates. Rejected.

## Design

For each of the two pages:

- **Stylesheet** (`proformas-page.scss`, `customer-accounts-page.scss`):
  - `tr[mat-row] { position: relative; cursor: pointer; }`. The existing hover tint stays.
  - The link (`.proforma-link`, `.account-link`) gets `::after { position: absolute; inset: 0;
    content: ''; }`. The link stays `position: static` (an `<a>`'s default; say so in a comment, as
    `/orders` does), so the overlay is laid out against the row.
  - A chevron class (`.proforma-chevron`, `.account-chevron`) is `display: none` by default. Inside
    `@container stacked-table (width < 40rem)` it shows: `display: block; position: absolute;
    inset-block-start: 50%; inset-inline-end: var(--cablan-space-4); translate: 0 -50%; color:
    var(--mat-sys-on-surface-variant); pointer-events: none`. The card row keeps room for it:
    `tr[mat-row] { padding-inline-end: calc(var(--cablan-space-4) + var(--cablan-space-6) +
    var(--cablan-space-2)); }`. These are the same values as `/orders`.
- **Template:** add `<mat-icon appIcon="next" class="…-chevron" />` in the cell that holds the
  link, after the link and outside it. Import `MatIcon` and `Icon`. On pro-formas that is the «شماره»
  cell; on customer accounts the «مشتری» cell. It is positioned against the row, so its cell does not
  matter visually, and outside the link it stays out of the link's accessible name. `Icon` makes it
  `aria-hidden`.
- **Doc comments:** each page's class comment says that the link's hit area is stretched over the
  row, and that the card shows a decorative arrow.

Nothing changes in gateways, the API, the backend or the acceptance suite.

## Technical decisions

- **Reuse the `/orders` pattern exactly.** It is the app's established way of making a row
  clickable, it is documented in `_stacked-table.scss`, and it keeps one control per row. The
  stakeholder asked for "like the orders list".
- **The chevron lives in the link's cell, not a new column.** A new column would add a header (even
  hidden) and a `data-label`, and change the card's layout. An absolutely positioned icon changes
  nothing in the DOM order that the suite reads. `mat-icon` renders an SVG with no text, so the
  cells' `textContent` (read by unit specs and the acceptance suite) is unchanged.
- **No hint sentence.** It wasn't on the agreed card. The arrow and the hand cursor say the same.
- **Tests:** unit specs pin the markup (one `aria-hidden` chevron per row, outside the link; the link
  still the row's only link; no click handler or `tabindex` on the `tr`). The browser behaviour (a
  click at the row's far edge navigates; the arrow shows only in the card layout and lets the tap
  through) goes in `frontend/a11y/accessibility.spec.ts`, beside the orders tests that check the same
  things. jsdom can't lay out CSS.
- **Overlap with `customer-accounts-search`** (Picked, adds a search field above the same table):
  both touch `customer-accounts-page.ts` but different parts (the sheet's search slot and filtering
  vs. one cell and the stylesheet). Whichever lands second rebases. Neither depends on the other.

## Decided by the technical person

None.

## Left to the builder

Exact comment wording, and the placement of the new tests within the existing spec files.
