# A label beside a number or code that titles a phone card — design

Task: `phone-card-title-labels`. Plan: [2026-12-20-phone-card-title-labels plan](../plans/2026-12-20-phone-card-title-labels.md).

## Intent and why

The shared phone cards ([phone-list-cards design](2026-12-20-phone-list-cards-design.md)) make a
row's first labelled cell the card's bold title and hide its label, because the first column is
usually a name that speaks for itself. When that first column is a number or a code, such as an
order number, an MI code or a material code, a phone shows a bare bold figure, and nobody can tell
what it is. On a desktop the column header names it. The stakeholder asked for the name back,
beside the number, only where the title is a number, code, date or time.

## What was agreed (the stakeholder's card, restated)

On a phone, in lists whose card title is a number or a code, the column's name appears small and
muted beside the figure, and the figure stays bold. Example: «شماره سفارش  ORD-5001». These lists
get it:

- «سفارشات» and the daily BOMs: «شماره سفارش»;
- the standard BOMs and the MIs: «کد MI»;
- materials: the material code;
- pro-formas: the pro-forma number;
- any other list whose first line is a number, a code, a date or a time.

The name is always the desktop column header. Lists whose title is a name keep their cards as they
are: products, equipment, components, users and the like. The desktop doesn't change.

How the stakeholder will check it, on a phone:

- «سفارشات»: each card's top line shows «شماره سفارش» small and muted beside the bold number.
- «آنالیزهای استاندارد» and «مواد اولیه»: «کد MI» and the code's name beside the figure.
- «محصولات»: the card still shows only the product name in bold.
- On a desktop the same pages are still tables.

## Goals, non-goals, anti-goals

- **Goals:** an opt-in "labelled title" for stacked tables, turned on for every table whose first
  column is an identifier number or code, a date or a time.
- **Non-goals:**
  - reordering columns;
  - changing which column is the title;
  - changing labels on the other card lines;
  - the 40rem threshold;
  - anything on a desktop.
- **Anti-goals:**
  - a label on name-titled cards;
  - any DOM change beyond a class on a `<table>`;
  - a label a screen reader would read twice. The `::before` keeps its empty alternative text.

## Constraints

- All the card styling lives in
  [`_stacked-table.scss`](../../../frontend/src/styles/_stacked-table.scss), inside
  `@container stacked-table (width < 40rem)`.
- The title rule today is `.stacked-table tbody td:first-child[data-label]`. It hides its
  `::before` with `content: none`. The directive (`ui/stacked-table/stacked-table.ts`) copies
  every header's text onto its cells as `data-label`, so the name is already in the DOM.
- `make lint-styles`:
  - tokens only;
  - BEM class names;
  - no `.mat-*` selectors, so Material's `mat-column-*` classes can't be the hook;
  - logical properties only.
- Material's tables are written in each feature's template, so a class on the `<table>` is the one
  hook that is ours, cheap, and visible in the markup.

## Approaches considered

1. **An opt-in class on the table, `table--labelled-title` (chosen).** A table whose first column
   is a number, code, date or time carries the class. Inside the container query,
   `.stacked-table table.table--labelled-title tbody td:first-child[data-label]` brings back its
   `::before`, small and muted, and lays the cell out as one wrapping row: label, then the bold
   value. It is explicit per table, needs one class edit per list, and has no runtime logic. The
   phone-list-cards spec already named a per-table marker as the follow-up for this case.
2. **Decide automatically in the directive**, for example "the first column's cells hold mostly
   digits". This is fragile: product names hold digits («کابل 2.5»), codes hold letters
   («MI-100»), dates are Persian digits. It is also invisible in the template. Rejected.
3. **Show the label on every card title.** This contradicts the agreement: name-titled cards stay
   as they are. Rejected.

## Design

### The style (`_stacked-table.scss`, inside the existing container query)

