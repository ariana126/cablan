# QC scan button always within reach — design

Implementation plan: [the plan](../plans/2026-12-19-qc-scan-button-always-reachable.md).

## Intent

QC inspectors record in-production QC activities only after scanning the equipment's QR
([the scan-only design](2026-11-24-qc-scan-only-recording-design.md)). They do it on a phone, on
the shop floor. On `/qc-inspection` («بازرسی حین تولید») the «اسکن QR تجهیز» button sits in the
page header, above the list of every equipment and its activities. Once the inspector scrolls a
little, the button is off-screen, and they have to scroll back to the top to scan. The stakeholder
wants scanning to be always at hand, so nobody has to look for it.

This task is the QC half of the request. The same treatment for the PM daily list is part of the
separate task `pm-scan-only-recording`. It is useful on its own and does not depend on that task.

## Goals

- On a phone held upright (~360–390px), the «اسکن QR تجهیز» button on `/qc-inspection` stays in
  view however far the inspector scrolls down the equipment list. It sits pinned at the bottom of
  the screen.
- The QC inspector's home shortcut «اسکن QR تجهیز» keeps opening `/qc-inspection` with the camera
  already open (`?scan=true`, issue #130). This is today's behaviour. It is now written down as a
  scenario so it cannot regress.

## Non-goals

- No change to any role's home page. Management and the Factory Manager get **no** scan shortcut:
  the stakeholder said scanning is not part of their daily work. Their shortcut lists stay exactly
  as `role-based-home-page.feature` has them.
- No «اسکن دستگاه بعدی» (scan the next equipment) button in the recording dialog. It was offered
  and the stakeholder declined it for now.
- No change to scanning itself, the scan dialog, the recording dialog, or the backend.
- The PM daily list is out of scope (task `pm-scan-only-recording`).

## Anti-goals

- Two «اسکن QR تجهیز» buttons on the page at once, one for desktop and one for phones. Locators,
  screen readers and the scan dialog's focus restore all expect exactly one.
- A pinned button that covers the last equipment's card, so its activities can't be read.
- A desktop layout that changes for no reason. On wide screens the header button is already in view
  at the top, and the list is short enough relative to the screen.

## Constraints

- One button, one accessible name: the acceptance suite finds it by
  `By.role('button', { name: 'اسکن QR تجهیز', exact: true })` (`screenplay/ui/qc-inspection-page.ts`).
  `QcInspectionPage.startScan()` hands focus back to it (`restoreFocus`) when the dialogs close.
- The app's scroll container is `mat-sidenav-content`, not the document
  ([frontend CLAUDE.md](../../../frontend/CLAUDE.md), "Phones"). Anything "pinned" must stay pinned
  while *that* element scrolls.
- RTL and logical properties only (`make lint-styles` bans `left`/`right`/`bottom` etc.: use
  `inset-block-end`, `inset-inline`).
- 48px minimum touch target. Respect the phone's bottom safe area
  (`env(safe-area-inset-bottom)`), since the app is installable (`mobile-web-app-capable`).
- Both colour schemes. The frontend's a11y audit grades `/qc-inspection` at phone width (375×812):
  the pinned bar must pass contrast and must not cause sideways scroll.

## Approaches

1. **Pin the existing header button at phone widths (chosen).** The page keeps its single button in
   `app-page-header`'s actions slot. Below the phone breakpoint, CSS on `QcInspectionPage` lifts that
   actions container out of the header flow: `position: sticky` at the bottom of the scroller (or
   `position: fixed` against the viewport if sticky can't reach the bottom from inside the
   header — see Technical decisions), full width, on a surface background with the safe-area
   padding. The page gets matching bottom padding so the last card scrolls clear of the bar. Same
   DOM, same name, same focus restore, desktop untouched.
   *Trade-off:* the CSS has to escape the header's containing block, which needs care. Nothing else
   changes.
2. **A second, phone-only floating action button** (an extended FAB at the bottom), hiding the
   header button on phones. *Trade-off:* simple CSS, but two buttons with the same name in the
   DOM. Hiding one with `display: none` keeps the locator unambiguous only when the CSS is right at
   every width. It also doubles the focus-restore target. Rejected (anti-goal).
3. **Make the whole page header sticky at the top.** *Trade-off:* the title and description eat a
   large share of a phone screen on every scroll, and the stakeholder's picture was a button fixed at
   the bottom, where the thumb is. Rejected.

## Technical decisions

- **One button, moved by CSS only.** Approach 1. No template duplication. If escaping the header
  needs a DOM move, move the button *out of* the header into a wrapper that is a direct child of
  the `.page` column, placed **after** the data sheet, and keep it in the header visually on desktop
  through layout (e.g. grid areas/`order`). Either way there is exactly one `<button>` with the
  accessible name «اسکن QR تجهیز», and `#scanButton` still points at it.
- **Sticky first, fixed as fallback.** `position: sticky; inset-block-end: 0` works only if the
  sticky element's containing block spans the list, so it can't stay inside the header's own box.
  With the wrapper after the data sheet inside `.page`, sticky-bottom pins it to the bottom of
  `mat-sidenav-content` while the list scrolls under it, and lets it settle at the page end when the
  list is short. Use `fixed` only if a transformed ancestor or the shell's layout defeats sticky.
  In that case also add the bottom padding to the page, so the last card is never covered.
- **Breakpoint.** Pin below the same width at which data sheets fold into cards (40rem of
  container, `appStackedTable`). Use a container query on the page column where possible, so the
  drawer's width is taken into account. At or above it, the button stays in the header as today.
- **Look.** Filled button, full width of the page column, on a `--mat-sys-surface` bar with a top
  divider or elevation token, and padding `--cablan-space-*`. No colour is nudged by eye. The bar
  carries no other control.
- **Home shortcut: no code change.** `/qc-inspection?scan=true` already starts the scan on arrival
  and drops the parameter (issue #130). The new scenario only documents it. If it fails, that is a
  regression to fix, not a new feature.
- **Phone in the acceptance suite.** «… با گوشی وارد سیستم شده باشد» logs the persona in and sets
  their Playwright page to 375×812 (`page.setViewportSize`), the width the a11y audit uses. "In view"
  means the button's bounding box lies inside the viewport, **and** the element at its centre
  (`document.elementFromPoint`) is the button or inside it. This catches a button that is "visible"
  per CSS but scrolled away or covered.
- **Scrolling to the end** scrolls the last equipment section on the page (the last data-sheet row)
  into view. If the list is paginated, that is the last row of the page shown. The scroller is
  `mat-sidenav-content`, so scrolling the window does nothing.
- **Thirty equipment** are seeded through the API (passive Given), each in service with at least
  one QC activity assigned, so the list is several screens long at 375×812.

## Decided by the technical person

None.

## What is left to the builder

- The exact CSS (sticky versus fixed, container versus media query), as long as the decisions above
  hold and the a11y audit stays green at both widths and in both schemes.
- Whether the a11y audit gets a scrolled-to-the-end state of `/qc-inspection` at 375×812. Add one if
  it is cheap: it grades the pinned bar.

## Scenarios

Planned in [recording-qc-execution.feature](../../../acceptance-tests/specs/quality-control/recording-qc-execution.feature)
and [role-based-home-page.feature](../../../acceptance-tests/specs/home/role-based-home-page.feature),
tagged `@planned @task-qc-scan-button-always-reachable`.

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/quality-control/recording-qc-execution.feature | rule | "دکمه اسکن QR تجهیز همیشه در دید است" | new | - | - |
| acceptance-tests/specs/home/role-based-home-page.feature | rule | "میانبر اسکن QR تجهیز کنترل کیفیت، اسکن را مستقیماً آغاز می کند" | new | - | - |
