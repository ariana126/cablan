# Desktop: the top bar and the side menu stay in place

Plan: [implementation plan](../plans/2026-12-21-desktop-fixed-top-bar-and-menu.md)

## Intent

The app's forms and lists have grown long. On a computer, the app bar and the drawer scroll away
with the page, so going to another page or logging out from the bottom of a long form means
scrolling back to the top first. A computer screen has room to spare, so both should simply stay on
screen while only the page between them scrolls.

A separate task from the same conversation (`phone-top-bar-returns-on-scroll-up`) handles narrow
screens: there the bar tucks away on the way down and returns on a pull up. This task touches wide
screens only and works with or without it.

## Agreed behaviour (from the card)

- On a computer, the top bar («کابلان», the breadcrumb, the account button) and the side menu stay
  in place. Only the page between them scrolls.
- If the side menu is taller than the screen (several groups open), the menu scrolls on its own.
- «بازگشت به بالا» stays as it is and keeps working.
- From the bottom of a long page, a menu entry opens another page and the account menu logs out.

## Today

- [app-shell.ts](../../../frontend/src/app/ui/app-shell/app-shell.ts) renders `mat-toolbar` as the
  first row of its host's grid, above `mat-sidenav-container`. Vertically the **document** scrolls:
  [app-shell.scss](../../../frontend/src/app/ui/app-shell/app-shell.scss) grows the shell with its
  page, and `mat-sidenav-content` clips without scrolling (see
  [_pinned-actions.scss](../../../frontend/src/styles/_pinned-actions.scss)). So the toolbar
  scrolls away.
- At 60rem and wider (`WIDE` in `app-shell.ts`) the drawer is pinned (`mode="side"`, 15rem). Material
  positions a drawer absolutely inside `mat-sidenav-container`, from its top to its bottom. The
  container is as tall as the page, so the drawer is page-tall and its entries scroll away with the
  page. A long menu therefore never scrolls on its own today: it just makes the page taller.
- The toolbar is 56px tall and opaque (`mat.toolbar-overrides` in
  [_overrides.scss](../../../frontend/src/styles/_overrides.scss)).
- [back-to-top.ts](../../../frontend/src/app/ui/back-to-top/back-to-top.ts) is a fixed bar along the
  bottom, full width, `z-index: 1`, inside `mat-sidenav-content`. Its button sits at the end edge
  (left), away from the drawer. The drawer is drawn over the bar's start-side part, as its own spec
  says.
- `_a11y.scss` keeps `scroll-padding-block-end` for the bottom bar. There is no
  `scroll-padding-block-start`.

## Goals, non-goals, anti-goals

Goals: the behaviour above on every signed-in page at 60rem and wider, with no work per page.

Non-goals:

