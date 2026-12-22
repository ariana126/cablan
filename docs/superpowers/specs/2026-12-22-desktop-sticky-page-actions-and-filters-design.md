# Desktop: a list's bar and the page's actions stay in reach while scrolling

Plan: [implementation plan](../plans/2026-12-22-desktop-sticky-page-actions-and-filters.md)

## Intent

On a computer, the app bar and the drawer already stay put
([desktop-fixed-top-bar-and-menu](2026-12-21-desktop-fixed-top-bar-and-menu-design.md)). The page
does not. On a long list like `/boms` («آنالیز های روزانه»), `/standard-boms` or `/orders`, someone at
the bottom of the table can't see the page's own buttons («افزودن آنالیز روزانه», «خروجی اکسل»,
«تعریف سفارش») or the table's search and filters. To do anything they must first scroll back to the
top. The stakeholder named those three pages and asked for the same behaviour on every page of the
app that has a table.

## Agreed behaviour (from the card)

- On a computer, once the visitor scrolls down, a band stays right under the app bar. It holds:
  - the table's title and result count;
  - the table's search and filter buttons;
  - the page's own buttons, the ones next to the page title.
- At the top of the page everything is as it is today. The band stays put only once the visitor
  has scrolled down.
- This applies to every page that has a table.
- `/boms`' date range row («از تاریخ ثبت», «تا تاریخ ثبت», «اعمال بازه») is **not** in the band. It
  stays at the top of the page.
- On a page with several tables one after another, each table's band stays put while that table is
  on screen.
- On a phone nothing changes. «بازگشت به بالا» works as today.

## Today

- Every list is an `app-data-sheet`
  ([data-sheet.ts](../../../frontend/src/app/ui/data-sheet/data-sheet.ts)). Its `.data-sheet__bar`
  holds the `h2` title, the `role="status"` count, `[sheetSearch]`, `[sheetFilters]` and
  `[sheetActions]`. `[sheetChips]` comes under the bar, then the body, then `[sheetFooter]`. The
  section is `overflow: hidden`, so the frame's corners clip.
- A page's own buttons are projected into `app-page-header`'s `.page-header__actions`
  ([page-header.ts](../../../frontend/src/app/ui/page-header/page-header.ts)). Most pages project
  the buttons directly. `/orders` and `/qc-inspection` project one `.pinned-actions__bar` wrapper,
  which is fixed to a phone's bottom edge below 40rem of column
  ([_pinned-actions.scss](../../../frontend/src/styles/_pinned-actions.scss)).
- `/boms`' date range is a `.filter-bar` between the header and the data sheet, outside both. So
  it is outside the band by construction.
