# A "back to top" button on every long page

Plan: [implementation plan](../plans/2026-12-17-back-to-top-button.md)

## Intent

The stakeholder was checking the team's work, finished at the bottom of a long page, and had to
scroll all the way back to reach the top of the app. One click should do that, on every long page.

This is one of five separate tasks from the same conversation. The others shorten particular tables
and pages. This one works without them, and also helps on pages they don't touch.

## Agreed behaviour

- Once someone has scrolled down by about one screen, «بازگشت به بالا» appears in the bottom corner.
- One click returns to the top of the page, and the button disappears.
- Searches, filters and anything opened on the page stay as they were.
- It works the same on a phone.
- It doesn't cover other buttons.
- A short page never shows it.

## Today

- [app-shell.ts](../../../frontend/src/app/ui/app-shell/app-shell.ts) wraps every page. The toolbar
  is at the top of the document and scrolls away with it.
- Either the document or `mat-sidenav-content` scrolls, whichever overflows.
  [page-scroll.ts](../../../frontend/src/app/features/products/page-scroll.ts) exists for that reason.
- Row actions are pinned to the end edge of wide tables, and paginators sit at the bottom of sheets.
  A button floating in a bottom corner would lie on top of them.

## Goals and non-goals

Goal: the behaviour above, on every page, present and future, with no work per page.

Non-goals:

- a button inside dialogs, which have their own scrolling;
- a sticky toolbar or sticky table headers;
- remembering or changing the scroll position when moving between pages;
- any change to pagination, which belongs to the other tasks.

Anti-goal: a control that can't be clicked because the new button is on top of it.

## Approaches

1. **A slim bar along the bottom edge, with the button in its end corner (chosen).** The bar is
   opaque, so page content passes out of view behind it, as it does at the edge of the screen. The
   button never sits on top of a visible control. The cost is 57px of height, only while the
   visitor is more than a screen down.
2. **A floating round button.** This is the familiar form and takes less room. But the page fills the
   whole width below about 1500px, and on every phone, so the button would lie on row actions or
   first-column links. That breaks the agreement. Moving it away from whatever is under it would make
   it jump while scrolling.
3. **Keep the toolbar always visible.** The menu would always be reachable, but the page's own top,
   with its search and filters, would still be a long scroll away. It also costs height all the time.

The choice between them was technical; the stakeholder agreed to the behaviour, which only the first
one meets in full.

## Design

A new component, `BackToTop` (`app-back-to-top`, in `frontend/src/app/ui/back-to-top/`), is rendered
once by `AppShell`, inside `mat-sidenav-content`, after the routed page.

**Appearing.** The distance scrolled is the document's `scrollTop` plus that of
`mat-sidenav-content`; only one of them is ever non-zero. The bar shows while that distance is
greater than the height of the window. It is checked on scroll, on resize and after a navigation.

**Layout.** While shown, the component has two parts:

- a 4rem spacer after the page, so that the last control on a page can always be scrolled clear of
  the bar;
- the bar, fixed to the bottom of the window, with the page's lowest surface colour, a hairline on
  top and no shadow. It holds one outlined `matButton` with the `move-up` icon and the visible text
  «بازگشت به بالا», at the end edge (the left, in Persian).

The bar spans the window's width. The drawer, pinned or floating, has a higher stacking level than
the page content and is drawn over it, as are dialogs, menus and snackbars.

While hidden, neither part is in the DOM. The content area's rows become `1fr auto`, so the empty
component takes no height and the login card still fills the screen.

**Clicking.**

1. Focus moves to the page's `<main>` without scrolling, because the button is about to disappear.
2. Both possible scrollers go to the top: smoothly, or at once when the visitor asks for reduced
   motion.
3. The bar disappears when the distance is back within one screen.

Nothing is navigated, reloaded or reset.

**Keyboard.** Both scrollers get 4rem of `scroll-padding-block-end`, so a control reached with Tab is
scrolled to above the bar and not behind it.

## Technical decisions

- **One component in the shell**, not one per page: every page gets it, including later ones.
- **A capturing, passive `scroll` listener on the document.** Scroll events of an element don't
  bubble, but they can be captured. One listener therefore hears both scrollers, and nobody has to
  work out which one is active. A sideways scroll inside a table also triggers the check, which is
  cheap and changes nothing.
- **More than one window height**, as agreed ("about one screen"). It needs no number of our own and
  fits phones and desktops alike.
- **No overlay and no high `z-index`.** Inside `mat-sidenav-content`, the bar is below the drawer, its
  backdrop and every CDK overlay without extra rules.
- **The existing `move-up` icon.** It is an upward arrow and reads the same in both directions.
- **A visible label**, not a bare arrow: it costs nothing in a bar and needs no tooltip.
- **No Gherkin.** This is how the app is navigated; no business rule changes.
- **Layout is checked in the browser gate,
  [accessibility.spec.ts](../../../frontend/a11y/accessibility.spec.ts)**, since jsdom has no layout.
  Unit tests cover the threshold, the click, focus and reduced motion.

There are no API, data, permission or dependency changes.

## Risks

- The acceptance suite sometimes tests whether an element's centre is visible. A control in the
  bottom 57px of a scrolled page is now hidden. The shell is shared code, so the full acceptance
  suite must run.
- The stacking and the two scrollers were read from the code, not seen in a browser. The plan's
  browser test and manual look confirm them.

## Verification

At 1280×720 and 375×812, on a page with a long list:

- no button at the top; it appears after more than one screen of scrolling;
- at the very bottom, the last row's action is entirely above the bar and can be clicked;
- one click brings the page to the top, the button is gone, and the search text is still there;
- focus is on `<main>`;
- the page passes axe in both colour schemes with the bar showing, and doesn't scroll sideways.

On a short page the button never appears.

## Left to the builder

Class names and the exact place of the tests, as long as the behaviour above holds.

## Decided by the technical person

None.
