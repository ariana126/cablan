# Phone: the top bar steps aside on the way down and comes back on a small pull up

Plan: [implementation plan](../plans/2026-12-21-phone-top-bar-returns-on-scroll-up.md)

## Intent

The app's forms and lists have grown long. On a phone, someone at the bottom of a long form has to
scroll all the way back up to open the menu, see where they are (the breadcrumb) or reach their
account (log out). The stakeholder wants the app bar to come with them. A phone screen is small, so
the bar must not take room all the time: it steps aside while the visitor scrolls down and comes back
as soon as they pull the page up a little, wherever they are on the page.

A separate task from the same conversation (`desktop-fixed-top-bar-and-menu`) keeps the bar and the
drawer fixed on wide screens. This task touches narrow screens only and works without it.

## Agreed behaviour (from the card)

- On a phone, while the page is scrolled **down**, the top bar (menu button, «کابلان», the
  breadcrumb, the account button) moves out of view, so the whole screen is the form.
- Wherever the visitor is on the page, a **small pull up** brings the bar back **at once**.
- At the **top** of the page the bar is always shown.
- The bottom bars, «بازگشت به بالا» and a page's pinned main action such as «اسکن QR تجهیز», stay as
  they are. The top bar never lies on them.
- Brought back, the bar works: the menu button opens the menu and the account button opens the
  account menu, without going back to the top.

## Today

- [app-shell.ts](../../../frontend/src/app/ui/app-shell/app-shell.ts) renders `mat-toolbar` as the
  first row of its host's grid (`auto 1fr`), above `mat-sidenav-container`. Vertically it is the
  **document** that scrolls (`app-shell.scss` grows the shell with its page; `mat-sidenav-content`
  clips without scrolling, as [_pinned-actions.scss](../../../frontend/src/styles/_pinned-actions.scss)
  explains), so the toolbar scrolls away with the page.
- Below 60rem (`WIDE` in `app-shell.ts`) the drawer floats (`mode="over"`, class `drawer--over`).
  Material positions a drawer absolutely inside `mat-sidenav-container`, from its top to its bottom.
  That container is as tall as the page, so the drawer's entries start at the **top of the page**.
  Opened from a scrolled position, its entries would be off screen. Nobody has hit this yet, because
  the menu button could only be reached at the top. Once the bar comes back mid-page, it would.
- The toolbar is 56px tall (`mat.toolbar-overrides` `standard-height: 56px` in
  [_overrides.scss](../../../frontend/src/styles/_overrides.scss)) and opaque
  (`--mat-sys-surface-container-lowest`).
- [back-to-top.ts](../../../frontend/src/app/ui/back-to-top/back-to-top.ts) and the pinned bars sit
  on the bottom edge (`position: fixed`, `z-index: 1`, inside `mat-sidenav-content`).
- `_a11y.scss` keeps `scroll-padding-block-end` for the bottom bars. There is no
  `scroll-padding-block-start`.

## Goals, non-goals, anti-goals

Goals: the behaviour above on every signed-in page below 60rem, with no work per page.

Non-goals:

- wide screens (the desktop task's business);
- changing what the bar holds, or the bottom bars;
- dialogs, which have their own scrolling and sit over everything;
- remembering whether the bar was shown across pages.

Anti-goals:

- a bar that comes back and then opens a menu the visitor can't see (the drawer problem above);
- a bar that covers a control the visitor has just tabbed to, or that jitters in and out on a tiny
  movement of the finger;
- a bar that is unreachable for keyboard or screen-reader users while it is out of view.

## Approaches

1. **Sticky toolbar that slides out of view on the way down (chosen).** On narrow screens the
   toolbar becomes `position: sticky` at the top of the document. A class added by `AppShell` slides
   it up by its own height (`transform`) while the visitor scrolls down. Removing the class slides it
   back. It stays in its grid row, so nothing reflows and the page doesn't jump when it moves. It
   stays in the DOM and in the tab order.
2. **Fixed toolbar plus a spacer.** The same effect with `position: fixed` and a 56px spacer
   standing in for it. This needs one more element and a second height to keep in step. Sticky
   gives the same result for less, because no ancestor of the toolbar clips. The toolbar is outside
   `mat-sidenav-container`, which is what defeats sticky for anything inside a page.
3. **Always-visible toolbar on phones.** This is simplest, but the stakeholder rejected it: it takes
   56px of a small screen all the time, on top of up to 128px of bottom bars.

The stakeholder chose the behaviour in the chat. Choosing between 1 and 2 is technical.

## Design

### When the bar is out of view

A small pure class, `TopBarReveal` (`frontend/src/app/ui/app-shell/top-bar-reveal.ts`), decides from
successive readings of the document's scroll position. Each reading is `{ top, max }`: `top` is
`document.documentElement.scrollTop`, and `max` is `scrollHeight - clientHeight`.

1. `top` is first clamped to `[0, max]`. iOS rubber-banding past either end then reads as standing
   still, not as a pull up at the bottom of the page.
2. At or above the bar's own height (`top <= 56`), the bar is **shown**.
3. While shown, it remembers the highest point reached. Once the page has gone **8px or more below**
   that point, the bar is **tucked away**.
4. While tucked, it remembers the lowest point reached. Once the page has come **8px or more above**
   that point, the bar is **shown** again.

8px is a deliberately small step. "A small pull up brings it back at once" means a few pixels of
real movement, not jitter. `reset()` shows the bar and starts over.

### Wiring in `AppShell`

- A passive, **non-capturing** `scroll` listener on `document`. An element's scroll event doesn't
  bubble, so this hears only the document's own scrolling, not a table scrolled sideways or a dialog.
  `resize` is listened to as well. Both are removed on destroy.
- `NavigationEnd` calls `reset()`: a new page starts with the bar shown.
- `toolbarTucked = computed(() => !isWide() && tucked() && !drawerOpen() && !accountMenuOpen())`:
  - Never on a wide screen.
  - Never while the floating drawer is open. Scrolling the page behind its scrim must not take away
    the bar that holds «بستن منو», and the drawer hangs from the bar's lower edge (below).
  - Never while the account menu is open. Its overlay is anchored to the account button.
    `accountMenuOpen` follows the trigger's `menuOpened` / `menuClosed`.
- The toolbar gets `[class.toolbar--tucked]="toolbarTucked()"`.

### Styles (`app-shell.scss`, inside the existing `width <= 59.99rem` media query)

- `mat-toolbar`: `position: sticky; inset-block-start: 0; z-index: 2`, and
  `transition: transform var(--cablan-duration-fast) var(--cablan-ease)`. `_reset.scss` zeroes the
  duration under reduced motion, so the bar then jumps instead of sliding. `z-index: 2` puts it above
  `mat-sidenav-container`, whose stacking context holds everything in the page. Dialogs, menus and
  snackbars still sit above it in the CDK overlay.
- `mat-toolbar.toolbar--tucked:not(:focus-within)`: `transform: translateY(-100%)`. A keyboard user
  who tabs into the bar while it is tucked brings it into view. It is never `hidden`, `inert` or
  `aria-hidden`, so screen readers and the keyboard always reach it.
- `mat-sidenav.drawer--over`: `position: fixed; inset-block: var(--cablan-app-bar-height) 0`. The
  floating drawer then hangs from the bar's lower edge and fills the rest of the screen, wherever the
  page is scrolled. It still scrolls on its own: Material gives the drawer `overflow-y: auto`. The
  bar is always shown while the drawer is open (above), so the edge is where the bar is. The scrim
  stays as Material draws it.
- On `html` (global, in `_a11y.scss`, same media query): `scroll-padding-block-start:
  var(--cablan-app-bar-height)`. A control scrolled into view while moving up (Tab backwards, a
  focused error) is then left below the bar that the upward scroll brings back.

### A token for the bar's height

`--cablan-app-bar-height: 56px` goes in `_tokens.scss`, beside the page widths. It is a component
dimension, not a spacing step. `_overrides.scss`'s `standard-height` then reads it. The styles above
use it, so the drawer's offset and the scroll padding can't drift from the bar. `TopBarReveal` needs
the number in TypeScript as well (`APP_BAR_HEIGHT_PX = 56`), with a comment naming the token.

## Technical decisions

- **Sticky, not fixed:** no spacer, no reflow, one height. Sticky works here because no ancestor of
  the toolbar clips.
- **`transform` for the slide:** it doesn't move layout, so the page under it never jumps, and it
  animates cheaply.
- **Document scrolling only:** that is what scrolls vertically in this app. If `mat-sidenav-content`
  ever scrolled instead, the toolbar would already stay on screen, above it.
- **8px hysteresis both ways, decided in a pure class:** this gives "at once" without flicker, and
  the behaviour is testable without a browser.
- **Shown while the drawer or account menu is open, and while focus is inside the bar:** what has
  been opened from the bar keeps its anchor, and the keyboard is never left behind.
- **Narrow screens only (below 60rem, the drawer's own breakpoint):** tablets in portrait count as
  narrow too, consistently with the floating drawer. Wide screens belong to the desktop task. The two
  rules don't overlap.
- **Fixed floating drawer:** without it the menu button would work but open a menu out of view. This
  is a necessary part of the agreed "the menu button works".
- **No Gherkin:** this is how the app is navigated, and no business rule changes. Like
  back-to-top, the layout is checked in the browser gate
  ([accessibility.spec.ts](../../../frontend/a11y/accessibility.spec.ts)) and the logic in unit tests.

There are no API, data, permission or dependency changes.

## Risks

- **Material's drawer CSS was read from memory, not from the installed package.** If
  `mat-sidenav-container` turns out to create a containing block for fixed descendants (a `transform`,
  `filter` or `contain` on it), the fixed drawer would be placed against the container instead. The
  browser test below catches that. The fallback is to keep the drawer absolute and give it
  `inset-block-start` equal to the document's scroll position whenever it opens. That would be a
  scoped change to this task.
- **Acceptance scenarios at phone width** (`UseAPhoneScreen`) that scroll and then click the account
  button or the menu: Playwright scrolls a target into view and retries while it animates, and the
  scroll padding keeps targets clear of the bar. The shell is shared, so the full acceptance suite
  runs.
- A list that shrinks under the visitor (a filter) clamps the scroll position upward, which brings
  the bar back. That is harmless and is accepted.

## Verification

At 375×812, signed in, on a page several screens long (the daily PM list with 30 equipment, the
a11y spec's existing long-list stub):

- At the top the toolbar is in view.
- Scrolled down by more than its height, it is out of view (its box ends at or above the viewport's
  top).
- Scrolled up by 20px from there, it is back in view, and «گشودن منو» is hit at its own centre.
- Pressed, the drawer's navigation «بخش های سامانه» lies inside the viewport, starting at the bar's
  lower edge.
- Scrolled to the end, «اسکن QR تجهیز» and «بازگشت به بالا» are still hit at their own centres, as
  today.
- axe passes in both colour schemes with the bar brought back mid-page.
- At 1280×720 nothing changes: the toolbar scrolls away as today (until the desktop task).

## Left to the builder

Exact names of private members and test helpers, and whether `TopBarReveal` is a class or a pair of
functions, as long as the behaviour and thresholds above hold.

## Decided by the technical person

None.
