# The order details dialog, readable and easy on a phone — design

Task: `order-details-dialog-on-phone`. Plan: [2026-12-20-order-details-dialog-on-phone plan](../plans/2026-12-20-order-details-dialog-on-phone.md).

## Intent and why

This is the first page task after the shared phone cards
([phone-list-cards design](2026-12-20-phone-list-cards-design.md)), and it starts with the
«سفارشات» page. On a phone, `OrderDetailsDialog` («جزئیات سفارش <n>») has three problems:

- It takes only about four fifths of the screen. Material's default `MatDialogConfig.maxWidth` is
  `80vw`, and nothing in the app overrides it (no `MAT_DIALOG_DEFAULT_OPTIONS`). At 375px that leaves
  about 300px, and less after the dialog's padding.
- «کدهای MI» puts each code beside its product in a two-track subgrid with a `--cablan-space-6` gap
  ([`order-details-dialog.scss`](../../../frontend/src/app/features/orders/order-details-dialog.scss)).
  In that narrow track, long product names wrap over several lines.
- The footer («افزودن کد MI», «ویرایش», «حذف») wraps unevenly into two rows. «حذف» is pushed to the
  far end by `margin-inline-start: auto` and lands wherever the wrap puts it, so it is easy to hit
  by mistake. The buttons are Material's 40px default, small for a thumb.

## What was agreed (the stakeholder's card, restated)

On a phone:

1. The order details dialog fills the whole screen. Its close button stays at the top.
2. In «کدهای MI», each product name sits under its code and reads across the full width.
3. «افزودن کد MI» and «ویرایش» share one row. «حذف» has its own row under them.
4. Every button is a comfortable size for a finger.
5. The reason «این سفارش در … آنالیز روزانه ثبت شده است…» stays above the buttons, as today.
6. On a desktop, the dialog stays as it is today.

How the stakeholder will check it: on a phone, open «سفارشات» and tap an order with several MI
codes. The dialog fills the screen, each product name is under its code at full width, «افزودن کد
MI» and «ویرایش» are in one row, and «حذف» is alone under them. On a desktop the same dialog looks
as before.

No business rule changes, so there is no Gherkin change.

## Goals, non-goals, anti-goals

- **Goals:** a full-screen details dialog below the phone breakpoint, with a pinned head, a
  scrolling code list, a footer pinned to the bottom, codes stacked over products, and a two-row
  footer of 48px buttons.
- **Non-goals:** the action dialogs the details open (`OrderFormDialog`, `AddOrderMiCodeDialog`,
  `ConfirmDeleteOrderDialog`), other dialogs in the app, the orders list itself (its own task,
  `orders-list-on-phone`), and searching by MI code (its own task, `order-search-by-mi-code`).
- **Anti-goals:**
  - Any visible change on a desktop.
  - Any change to the dialog's DOM order, roles or accessible names. The acceptance suite finds
    the dialog by its name «جزئیات سفارش <n>» and the buttons by their text.
  - Visual reordering with CSS `order`. The DOM is already add, edit, delete, which is the agreed
    visual order.
  - Any change to the "one dialog at a time" flow, the focus restore, or the in-use rule
    (`disabledInteractive` with `aria-describedby` pointing at the reason).

## Constraints

- `make lint-styles`: tokens only (`--mat-sys-*`, `--cablan-*`). No `!important`. No selector
  containing `.mat-` or `.cdk-`. No `::ng-deep`. Logical properties only.
- Material puts `MatDialogConfig.maxWidth` on the overlay pane as an **inline style**. CSS can't
  beat it without `!important`, which is banned, so the dialog has to be opened with a different
  `maxWidth`.
- The overlay sits outside the app's layout containers, so a container query can't see it. The
  breakpoint has to be a viewport media query: `(width < 40rem)`, the same 40rem the cards use, and
  the same form `bom-dashboard-page.scss` and `daily-bom-card.scss` already use.
