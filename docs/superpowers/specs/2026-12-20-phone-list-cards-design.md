# Readable cards for every list on a phone — design

Task: `phone-list-cards`. Plan: [2026-12-20-phone-list-cards plan](../plans/2026-12-20-phone-list-cards.md).

## Intent and why

Every Cablan user also works from a phone. On a phone, the lists are hard to read. Since issue #41,
every table in a data sheet folds into one block per row below 40rem of container width
(`appStackedTable`, [`_stacked-table.scss`](../../../frontend/src/styles/_stacked-table.scss)). Each
cell becomes a «label | value» line on a `2fr / 3fr` grid. That gives three problems:

- every line has the same weight, so nothing says *which* order, product or user the block is;
- the labels take about 40% of the phone's width, and the values wrap over several lines in the
  narrow track beside them;
- rows are separated only by a hairline, so in a long list the reader loses track of where one row
  ends and the next begins.

The layout is shared by every list: orders, daily and standard BOMs, products, equipment, users,
materials, the dashboards' sheets, and the rest. Fixing it once improves all of them. The
stakeholder agreed to this as the first of a series. Per-page problems, such as the order details
dialog, come later as their own tasks.

## What was agreed (the stakeholder's card, restated)

On a phone, each row of every list becomes a card of its own, with a frame and space before the next
card:

1. The card's first line, in bold, is what identifies the row, for example the order number or the
   product name.
2. The rest of the row comes under it: a small label on top and the value under it, across the
   card's full width. Long names no longer wrap in a narrow column.
3. The row's buttons, such as «جزئیات» and the overflow menu, sit at the bottom of the card.
4. Sorting stays available on a phone, as it is today.
5. Nothing changes on a desktop.
6. No business rule changes. Only how lists look on a phone.

How the stakeholder will check it: open «سفارشات» on a phone. Each order is a separate card with
its order number in bold on top, then «محصول» across the full width, then «تعداد کد MI». Open one
or two other lists, such as «آنالیز های روزانه» and «محصولات», and see the same. Open the same pages
on a desktop: they are still tables.

## Goals, non-goals, anti-goals

- **Goals:** the stacked layout reads as one card per row: a titled card, labels above values, a
  visible frame and gap, and actions in a footer. Every list gets this, with no per-page work.
- **Non-goals:** per-page fixes (the order details dialog, filters, page headers, dialogs' own
  layouts); a new phone breakpoint; changing which columns show on a phone; the 40rem threshold.
- **Anti-goals:** anything that changes the desktop table; anything that changes the table's DOM,
  roles, accessible names or DOM order. The acceptance suite's role and name locators and
  screen-reader table navigation depend on these. Visual reordering with CSS `order` is also out:
  it would separate visual order from reading and focus order (WCAG 1.3.2 / 2.4.3).

## Constraints

- `frontend/CLAUDE.md` "Phones" and the `cablan-design-system` skill say: tables on a phone fold
  through `appStackedTable`, CSS over the same DOM, through a **container** query. Never restructure
  a table's markup for mobile.
- `make lint-styles` allows only design-system tokens (`--mat-sys-*`, `--cablan-*`). No literal
  colour, spacing, radius or type value. No `.mat-*` selectors, no `::ng-deep`.
- Logical properties only (RTL).
- `make lint-accessibility` audits every route at 375×812 in both colour schemes, and fails on any
  sideways scroll. That is the only place the stacked layout is graded today.

## Approaches considered

1. **Restyle the shared stacked layout in CSS (chosen).** Change only `_stacked-table.scss`, inside
   the existing `@container stacked-table (width < 40rem)` block. The first cell of a row becomes
   the card's title, each other labelled cell stacks its label over its value, and each row gets a
   frame and a gap. The unlabelled actions cell is already the footer; it gets a divider. One file
   fixes every list at once. Desktop can't change, because the container query never matches there.
   DOM, roles and names stay as they are. The trade-off: the "title" is positional (the first
   column), not chosen per table.
2. **Per-table title marker.** Add an input or a class (`cardTitle` on a column) so each table names
   its title column, and only marked tables get a title. This is more precise, but it needs an edit in
   every list (about 40 tables) and it leaves unmarked tables looking unfinished. It can't title a
   column that isn't first without CSS reordering, which the anti-goals rule out. Rejected for now. It
   can be added later for a table whose first column turns out wrong.
3. **Swap the table for a `mat-card` list at a phone breakpoint.** This gives the most freedom over
   looks, but it breaks the house rule ("never swap it for a list at a breakpoint"), the acceptance
   suite's locators and screen-reader table semantics. It also doubles every list's template.
   Rejected.

The first column was checked across the app's tables. It is the row's identifier almost everywhere:
`orderNumber` (orders, daily BOMs), `miCode` (standard BOMs, MIs), `fullName` (products), `name`
(equipment, components, users, QC and PM activities), `code` (materials), `equipment` (PM schedule,
follow-up, QC sheets), `activity` (PM plans, QC checklists), `number` (proformas). The few exceptions
still read sensibly as a title: the audit log's actor, the QC visits sheet's time, an import
preview's row number. This is why the positional rule is good enough.

## Design

All of it lives in `frontend/src/styles/_stacked-table.scss`, inside the existing container query.