- Vertically the **document** scrolls. `mat-sidenav-container` and `mat-sidenav-content` clip
  without scrolling, which defeats `position: sticky` for anything inside a page (see
  `_pinned-actions.scss`'s comment and [frontend/CLAUDE.md](../../../frontend/CLAUDE.md), "Phones").
  Data sheets inside a `mat-tab` (an equipment's folder, the product profile) also sit in Material's
  tab body, which clips too.
- The app bar is `position: sticky`, 56px tall (`--cablan-app-bar-height`, `APP_BAR_HEIGHT_PX` in
  [top-bar-reveal.ts](../../../frontend/src/app/ui/app-shell/top-bar-reveal.ts)), and on wide
  screens it never tucks. `html` carries `scroll-padding-block-start: var(--cablan-app-bar-height)`.
- "Computer" in this app means the shell's `WIDE` breakpoint, `(min-width: 60rem)`, at which the
  drawer is pinned ([app-shell.ts](../../../frontend/src/app/ui/app-shell/app-shell.ts)).

## Goals, non-goals, anti-goals

Goals:

- The behaviour above for every `app-data-sheet` in a routed page (inside `main`), at 60rem and
  wider, with no work per page.
- The page's header actions ride in the band of whichever sheet's bar is stuck.

Non-goals:

- Phones and anything below 60rem.
- `[sheetChips]` (the active-filter strip), the progress bar and the table's column headers. None of
  them is in the agreed band.
- Data sheets inside dialogs. A dialog scrolls on its own, and the app bar does not cover it.
- A page with header actions but no data sheet (nothing to stick to).
- Changing what any bar holds, its wording, or the page header at the top.

Anti-goals:

- Two copies of a button. One button is one element: the acceptance suite's role-and-name locators,
  dialogs' focus restore and screen readers must keep seeing exactly one.
- A jump of the page when the band sticks or unsticks.
- A control reached by Tab or scrolled into view that ends up hidden under the band.
- The band covering the drawer, a dialog, a menu or the app bar.

## Approaches

1. **CSS `position: sticky` on the sheet bar.** This is native, and "each table's bar while its table
   is on screen" comes for free, because a sticky element stays inside its section. But it needs every
   clipping ancestor turned into `overflow: clip`:
   - the data sheet (ours);
   - `mat-sidenav-container` and `mat-sidenav-content` (element selectors, allowed);
   - Material's tab body wrappers, which are reachable only through `.mat-mdc-*` selectors. Those
     are banned by the design-system gate.

   It also can't bring the page header's actions into the band, because they live in another element
   that scrolls away. So it is either incomplete on tabbed pages or it weakens the gate, and it
   solves only half the band.
2. **A second, duplicated toolbar** that appears under the app bar and holds copies of the
   buttons and filters. It is simple to place, but it breaks the "one button, one element" anti-goal.
   Locators would find two «افزودن آنالیز روزانه», focus restore would go to the hidden one, and every
   page would have to declare its band.
3. **A measured "stuck" state with `position: fixed` (chosen).** A root service reads each
   registered sheet's geometry on scroll and resize, and decides which sheet's bar (at most one) is
   past the app bar while its sheet is still on screen.
   - That sheet's bar becomes `position: fixed` under the app bar, at the sheet's own inline position
     and width.
   - The sheet keeps the bar's former height as padding, so nothing below moves.
   - The page header's actions element becomes fixed too, at the band's inline end, and the bar
     reserves room for it.

   The cost is a little TypeScript and measuring. In exchange:
   - fixed elements are not clipped by `overflow` ancestors, so tabs and the shell need no changes;
   - every control stays one element in its own DOM place, so reading order, focus and locators are
     untouched;
   - the header's actions can join the band.

   This is the same "fixed, not sticky" reasoning the phone's pinned actions already use.

## Design

### `ListBarStickiness` (new, `ui/list-bar-stickiness/`, `providedIn: 'root'`)

It keeps the registry and does the reading. The decision itself is a pure function, so it can be
unit-tested:

- `registerSheet(handle)` / `unregister`: a handle is `{ section: HTMLElement, bar: HTMLElement }`
  from a `DataSheet` in `main` (`host.closest('main')`; sheets in a dialog's overlay never register).
- `registerActions(element)` / `unregister`: the `.page-header__actions` element of the routed
  page's `PageHeader`, registered only when it has element children (an empty slot is ignored).
- **Reading.** Readings are taken on a passive, non-capturing document `scroll` listener, on
  `resize`, and on a `ResizeObserver` over the registered sections, each throttled to one
  `requestAnimationFrame`.
  - The section observer catches the drawer being opened or closed and sheets growing as rows load.
  - Each reading collects, per sheet, its section's `getBoundingClientRect()`. It also collects the
    bar's natural height, measured while the bar is not stuck and kept from that moment.
  - Readings run only while `(min-width: 60rem)` matches, through `BreakpointObserver`, the same
    query as `WIDE`. Below it the state is "nothing stuck".
- **Decision, `stuckSheetIndex(readings, appBarHeight)`** (pure, in its own file). A sheet is stuck
  when its section's top is above the app bar's lower edge (`top < appBarHeight`) **and** its
  section's bottom is below `appBarHeight + barHeight`, so the band never hangs below its own table.
  Sheets don't overlap vertically, so at most one qualifies. If two ever did, the lower one wins
  (the one the visitor reached last).
- **Output signals:**
  - `stuck()`: the stuck handle (or `null`), with its `{ inlineStart, inlineSize }` in viewport
    pixels;
  - `actionsSize()`: the registered actions' `{ inlineSize, blockSize }`, read by a `ResizeObserver`;
  - `bandHeight()`: the stuck bar's actual rendered height, or 0.
- **Scroll padding.** While something is stuck, the service sets
  `--cablan-stuck-band-height: <bandHeight>px` on `document.documentElement`. It removes the
  variable otherwise. `_a11y.scss`'s `scroll-padding-block-start` becomes
  `calc(var(--cablan-app-bar-height) + var(--cablan-stuck-band-height, 0px))`, so Tab, a focused
  error and `scrollIntoView` land below the band.

### `DataSheet`

- At creation it registers with the service if it sits in `main`, and unregisters on destroy.
- While it is the stuck one, it sets these on its host (bindings, no `.mat-*`):
  - **class `data-sheet--bar-stuck`;**
  - **`--data-sheet-stuck-inline-start` and `--data-sheet-stuck-inline-size`:** the section's measured
    position and width;
  - **`--data-sheet-bar-room`:** the natural bar height;
  - **`--data-sheet-actions-room`:** `actionsSize().inlineSize` plus `--cablan-space-2`, or 0 when no
    page actions are registered.
- In `data-sheet.scss`, under `:host(.data-sheet--bar-stuck)`:
  - **`.data-sheet`** gets `padding-block-start: var(--data-sheet-bar-room)`. The space the bar
    left stays, so no jump.
  - **`.data-sheet__bar`** gets these:
    - `position: fixed; inset-block-start: var(--cablan-app-bar-height)`;
    - `inset-inline-start` and `inline-size` from the variables, with
      `padding-inline-end: calc(var(--cablan-space-4) + var(--data-sheet-actions-room))`;
    - `z-index: 1`, the pinned bars' level, inside `mat-sidenav-container`'s stacking context, so it
      stays under the app bar, the drawer's backdrop and every overlay;
    - `background-color: var(--mat-sys-surface-container-lowest)`, the sheet's own tone. The
      existing bottom hairline separates it from the rows, and there is no shadow, like the rest of
      the chrome.

  Inline offsets are written as logical properties fed from physical `getBoundingClientRect()`
  values. `inset-inline-start` is `right` in RTL, so the service converts:
  `inlineStart = viewportWidth - rect.right` under `dir="rtl"`. It takes the direction from the
  CDK's `Directionality`, not from a hard-coded value.
- The `ResizeObserver` notices when the band's own height changes while it is stuck (wrapping
  differently with room reserved for the actions). The service then updates `bandHeight()`. The
  placeholder stays the natural height: that is what left the flow.

### `PageHeader`

- It registers its `.page-header__actions` element (via `viewChild`) when it is in `main` and has
  element children, and unregisters on destroy.
- While `stuck()` is set and actions are registered, it carries class `page-header--actions-raised`
  and these variables:
  - **`--page-header-raised-inline-end`:** the stuck section's inline end in viewport pixels, plus
    `--cablan-space-4`, the bar's own padding.
  - **`--page-header-room`:** the header's height, measured just before raising. The header gets
    `min-block-size: var(--page-header-room)`, so the actions leaving its flow (they may have
    wrapped onto a line of their own) never changes the height of something above the viewport.
- In `page-header.scss`, under `:host(.page-header--actions-raised)`, `.page-header__actions` gets:
  - `position: fixed; z-index: 1`, after the bar in DOM order, so it paints over it;
  - `inset-block-start: calc(var(--cablan-app-bar-height) + var(--cablan-space-3))`, the bar's
    block padding, so it lines up with the band's first line;
  - `inset-inline-end: var(--page-header-raised-inline-end)`.

  The buttons keep their own look: filled stays filled, outlined stays outlined.
- `/orders`' and `/qc-inspection`'s `.pinned-actions__bar` sits inside `.page-header__actions` and
  is only fixed below 40rem of column. That never happens at 60rem and wider (a 60rem viewport less
  the 15rem drawer and `.page`'s padding leaves more than 40rem). So the two never fight. The service
  still refuses to raise actions while the media query doesn't match.

### What stays the same

- Unstuck (top of the page, a short list, a phone), nothing renders differently. No class and no
  variable is set.
- The DOM order, every accessible name, the `role="status"` count and the region names stay.
- `app-back-to-top` is unchanged. The band is at the top of the screen and the back-to-top bar at
  the bottom.
- Dialogs opened from a raised button restore focus to that same element. It is still in view
  under the app bar, so the focus restore causes no scroll (the scroll padding includes the band).

## Technical decisions

- **Approach 3, measured stuck state with `position: fixed`:** it is the only one that brings the
  header actions into the band with one element per control, and it works inside tabs without
  touching Material's internals or weakening the design-system gate.
- **Only sheets in `main`:** dialogs scroll on their own and are not under the app bar. Checking
  `closest('main')` at creation is cheap and needs no per-page opt-in.
- **Breakpoint `(min-width: 60rem)`, the `WIDE` query:** "computer" has meant exactly this since
  issue #173. Below it the phone's tucking app bar would leave a band floating under an empty strip.
- **A pure `stuckSheetIndex` function:** the one decision worth unit-testing, kept away from the DOM.
- **The placeholder is the natural bar height, while the band's live height drives the scroll
  padding:** the first prevents the jump, and the second keeps focused controls clear of what
  actually covers them.
- **The header's height is held while its actions are raised:** this stops browser scroll anchoring
  from nudging the page when something above the viewport shrinks.
- **Band tone `surface-container-lowest` with the existing hairline, no shadow:** this is the
  sheet's own bar, unchanged, and the design system separates chrome by tone and hairline.
- **`/boms`' date range is excluded by construction:** it is a `.filter-bar` outside the data sheet,
  so it needs no special case.
- **Chips are not in the band:** the agreed band names only title, count, search, filters and the
  page's buttons. Keeping it short matters on a 720px laptop, since `/boms`' eight filter buttons
  already wrap the band to two lines.
- **No Gherkin:** this is how pages are navigated. No business rule changes.

There are no API, data, permission or dependency changes.

## Risks

- **A containing block above a sheet.** A `transform`, `filter`, `contain` or `will-change` above a
  sheet would place its fixed bar against that ancestor, not the viewport. Material's tab body may
  set a `transform` on its content during or after the slide animation. `mat-sidenav-content` is
  known to be clean, since the pinned actions and back-to-top bars are fixed inside it.
  - **Mitigation:** the browser gate checks a tabbed page (`/pm-plans/e1`, «سابقه PM», scrolled).
  - **Fallback**, scoped to this task: after fixing the bar, the service compares its rect with
    the intended one and offsets the variables by the difference, which is the containing block's
    offset.
- **The acceptance suite runs at 1280×720.** A stuck band can cover a row the suite clicks.
  - Playwright scrolls targets into view and retries when one is covered, and the scroll padding now
    includes the band.
  - The shell's change touched every page the same way and the suite held, but the full suite must
    run.
- **The row-click pattern on `/orders` and the finance lists** stretches a button's hit area over
  the row. The band is above the rows in paint order, so a click on the band never reaches a row.
- **Performance.** One rect read per registered sheet per animation frame while scrolling is a
  handful of reads (the busiest page, a pro-forma, has five sheets). The style writes happen only
  when the stuck sheet or a size changes, not on every frame.

## Verification

- **Unit (Vitest):**
  - `stuckSheetIndex` covers these cases:
    - nothing scrolled;
    - the first sheet's top just past the app bar;
    - the sheet's bottom closer than one bar height to the app bar (not stuck);
    - two sheets, the second reached;
    - an empty list.
  - The `DataSheet` spec covers: a sheet outside `main` never registers; the stuck class is set and
    cleared from the service's signal.
  - The `PageHeader` spec covers: actions are raised only while a sheet is stuck and only when the
    slot has children.
- **Browser gate** ([accessibility.spec.ts](../../../frontend/a11y/accessibility.spec.ts)):
  - **`/boms` at 1280×720 with a list several screens long**, scrolled to the end:
    - the bar's box top is 56;
    - «فهرست آنالیزها», «شماره سفارش» (a filter button), «خروجی اکسل» and «افزودن آنالیز روزانه» are
      each hit at their own centre;
    - «افزودن آنالیز روزانه» opens its dialog;
    - «اعمال بازه» is not in view;
    - axe passes in both colour schemes.
  - **The same at the top of the page:** every one of those elements has the same box as before the
    change (no band, no shift).
  - **`/orders`**, scrolled: «جست‌وجوی سفارش» and «تعریف سفارش» are hit at their own centre.
  - **`/finance/customer-accounts/<code>` (four sheets)**, scrolled into the second sheet: its bar,
    not the first sheet's, is at 56.
  - **`/pm-plans/e1`, «سابقه PM» tab**, scrolled: the bar is at 56 and aligned with its sheet. This
    is the containing-block check.
  - **Tab backwards from a row under the band:** the focused control's top is at or below the band's
    bottom.
  - **At 375×812, scrolled:** no element carries `data-sheet--bar-stuck` or
    `page-header--actions-raised`, and the bar's position is `static`.

## Left to the builder

- File and test names, the exact shape of the handle and the signals, and helper extraction in the
  a11y spec, as long as the checks above are made.
- Whether the throttle is `requestAnimationFrame` or `afterNextRender`-based, as long as it runs at
  most once per frame.

## Decided by the technical person

None.