- `.stacked-table table.table--labelled-title tbody td:first-child[data-label]`:
  - `display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--cablan-space-2);`
  - The cell is still semibold, from the title rule, and keeps its `padding-block-end`.
- The same cell's `::before`:
  - `content: attr(data-label); content: attr(data-label) / '';` The fallback comes first, as in
    the general label rule.
  - `font: var(--cablan-meta)` (small) and `color: var(--mat-sys-on-surface-variant)` (muted),
    with `font-weight: normal` so it doesn't inherit the title's semibold.
- These selectors carry the table element and the class, so they outrank the generic title rule
  that sets `content: none`.
- Update the file's header comment: a table whose title is a number, code, date or time opts in
  with `table--labelled-title`, and its title then shows its column name beside the value.

### Which tables carry the class

Add `class="table--labelled-title"` to the `<table mat-table>` (merged with any class it already
has) wherever the first **displayed** column is an identifier number or code, a date or a time.
Known from the phone-list-cards inventory:

- `/orders` (`orderNumber`, «شماره سفارش»);
- `/boms`, the daily BOMs (`orderNumber`);
- `/standard-boms` (`miCode`, «کد MI»);
- the MIs page (`miCode`);
- `/materials` (`code`);
- the pro-formas list (`number`);
- the QC visits sheet (time);
- import previews whose first column is a row number;
- a product's MI tab, its standard-BOM history table (`registeredAt`, a date).

The builder inventories every stacked table, both in an `app-data-sheet` and in an
`appStackedTable` wrapper, by its first displayed column (the header-row columns array, not
template order), and classifies each one:

- **Opt in:** identifier number or code, date, time.
- **Leave:** a person's or a thing's name, or an activity or equipment name. For example products
  (`fullName`), equipment, components, users, QC and PM activities, the PM schedule and follow-up
  (`equipment`), and the audit log (`actorName`).

Every opted-in table and every borderline call goes in the report.

Text sketch at 375px:

```
┌──────────────────────────┐
│ شماره سفارش  ORD-5001     │  ← label small/muted, number bold, one line (wraps if long)
│                          │
│ محصول                    │
│ کابل افشان ۲.۵             │
│ ...                      │
└──────────────────────────┘
```

## Technical decisions

- **A table class, not a directive input.** `appStackedTable` sits on the data sheet's body, not on
  each table, and some sheets hold several tables. The class sits where the column choice is made.
- **The label beside the value, not above it.** That is what was agreed («کنار عدد»). One wrapping
  flex line keeps a long code inside the card.
- **`--cablan-meta` and `on-surface-variant`** for the label. This is the small muted style the app
  already uses for secondary text (the orders hint). No new token.
- **Screen readers unchanged.** The `::before` keeps `/ ''`, and the header still names the column.
- **Tests:** browser checks in `frontend/a11y/accessibility.spec.ts`'s phone block (jsdom has no
  layout or pseudo-element content). They update the existing card test, which asserts `none` on
  `/orders`: the "no label" check moves to `/products`, and `/orders` now expects the label.
  - `/orders`: the first cell's `::before` content includes «شماره سفارش» and is lighter than the
    title, and the bold number is in the same line box (its top within a few px of the cell's top).
  - `/products`: the title's `::before` is still `none`.
  - Desktop: the `/orders` header row is still visible.

  Unit tests assert the class on the opted-in tables where a spec already renders them.
- **Acceptance scope.** Shared styles mean the full suite. No locators change.
- **Docs follow the code.** `frontend/CLAUDE.md` "Phones" ("Tables fold into cards") and the
  `cablan-design-system` skill's "Tables on a phone" bullet both say when to add
  `table--labelled-title`.

## Decided by the technical person

None.

## Left to the builder

- The exact inventory and classification beyond the known list, reported as above.
- Whether the label needs `white-space: nowrap`, so «شماره سفارش» never breaks mid-name while the
  value wraps. Judge at 375px.
