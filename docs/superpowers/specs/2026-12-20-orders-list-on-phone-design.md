# The orders list on a phone — design

Task: `orders-list-on-phone`. Plan: [2026-12-20-orders-list-on-phone plan](../plans/2026-12-20-orders-list-on-phone.md).

## Intent and why

This is the second page task after the shared phone cards
([phone-list-cards design](2026-12-20-phone-list-cards-design.md)), on «سفارشات». Its sibling
[order-details-dialog-on-phone](2026-12-20-order-details-dialog-on-phone-design.md) handles the
dialog. On a phone today:

- Nothing shows that an order's card can be tapped. The whole row is the order-number button's hit
  area (issue #114, `.order-select::after` in
  [`orders-page.scss`](../../../frontend/src/app/features/orders/orders-page.scss)), but nothing
  looks tappable.
- The hint above the list says «برای مشاهده جزئیات هر سفارش روی ردیف آن کلیک کنید.». On a phone
  there is no row and no click.
- «تعریف سفارش» sits in the page header and scrolls out of view.
- The page description «هر سفارش و کدهای MI تخصیص‌یافته به آن؛ آنالیز روزانه فقط با همین کدها ثبت
  می‌شود» wraps over several lines at the top of a small screen.

## What was agreed (the stakeholder's card, restated)

On a phone:

1. Each order card shows a small arrow, so it is clear that tapping it opens the details.
2. The hint reads «برای دیدن جزئیات هر سفارش روی کارت آن بزنید.».
3. «تعریف سفارش» stays pinned at the bottom of the screen, like «اسکن QR تجهیز» on the QC page. As
   today, only Management, the Factory Manager and the System Admin see it.
4. The description shows only «هر سفارش و کدهای MI تخصیص‌یافته به آن».
5. On a desktop none of this changes.

How the stakeholder will check it, as Management on a phone:

- Every card shows the arrow, and the hint speaks of tapping a card.
- The description is one short sentence.
- Scrolled to the end of the list, «تعریف سفارش» is still at the bottom, and tapping it opens the
  form.
- A user who may not define orders sees no button.
- On a desktop the page is as before.

No business rule changes, so there is no Gherkin change.

## Goals, non-goals, anti-goals

- **Goals:** the four phone changes above, each tied to the moment the layout changes, with no
  desktop difference.
- **Non-goals:**
  - the details dialog (its own task);
  - searching by MI code (`order-search-by-mi-code`);
  - arrows or pinned buttons on other pages;
  - changing who may define orders.
- **Anti-goals:**
  - Any change to accessible names or roles. «تعریف سفارش» stays one button, found by its name, and
    focus still returns to it after a delete. The order-number button stays «جزئیات سفارش <n>»,
    with the number as its cell's only text, which the acceptance suite reads.
  - A `(click)` on the `tr`, or a second click target.
  - Any visible change above the phone layout.

## Constraints

- `make lint-styles`:
  - tokens only;
  - no `.mat-`, `.cdk-` or `::ng-deep` selector;
  - no `!important`;
  - logical properties only.
- The cards appear under `@container stacked-table (width < 40rem)`. That container is the data
  sheet's body (`app-data-sheet` puts `appStackedTable` there). The hint and the table are both
  projected into it from `orders-page.ts`, so `orders-page.scss` can query that container, as
  `boms-page.scss` already does.
- The pinned bar is the existing building block (`_pinned-actions.scss`, `frontend/CLAUDE.md`
  "Phones"):
  - `.pinned-actions` goes on the `.page` column;
  - the action goes in one `.pinned-actions__bar`, projected as `[pageHeaderActions]`;
  - below 40rem of column it is fixed at the bottom with 48px buttons, and it rises above the
    back-to-top bar.
- `PageHeader` (`ui/page-header/`) takes `description` as a single string and renders it as one
  `<p>`. It is shared by every page.
