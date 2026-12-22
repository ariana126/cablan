# Customer account: row lines run unbroken in the receipts and settlements tables

Date: 2026-12-22 · Slug: `customer-account-table-row-lines` · Size: a small change (frontend only)

Plan: [the implementation plan](../plans/2026-12-22-customer-account-table-row-lines.md)

## Intent and the why

A sales user opens a customer's account (`/finance/customer-accounts/:detailCode`) on a computer.
In the «دریافت‌ها» table, when a receipt's «هشدار» text runs to two lines (for example «مغایرت
دریافت — در نوسا یافت نشد», or a long «شرح» such as «rcp-410-1 (در نوسا یافت نشد)»), the horizontal
line under that row breaks beside the «هشدار» column. The table looks broken, and it becomes hard to
see which receipt a row's buttons belong to. (The stakeholder described the flag as «… در نوسا
نیست»; the page's actual wording is «… در نوسا یافت نشد». The meaning is the same.)

The agreed outcome: in both tables of that page that have a row-actions column, «دریافت‌ها» and
«تسویه‌های فعال», the actions cell is always as tall as the rest of its row. The line under every row
runs unbroken from one end to the other, and the buttons sit at the vertical middle of the row. No
text, column, button or behaviour changes, and the phone layout stays as it is.

## Root cause

The actions column's body cell is `<td mat-cell class="cell-actions">`. The global helper
`.cell-actions` (`frontend/src/styles/_layout.scss`) sets `display: flex` so the buttons line up at
the end edge. A `<td>` whose `display` is `flex` is no longer a table cell. The browser wraps it in
an anonymous table cell, and the `<td>`'s own box, which carries Material's cell `border-bottom`, is
only as tall as its buttons. When another cell in the row grows to two lines, the row grows. The
other cells stretch to the row's height, and their bottom borders sit at the row's bottom. The
actions box does not stretch, so its bottom border sits higher. The «هشدار» column is the last
column before actions, so that is where the line visibly breaks.

On a phone (container under 40rem) `_stacked-table.scss` already sets the unlabelled actions cell to
`display: block` as the card's footer, so the bug does not show there.

## Goals, non-goals, anti-goals

- **Goal:** at desktop widths, every body cell of every row in «دریافت‌ها» and «تسویه‌های فعال»
  shares the row's bottom edge, and the buttons are vertically centred in the row, whatever wraps.
- **Non-goals:** the other pages that put `.cell-actions` on a `<td>` (about thirty: `/boms`,
  `/users`, the PM and QC tables, …). They may have the same latent issue whenever a row grows taller
  than its buttons, but nobody reported it there and changing them is outside what was agreed. The
  helper's comment will warn the next user (below). No change to column widths, wrapping, wording, or
  the phone card layout.
- **Anti-goals:** changing the markup the acceptance suite relies on (table names, roles, buttons'
  accessible names), or anything about the buttons themselves (order, `aria-label`, gating by `can*`).

## Constraints

- `make lint-styles`: no physical properties, no `.mat-*` selectors, tokens only.
- The phone layout (`_stacked-table.scss`) must look exactly as today: the actions cell stays the
  card's footer, buttons pushed to the end, under its divider.
- The page's markup contract (header comment of `customer-account-page.ts`, `frontend/CLAUDE.md`'s
  finance area 4) is unchanged. The suite finds buttons by role and name, never by `.cell-actions`.
- jsdom has no layout, so the visual result can only be proven in a real browser (the a11y
  Playwright suite).

## Approaches