- Material 3 caps a dialog's container at 560px (`container-max-width`) and rounds its corners
  (`container-shape`). `.dialog--wide` in `_overrides.scss` shows the sanctioned way to change
  those: `mat.dialog-overrides(...)` scoped to a class given as `panelClass`.
- `make lint-accessibility` already audits `/orders` with the details open at 375×812 in both
  schemes, and fails on any sideways scroll. jsdom has no layout, so the new layout checks go in
  that browser gate.

## Approaches considered

1. **A reusable "full screen on a phone" panel class, plus phone rules in the dialog's own
   stylesheet (chosen).** `orders-page.ts` opens the details with
   `panelClass: 'dialog--full-on-phone'` and `maxWidth: '100vw'`. A new global rule for that class,
   in a viewport media query, sizes the pane to the whole screen and drops the M3 width cap and the
   corner radius through `mat.dialog-overrides`. The dialog's stylesheet then has a phone block of
   its own: host and content stretch to the height, the codes stack, and the footer becomes two
   rows of 48px buttons. Desktop is unchanged: the media query never matches there, and `100vw`
   instead of `80vw` makes no difference once the window is wider than the M3 cap of 560px ÷ 0.8 =
   700px. The class can be reused by later page tasks.
2. **Open the dialog with a different config on phones** (`BreakpointObserver` deciding `width`,
   `height` and `maxWidth` when it opens). It works without new global CSS, but it adds runtime
   logic and a CDK dependency to the page. It also doesn't follow a rotation or a resize while the
   dialog is open, and it still needs CSS for the corner radius and the M3 cap. Rejected.
3. **Use a bottom sheet (`MatBottomSheet`) on phones.** This is a different component with its own
   semantics (no `mat-dialog-title`, so no dialog name from the head). It would break the
   acceptance suite's `getByRole('dialog', { name })` and double the template. Rejected.

## Design

### Opening the dialog (`orders-page.ts`, `showDetails`)

Add `panelClass: 'dialog--full-on-phone'` and `maxWidth: '100vw'` to the existing config. Keep
`restoreFocus: false` and everything else.

### The panel class (global, `frontend/src/styles/_dialog.scss`)

Inside `@media (width < 40rem)`, `.dialog--full-on-phone`, the overlay pane, which carries our own
class:

- `inline-size: 100vw; block-size: 100dvh;` The pane fills the visual viewport, and `dvh` follows
  mobile browser chrome.
- `@include mat.dialog-overrides((container-max-width: 100%, container-min-width: 0,
  container-shape: 0))`. The surface may span the pane and has square corners, as a full-screen
  surface should. Add `@use '@angular/material' as mat;` to the partial. If the M3 key names differ
  in Material 21, use the ones `_overrides.scss`'s `.dialog--wide` proves.

Outside the media query the class does nothing.

### The dialog's own phone block (`order-details-dialog.scss`)

Inside `@media (width < 40rem)`:

- **Fill the height.** `:host` takes `inline-size: 100%`, `block-size: 100%`, and becomes a flex
  column. The head keeps its natural height. `.order-details` (the content) gets `flex: 1 1 auto`,
  `max-block-size: none` to lift Material's default content height cap, and stays the one scroller.
  It is already `tabindex="0"` so a keyboard can scroll it. The footer sits at the bottom. The
  builder checks how Material's surface and component host lay out in Material 21 and makes the
  chain stretch, using only our own elements and classes, never `.mat-*`.
- **Codes over products.** `.order-codes` becomes one column. Each `li` is a flex column with
  `gap: var(--cablan-space-1)`: the code (semibold, as today), then the product
  (`--mat-sys-on-surface-variant`, `overflow-wrap: anywhere`, full width). The row padding and the
  hairline between rows stay.
- **The reason** (`.order-details__reason`) stays where it is, at the end of the content and so
  just above the footer. It is unchanged.