- **Cards.** `tbody` becomes a vertical stack with a gap (`--cablan-space-3`) and some inline
  padding, so cards don't touch the sheet's frame. Each `tbody tr` gets a 1px
  `--mat-sys-outline-variant` border on all sides and the outlined-card corner radius
  (`--mat-sys-corner-medium`, as `mat-card appearance="outlined"` uses). It also gets a surface
  background and padding (`--cablan-space-3` / `--cablan-space-4`). The per-row bottom rule and its
  `:last-child` exception go: the frame and the gap replace them.
- **Title.** In each card, the first cell that carries a `data-label` (in practice
  `tbody td:first-child[data-label]`) is the title. Its `::before` label is not shown (`content:
  none`); the label was decoration for the eye only (`/ ''`), so screen readers lose nothing. Its
  value is semibold (`--cablan-weight-semibold`) in the page's emphasised data style, and it is
  separated from the rest by a little space (`--cablan-space-2`). A first cell that holds a control,
  such as the orders list's `order-select` button or a checklist's checkbox, keeps that control. Only
  its text is emphasised.
- **Label above value.** Every other labelled cell switches from the two-track grid to one column:
  the label line (`--cablan-table-header` style, `--mat-sys-on-surface-variant`) and the value under
  it, both full width, with a small gap (`--cablan-space-1` between label and value, `--cablan-space-2`
  between cells). `.cell-end` keeps `margin-inline-start: 0`, so quantities and dates sit at the
  start, under their label.
- **Footer.** The unlabelled cell (`td:not([data-label])`, the row actions) stays the card's last
  line. It gets a top divider (`--mat-sys-outline-variant`) and padding above it. `.cell-actions`
  keeps its buttons at the end.
- **Unchanged:** the 40rem threshold; the sortable `th[aria-sort]` header that stays visible (sorting
  on a phone); the visually hidden header row; the directive's labelling; everything above 40rem,
  including `/boms`' 58rem and 64rem steps.
- **Row-wide hit areas.** `/orders` and `/products` make a whole row a click target through the first
  cell's button (issue #114). Wherever that hit area is anchored to the row (`position: relative` on
  `tr`), it must still cover the whole card. The builder verifies it on `/orders` at 375px.

Text sketch at 375px:

```
┌──────────────────────────┐
│ 1403-25                  │  ← first cell, semibold, no label
│                          │
│ محصول                    │  ← label (table-header style)
│ کابل افشان ۲.۵ میلی‌متر مشکی │  ← value, full width
│ تعداد کد MI              │
│ ۳                        │
│ ──────────────────────── │
│              [جزئیات] [⋮] │  ← unlabelled actions cell
└──────────────────────────┘
          (gap)
┌──────────────────────────┐
│ 1403-26                  │
```

## Technical decisions

- **CSS only, in the shared partial.** This follows the existing rule (CSS over the same DOM) and
  reaches every list at once. The directive (`ui/stacked-table/stacked-table.ts`) needs no new
  behaviour; only its doc comment changes.
- **Positional title (first labelled cell).** The first column is the identifier in almost every
  table (see Approaches). Reordering would break reading order. A per-table marker can come later if
  a page task finds a table where it reads wrong.
- **Hide the title's label rather than keep it.** The stakeholder asked for the identifier as the
  card's bold first line. The column name is still in the accessibility tree through the header.
- **Tokens only.** These are all existing tokens: the spacing scale, `--mat-sys-outline-variant`,
  `--mat-sys-corner-medium`, `--mat-sys-surface` (or the sheet's own surface token if that differs:
  the builder matches the data sheet's background), `--cablan-weight-semibold`, and
  `--cablan-table-header` / `--cablan-data`. No new token. If the builder finds a missing one, it
  stops and reports rather than adding a literal.
- **Graded in the browser gate.** jsdom has no layout, so the check goes in
  `frontend/a11y/accessibility.spec.ts`'s phone block. On `/orders` at 375px: the first cell's
  `::before` has no content and its text is semibold; in another cell the label's box sits above the
  value's box; consecutive rows have a positive gap and a visible border. The existing desktop audit
  of `/orders` already proves the desktop is unchanged; the plan adds a check that the header row is
  still visible at 1280px. Axe still grades contrast on every route at phone width.
- **No Gherkin change.** This is presentation; no business rule changes, and the DOM the acceptance
  suite reads is unchanged. Acceptance scope: shared frontend styles map to the full suite (as
  `make acceptance-scope` will say), and a full run is chosen.
- **Docs follow the code.** Update the "Phones" section of `frontend/CLAUDE.md`, the
  "Tables on a phone" bullet of `frontend/.claude/skills/cablan-design-system/SKILL.md`, and the
  header comments of `_stacked-table.scss` and `stacked-table.ts` so they describe titled cards with
  labels above values.

## Decided by the technical person

None.

## Left to the builder

- The exact type token for the title (semibold `--cablan-data`, or the next step up if the design
  system has one meant for a card title). Choose by eye in both schemes on a real phone width.
- Whether a cell's label and value are best laid out as `display: flex; flex-direction: column` or
  as a one-track grid. Either is fine, as long as the label comes before the value (it is a
  `::before`).
- Any table that looks wrong as a card at 375px (an import preview, a dense dialog table): note it
  in the report as a candidate for its page's own task. Don't fix it here.