1. **Wrap the buttons in the two tables (chosen).** Leave the `<td mat-cell>` a plain table cell and
   move `class="cell-actions"` onto a `<div>` inside it that holds the buttons. The cell then
   stretches with its row, so its border lines up, and the table cell's default `vertical-align:
   middle` centres the wrapper. The wrapper keeps the flex end-alignment. On a phone the `<td>`
   still has no `data-label`, so it stays the card's block footer with its divider, and the wrapper
   still pushes the buttons to the end. Trade-off: it is a fix on one page while the helper stays as
   it is elsewhere. It is the smallest change, scoped exactly to what was agreed.
2. **Change the global helper.** Make `.cell-actions` safe on a `<td>`, for example `td.cell-actions
   { display: table-cell }` with the flex moved onto a child, or a new rule that keeps cells as table
   cells. This touches every table in the app. It changes the alignment of about thirty pages' action
   columns, including `/boms`, whose pinned no-wrap actions are fitted to a 1280px window (issue
   #131/#135), and pulls the whole acceptance suite into scope. That is too broad for an agreed fix
   to one page.
3. **Page-local CSS override on the `<td>`.** In `customer-account-page.scss`, give the cell
   `display: table-cell` again and lay the buttons out another way (inline-flex children, `float`…).
   This fights the global helper from a component stylesheet. The page's own styles do reach the
   table, since it is written in the page's template, but the specificity contest with
   `.cell-actions` is brittle, and the phone override in `_stacked-table.scss` would have to be
   re-checked against it. Rejected: approach 1 gets the same
   result with no override.

## Technical decisions

- **Approach 1, in both tables with actions:** «دریافت‌ها» (`actions` column) and «تسویه‌های فعال»
  (`actions` column). «تعهدات قطعی» and «سابقه» have no actions column and are untouched. Reason: the
  agreement names both tables, and the settlements table has the same structure, so a long
  settlement text would break its lines the same way.
- **The wrapper is a `<div class="cell-actions">`** directly inside the `<td mat-cell>`. The `<td>`
  keeps no class of its own. Reason: this reuses the design system's helper unchanged, with no new
  class or token.
- **No page stylesheet change is needed.** The UA default `vertical-align: middle` on table cells
  centres the wrapper. If Material's cell style is found to override it, add `vertical-align:
  middle` on a page class on the `<td>` (a logical, token-free property) rather than a `.mat-*`
  selector.
- **Document the pitfall at the helper.** Extend the comment above `.cell-actions` in `_layout.scss`
  to say: put it on a wrapper inside the cell when the row can grow taller than its buttons, because
  on a `<td>` `display: flex` stops it being a table cell and its border no longer spans the row. Add
  one line to `frontend/CLAUDE.md`'s finance area 4 page bullet saying the account page's row actions
  sit in such a wrapper. Reason: the next page that hits this finds the cause, without a global
  change now.
- **Tests:**
  - A unit spec in `customer-account-page.spec.ts` pins the structure: in both tables the
    actions `<td>` does not carry `.cell-actions`, and its buttons sit in a `.cell-actions` element
    inside it. It cannot prove layout, but it guards against a revert.
  - A Playwright check in `frontend/a11y/accessibility.spec.ts`, using the existing stubs
    (`SAMPLE_CUSTOMER_ACCOUNT`, whose third receipt is set aside, lost in Nosa and flagged
    `receipt-mismatch`, so its «شرح» and «هشدار» are long), proves the layout. At 1280×720 on
    `ACCOUNT_ROUTE`, for every body row of both tables, each `td`'s bottom edge equals the row's bottom
    edge (within 1px), and the actions wrapper's vertical centre is within 2px of the row's centre.
    It must fail before the fix. If at 1280 no stubbed row wraps, use a narrower desktop viewport such
    as 1024×720, which still gives the sheet more than 40rem, so it stays a table. If even that does
    not wrap, lengthen that receipt's text in a test-local stub rather than the shared one.
- **No Gherkin change.** No business rule changes, and the agreed card has no scenario items. The
  acceptance suite is unaffected: no role, name or table label moves.

## Decided by the technical person

None.

## Left to the builder

- Whether Material's cell styles need the explicit `vertical-align: middle` (see above). Decide it
  by looking at the rendered page.
- The exact viewport width for the Playwright check, as long as it is a desktop table (over 40rem of
  sheet) and the check fails before the fix.
- A look at the page at 1280px and at 375px in the browser before calling it done
  (`frontend/CLAUDE.md`: "Look at a new page at 375px").