- **Footer.** `.order-details__actions` becomes a two-column grid (`grid-template-columns: 1fr 1fr`,
  `gap: var(--cablan-space-2)`). «افزودن کد MI» and «ویرایش» take a column each. «حذف»
  (`.order-details__delete`) spans both columns on its own row (`grid-column: 1 / -1`), with
  `margin-inline-start: 0` replacing the desktop `auto`. Its text-button look (danger colour) stays.
  Add `padding-block-end: calc(var(--cablan-space-4) + env(safe-area-inset-bottom))` so the last
  row clears the home indicator.
- **48px targets.** On the footer, use `mat.button-overrides` with `outlined-container-height` and
  `text-container-height` set to `var(--cablan-space-12)`, as `_pinned-actions.scss` does.

Text sketch at 375px (RTL; a System Admin, all three actions open):

```
┌───────────────────────────────┐
│ جزئیات سفارش ORD-5002     [✕] │  ← head, fixed
│                               │
│ کدهای MI                      │
│ 1234                          │  ← code, semibold
│ محصول نمونه                    │  ← product, full width
│ ───────────────────────────── │
│ 5678                          │
│ محصول دوم                      │
│                               │  ← list scrolls if long
│                               │
├───────────────────────────────┤
│ [ + افزودن کد MI ] [ ✎ ویرایش ]│  ← 48px, equal halves
│ [          🗑 حذف            ] │  ← own row, full width
└───────────────────────────────┘
```

On a desktop, nothing changes: 34rem wide, codes beside products, footer as today.

## Technical decisions

- **Open with `maxWidth: '100vw'`.** Material writes `maxWidth` inline on the pane, and
  `!important` is banned. `100vw` is the only change that can't show on a desktop: above a 700px
  window the M3 560px cap binds first, and the host's 34rem binds before that.
- **A viewport media query, not a container query.** The overlay sits outside every
  `container-type` element. The threshold is 40rem, the same as the phone cards.
- **A generic class name, `dialog--full-on-phone`, beside `.dialog--wide`.** Later page tasks can
  reuse it. Only the order details use it now. Its sizing lives in `_dialog.scss` (dialog anatomy),
  with the `mat.dialog-overrides` call in the same rule.
- **DOM unchanged.** Only CSS and two config keys change, so roles, names and focus order stay. The
  layout follows the DOM order, so no CSS `order` is needed.
- **48px through `mat.button-overrides` with `--cablan-space-12`.** This is the pinned bar's way,
  and it needs no new token.
- **Tests.** A unit test asserts the open config (`panelClass`, `maxWidth`, `restoreFocus: false`).
  Browser checks in `frontend/a11y/accessibility.spec.ts`:
  - phone, on `ORD-5002` (two codes): the dialog surface spans the viewport, the head's close
    button is visible at the top, each product's box starts below its code's box and is as wide as
    the list, «افزودن کد MI» and «ویرایش» share a top edge, «حذف» sits below them, and all three
    are at least 48px tall;
  - desktop: the dialog is still about 34rem wide, and a code and its product share a row.

  The existing phone audit of the open dialog (axe and no sideways scroll, both schemes) stays.
- **Acceptance scope.** The change touches `features/orders` and the shared `_dialog.scss`. Run
  `make acceptance-scope`. Shared styles likely mean the full suite, and a full run is chosen. No
  locator changes.
- **Docs follow the code.** Update `frontend/CLAUDE.md`: the `OrderDetailsDialog` bullet, a line
  in "Phones" about `dialog--full-on-phone`, and the browser-gate list. Update the dialog bullet of
  the `cablan-design-system` skill if it describes dialog widths.

## Decided by the technical person

None.

## Left to the builder

- How exactly to make Material 21's surface and component host stretch to the pane's height
  without `.mat-*` selectors: our own `:host` and classes, flex or grid. If it can't be done
  without reaching into Material's classes, stop and report.
- Whether the head needs any phone padding change to look right edge to edge. Judge by eye at
  375px in both schemes, using tokens only.