- Icons come from the app's own set (`ui/icon/icon.ts`), drawn for RTL. `next` (`M15 6l-6 6 6 6`)
  points toward the end edge, to the left, which is the Persian "go into" direction.

## Approaches considered

1. **CSS-switched presentation over the same DOM (chosen).**
   - An `aria-hidden` arrow icon sits beside the order-number button in the first cell. It shows
     only in the card layout, positioned at the card's end edge, and lets taps through to the row's
     hit area.
   - The hint holds both sentences, each shown only in its own layout.
   - «تعریف سفارش» moves into a `.pinned-actions__bar`.
   - `PageHeader` gets an optional `descriptionDetail`, the part of the description that steps
     aside on a phone.

   All of it follows the layout's own breakpoints, needs no runtime logic, and leaves names and
   roles alone.
2. **Decide in TypeScript with `BreakpointObserver`.** Swap the hint text, the description and the
   arrow's presence from a signal. It is testable in jsdom, but it duplicates in script what the
   container query already decides. It would also disagree with the cards when the drawer narrows
   the sheet, because a viewport observer can't see the sheet's width. Rejected.
3. **Draw the arrow in CSS on the row** (`tr::before`, with a mask or a background image). The
   row's `::after` is already the button's hit area, the app has no icon-font or data-URL
   precedent, and a mask image would hold literal SVG outside the icon set. Rejected. Putting the
   icon *inside* the button was also rejected. Material's button styles key on a contained
   `mat-icon` (with-icon padding), even a hidden one, so it would shift the order-number button on
   a desktop.

## Design

### The arrow on each card (`orders-page.ts`, `orders-page.scss`)

- In the `orderNumber` cell, after the `order-select` button, add
  `<mat-icon appIcon="next" class="order-chevron" />`. `mat-icon` is `aria-hidden` by default, and
  the SVG adds no text, so the cell's text stays exactly the order number.
- Outside the card layout: `.order-chevron { display: none; }`.
- In `@container stacked-table (width < 40rem)`:
  - The chevron shows, `position: absolute` against the row. `tr[mat-row]` is already
    `position: relative` for the hit area.
  - It sits at `inset-inline-end: var(--cablan-space-4)`, vertically centred
    (`inset-block-start: 50%`, `translate: 0 -50%`), in `--mat-sys-on-surface-variant`.
  - It has `pointer-events: none`, so a tap on it reaches the stretched button underneath.
  - The row gets `padding-inline-end` large enough that no value runs under the arrow
    (`calc(var(--cablan-space-4) + var(--cablan-space-6))`). Our `tr[mat-row]` selector with the
    component attribute outranks the global `.stacked-table tbody tr`.

### The hint (`orders-page.ts`, `orders-page.scss`)

`<p class="orders-hint">` holds two spans:

- `.orders-hint__pointer`: «برای مشاهده جزئیات هر سفارش روی ردیف آن کلیک کنید.», unchanged;
- `.orders-hint__touch`: «برای دیدن جزئیات هر سفارش روی کارت آن بزنید.».

The touch span is `display: none` by default. Inside the container query, the pointer span is
`display: none` and the touch span shows. `display: none` also hides each from screen readers, so
only the sentence that matches the layout is read. When the list is empty or nothing matches the
search, neither shows, as today.

### «تعریف سفارش» pinned (`orders-page.ts`)

- The page column becomes `class="page stack"` with `[class.pinned-actions]="canManage()"`. A
  reader's page then keeps no empty room at its end.
- The `@if (canManage())` block now wraps
  `<div ngProjectAs="[pageHeaderActions]" class="pinned-actions__bar">`, which holds the existing
  button unchanged: `#defineButton`, `matButton="filled"`, `[disabled]="optionsLoading()"`, the
  `add` icon. A reader gets no bar at all, so no empty fixed strip appears.
- `_pinned-actions.scss` does the rest: fixed at the bottom below 40rem of column, 48px, raised
  over the back-to-top bar, and the column keeps room after the paginator. Focus after a delete
  still goes to `defineButton()`.