- narrow screens (the phone task's business);
- changing what the bar or the drawer holds, the drawer's width, or the toggle that closes it;
- making `mat-sidenav-content` the scroller.

Anti-goals:

- a control the visitor scrolls or tabs to that ends up hidden under the bar;
- a drawer whose last entries can't be reached;
- a shift of the page under a fixed bar (content jumping by 56px).

## Approaches

1. **Sticky toolbar and fixed pinned drawer, the document still scrolling (chosen).** On wide
   screens `mat-toolbar` becomes `position: sticky` at the top. It stays in its grid row, so nothing
   reflows. The pinned `mat-sidenav` becomes `position: fixed`, from the bar's lower edge to the
   screen's bottom, and scrolls on its own through Material's inner container. Only CSS changes. The
   document stays the scroller, so the back-to-top bar, `scrollerOf` and every page's assumptions
   hold.
2. **Make the shell a viewport-tall frame and let `mat-sidenav-content` scroll.** This is Material's
   own model: drawer and bar stay put by construction. But it moves the scroller for every page.
   `_pinned-actions.scss` relies on the document scrolling, and so do the back-to-top listener's
   assumptions, `page-scroll.ts`, the products page's scroll restore, `scroll-padding` on `html` and
   the acceptance suite's scrolling. That is broad and risky for a layout tweak.
3. **Fixed toolbar plus a spacer.** It behaves the same as sticky, but needs an extra element and a
   second height to keep in step. Sticky works here because no ancestor of the toolbar clips (the
   toolbar is outside `mat-sidenav-container`).

The stakeholder agreed the behaviour. The choice between these is technical.

## Design

All in CSS, under `@media (width >= 60rem)`, the same breakpoint as `WIDE`, so the rules apply
exactly when the drawer is pinned:

- **`mat-toolbar`** (`app-shell.scss`): `position: sticky; inset-block-start: 0; z-index: 2`.
  `z-index: 2` lifts it above `mat-sidenav-container`'s stacking context, where every page's content
  lives. CDK overlays (dialogs, menus, snackbars) stay above it.
- **`mat-sidenav`** (`app-shell.scss`; at this width it is the side-mode drawer, never
  `drawer--over`): `position: fixed; inset-block: var(--cablan-app-bar-height) 0`. The drawer hangs
  from the bar and ends at the screen's bottom. Material's inner container (`height: 100%`,
  `overflow: auto`) makes a menu taller than that scroll on its own. Material still measures the
  drawer's width for the content's start margin, so the page keeps its place beside it. Closing it
  with the menu button still slides it out (a transform on the drawer itself).
- **`html`** (`_a11y.scss`): `scroll-padding-block-start: var(--cablan-app-bar-height)`. The bar now
  always covers the top 56px of the screen. A control scrolled into view (Tab backwards, a focused
  error, a fragment, `scrollIntoView`) then lands below it, not under it. If the phone task has
  already added the same rule for narrow screens, the two collapse into one rule for every width.
- **A token for the bar's height:** `--cablan-app-bar-height: 56px` in `_tokens.scss`, read by
  `_overrides.scss`'s `standard-height`. The phone task introduces the same token. Whichever task
  lands second finds it already there and only uses it.

The back-to-top bar is unchanged. It is fixed along the bottom, full width. The drawer, now ending
at the screen's bottom, is drawn over the bar's start-side part, as it already was wherever the two
met. The button at the end edge stays clear of it.

## Technical decisions

- **Sticky bar, fixed drawer, document scroll kept (approach 1):** the smallest change that gives the
  behaviour. It is pure CSS and leaves every page's scrolling as it is.
- **Breakpoint `width >= 60rem`:** this is exactly when `AppShell` pins the drawer (`WIDE`), so the
  fixed rule never meets the floating drawer, which the phone task owns.
- **Drawer from the bar's edge to the bottom (`inset-block`), not a computed height:** the drawer
  then has no gap and no overlap with the bar, and it follows window resizes for free.
- **`scroll-padding-block-start`:** it keeps the "nothing hidden under the bar" anti-goal for
  keyboard and scripted scrolling without per-page work.
- **Shared token with the phone task:** one source for the 56px that the toolbar override, the
  drawer offset and the scroll padding all need.
- **No TypeScript change:** nothing here depends on state, so no unit test applies. The behaviour is
  proved in the browser gate
  ([accessibility.spec.ts](../../../frontend/a11y/accessibility.spec.ts)), as the back-to-top layout
  was.
- **No Gherkin:** this is how the app is navigated, and no business rule changes.

There are no API, data, permission or dependency changes.

## Risks

- **Material's drawer CSS was read from memory, not from the installed package.** If
  `mat-sidenav-container` creates a containing block for fixed descendants (a `transform`, `filter`
  or `contain` on it), the fixed drawer would be placed against the container. The browser test
  catches this. The fallback is `position: sticky` on the drawer's inner container with the same
  offsets, which keeps the menu in view inside the page-tall drawer. That is a scoped change to this
  task.
- **The acceptance suite runs at 1280×720**, so every scenario now meets a bar over the top 56px of
  the screen. Playwright scrolls targets into view and retries when one is covered, and the scroll
  padding keeps targets clear. The shell is shared code, so the full suite runs.
- **`/boms` fitting a 1280px window with the drawer open** (issue #131) depends on the drawer's
  width, which doesn't change. The existing a11y check keeps guarding it.

## Verification

At 1280×720, signed in as System Admin, on a page several screens long (the daily PM list with 30
equipment, the a11y spec's existing stub):

- Scrolled to the end, `mat-toolbar`'s box top is 0, and the account button is hit at its own centre.
- The drawer's navigation «بخش های سامانه» starts at the bar's lower edge (56px) and lies inside the
  viewport. A menu link clicked from there opens its page.
- At 1280×480, with every category open, the drawer's inner container scrolls (its `scrollHeight`
  exceeds its `clientHeight`). Scrolling it moves the menu while the document's scroll position stays
  as it was. The last entry can be brought into view.
- «بازگشت به بالا» appears, is hit at its own centre, and brings the page to the top.
- axe passes in both colour schemes, scrolled to the end.
- At 375×812 nothing in this task applies (the phone layout is the phone task's).

## Left to the builder

Test names and helper extraction in the a11y spec, as long as the checks above are made.

## Decided by the technical person

None.