### The short description (`PageHeader`, `orders-page.ts`)

- `PageHeader` gets `readonly descriptionDetail = input<string>();`, rendered inside the same `<p>`
  right after the description, with no whitespace between:
  `<span class="page-header__description-detail">{{ detail }}</span>`.
- In `page-header.scss`: `@media (width < 40rem) { .page-header__description-detail { display: none; } }`.
  A viewport query is used here because the header is not inside any layout container, and a page
  that is not `.pinned-actions` must still behave. On a desktop the column is always wider than
  40rem (the drawer sits beside the page only from 60rem up), so the two can't disagree in a way
  anyone sees.
- `/orders` passes `description="هر سفارش و کدهای MI تخصیص‌یافته به آن"` and
  `descriptionDetail="؛ آنالیز روزانه فقط با همین کدها ثبت می‌شود"`. On a desktop it reads exactly
  as today.

Text sketch at 375px, as Management:

```
سفارشات
هر سفارش و کدهای MI تخصیص‌یافته به آن
┌─ فهرست سفارشات ── ۲ نتیجه ─────┐
│ [جست‌وجوی سفارش            ]   │
│ برای دیدن جزئیات هر سفارش روی  │
│ کارت آن بزنید.                 │
│ ┌──────────────────────────┐  │
│ │ SO-9999                  │  │
│ │ محصول                  ‹ │  │  ← arrow at the end edge, centred
│ │ محصول نمونه               │  │
│ │ تعداد کد MI               │  │
│ │ ۱                        │  │
│ └──────────────────────────┘  │
└───────────────────────────────┘
├───────────────────────────────┤
│        [ + تعریف سفارش ]       │  ← fixed, 48px
└───────────────────────────────┘
```

## Technical decisions

- **The arrow is a sibling of the button, not inside it, and lets taps through.** This keeps the
  button's desktop padding and its name, and the row's single hit area keeps working.
- **Both hint sentences live in the DOM, switched by the cards' own container query.** The wording
  then matches what is on screen, cards or table, even in a narrow desktop window or with the
  drawer open.
- **A reusable `descriptionDetail` on `PageHeader`, switched by a viewport query.** Other pages can
  use the same "secondary part steps aside on a phone" behaviour. The input is optional, so other
  pages don't change.
- **`pinned-actions` only for writers.** It avoids an empty fixed bar and the reserved space at the
  end of the list for those who can't define orders.
- **Tests:**
  - jsdom unit tests: the DOM structure. Both hint spans are present. Each first cell has an
    `aria-hidden` `mat-icon.order-chevron` and its text is still the number. The bar and the
    `pinned-actions` column are present for writers and absent for a reader. `PageHeader` renders
    `descriptionDetail` in the description paragraph.
  - Browser checks in `frontend/a11y/accessibility.spec.ts` for the layout, at 375px and at the
    desktop default. The route audits keep grading contrast and sideways scroll in both schemes.
- **Acceptance scope.** `features/orders` and the shared `ui/page-header`. Run
  `make acceptance-scope`, likely `all`, and choose a full run. No locator changes: «تعریف سفارش»
  is still one button by that name, in the header's DOM.
- **Docs follow the code.** In `frontend/CLAUDE.md`, update:
  - the `/orders` bullet (hint, arrow, pinned «تعریف سفارش» for writers);
  - "Phones" (the pinned-actions bullet names `/orders` too, and a line on `descriptionDetail`);
  - the browser-gate list.

  The `cablan-design-system` skill gets a line on the page header's `descriptionDetail` if it
  describes the page header.

## Decided by the technical person

None.

## Left to the builder

- The arrow's exact size (Material's default icon size, or 20px through the icon's own sizing) and
  the row's end padding. Judge by eye at 375px in both schemes, using tokens only.
- If Material's table row or the button's stacking hides the arrow under the hit area or clips it,
  fix it with `z-index` on our own `.order-chevron` class, keeping `pointer-events: none`.
