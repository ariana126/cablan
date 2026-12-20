# The order details dialog on a phone — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Below 40rem of viewport, `/orders`' «جزئیات سفارش <n>» dialog fills the screen. Each MI
code's product sits under the code at full width. «افزودن کد MI» and «ویرایش» share a row, «حذف»
has its own row under them, and all three are 48px tall. The desktop is unchanged.

**Architecture:** `orders-page.ts` opens the dialog with `panelClass: 'dialog--full-on-phone'` and
`maxWidth: '100vw'`. A new global rule in `_dialog.scss`, inside `@media (width < 40rem)`, sizes
that pane to the viewport and lifts the M3 dialog cap and radius with `mat.dialog-overrides`. The
dialog's own stylesheet gets a phone block for its height, the code list and the footer. The DOM
doesn't change.

**Tech Stack:** Angular 21, Angular Material 21 (M3), SCSS, Vitest + jsdom (unit), Playwright
(`frontend/a11y/`).

**Spec:** `docs/superpowers/specs/2026-12-20-order-details-dialog-on-phone-design.md`. Read it
first; it has the approaches, the reasons and a text sketch.

## Global Constraints

- Only `frontend/` changes. The orchestrator dispatches the `frontend-engineer` (root `CLAUDE.md`,
  "Orchestration and delegation"). No backend change, no `acceptance-tests/` change, no Gherkin
  change.
- Read `frontend/CLAUDE.md` ("Phones", the `/orders` section, "Accessibility") and the
  `cablan-design-system` skill before writing CSS.
- `make lint-styles` rules:
  - tokens only (`--mat-sys-*`, `--cablan-space-*`, `--cablan-*`);
  - no `!important`;
  - no selector containing `.mat-` or `.cdk-`, and no `::ng-deep`;
  - logical properties only.
- No new token. If one is missing, stop and report.
- The breakpoint is the viewport media query `@media (width < 40rem)`. The overlay is outside every
  container, so it can't be a container query.
- DOM, roles, accessible names and DOM order of `OrderDetailsDialog` stay. No CSS `order`.
- Nothing changes above 40rem: the 34rem width, codes beside products, and the footer with «حذف»
  pushed to the far end.
- Keep `restoreFocus: false`, the one-dialog-at-a-time flow, and `disabledInteractive` +
  `aria-describedby` on the in-use reason.
- Done = `make run-guardrails` green, or a full CI run on the wip branch. Shared
  `_dialog.scss` → choose the full acceptance suite. Report what `make acceptance-scope` printed.

## Review Focus

1. **A long order with many codes** must scroll inside the content while the head (close button)
   and the footer stay on screen. *Test:* Task 2, `order details fill a phone screen`, asserts that
   the close button and «حذف» are inside the viewport. Step 5 looks at it by eye with a stubbed
   long list.
2. **A product name with no spaces** (a long code-like name) must wrap inside the card, with no
   sideways scroll. *Test:* the existing phone audit `/orders with an order's details open has no
   violations and no sideways scroll at 375px` (both schemes) stays green. Keep
   `overflow-wrap: anywhere`.
3. **An order in use, seen by Management** (edit and delete disabled, reason shown). The reason
   stays visible just above the footer, and the disabled buttons keep the two-row layout. *Test:*
   look at it by eye in Task 2, step 5 (sign in as Management, or stub `dailyBomCount > 0` with a
   non-admin role if the a11y seed allows).
4. **The phone's home indicator** must not cover «حذف». The footer has
   `env(safe-area-inset-bottom)` padding. Check by eye in Safari's responsive mode if available,
   otherwise note it as unverified.
5. **Other dialogs** must be untouched: only the details dialog gets the panel class. *Test:* the
   unit test in Task 1 checks that the action dialogs are opened without
   `panelClass: 'dialog--full-on-phone'`.

---

### Task 1: Open the details dialog with the phone panel class

**Files:**
- Modify: `frontend/src/app/features/orders/orders-page.ts` (`showDetails`)
- Test: `frontend/src/app/features/orders/orders-page.spec.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: the overlay pane of `OrderDetailsDialog` carries the class `dialog--full-on-phone`, and
  the pane's inline `max-width` is `100vw`. Task 2 styles that class.

- [ ] **Step 1: Write the failing unit tests**

In `orders-page.spec.ts`, using the existing `stubActionDialogs()` spy:

- `opens the order details full screen on a phone`: open an order's details (click its
  «جزئیات سفارش <n>» button). Expect `spy` to have been called with `OrderDetailsDialog` and
  `expect.objectContaining({ panelClass: 'dialog--full-on-phone', maxWidth: '100vw', restoreFocus: false })`.
- `opens the order's action dialogs without the phone panel class`: choose «ویرایش» (an order
  without daily BOMs, as a writer). For every call in `actionCalls()`, its config's `panelClass` is
  not `'dialog--full-on-phone'`.

- [ ] **Step 2: Run them to see the first fail**

Run: `make run-unit-tests` (or the frontend Vitest run filtered to `orders-page.spec.ts`).
Expected: `opens the order details full screen on a phone` FAILS, because `panelClass` and
`maxWidth` are missing. The second already PASSES; it is a guard.

- [ ] **Step 3: Add the two keys to `showDetails`' open config**

`panelClass: 'dialog--full-on-phone'`, `maxWidth: '100vw'`. Extend the comment there: `100vw` lifts
Material's inline `80vw` default, which CSS can't override, and on a desktop the M3 560px cap and
the 34rem host bind first, so nothing changes there.

- [ ] **Step 4: Run them to see them pass**

Run: `make run-unit-tests`
Expected: PASS, with every other orders spec still green.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/features/orders/orders-page.ts frontend/src/app/features/orders/orders-page.spec.ts
git commit -m "feat(orders): open the order details with the full-screen-on-phone panel"
```

### Task 2: The full-screen layout on a phone

**Files:**
- Modify: `frontend/src/styles/_dialog.scss` (new `.dialog--full-on-phone` rule; add
  `@use '@angular/material' as mat;`)
- Modify: `frontend/src/app/features/orders/order-details-dialog.scss` (phone block)
- Modify: `frontend/src/app/features/orders/order-details-dialog.ts` (doc comment only)
- Modify: `frontend/CLAUDE.md`, `frontend/.claude/skills/cablan-design-system/SKILL.md` (docs)
- Test: `frontend/a11y/accessibility.spec.ts`

**Interfaces:**
- Consumes: Task 1's `dialog--full-on-phone` class on the pane. In the a11y spec, the existing
  `seedAuthenticatedPage`, `phone` (375×812), the `**/api/orders` stub (`ORD-5002` has codes
  `1234` «محصول نمونه» and `5678` «محصول دوم», `dailyBomCount: 0`; the seed user is the System
  Admin, so all three actions are enabled), and `orderDetailsDialog`-style locators.
- Produces: the reusable global class `.dialog--full-on-phone`.

- [ ] **Step 1: Write the failing browser checks**

Add a helper next to `openOrderDetails`: open `ORD-5002` with
`getByRole('button', { name: 'جزئیات سفارش ORD-5002', exact: true })` and wait for
`getByRole('dialog', { name: 'جزئیات سفارش ORD-5002' })`.

Inside `test.describe('on a phone, portrait', …)`, light scheme only:

`order details fill a phone screen at 375px`:
- The dialog's `getBoundingClientRect()` (the `role="dialog"` element) has a width of at least
  `window.innerWidth - 1` and a height of at least `window.innerHeight - 1`.
- `getByRole('button', { name: 'بستن' })` inside the dialog is visible, and its box's `top` is less
  than 100.
- «حذف»'s box `bottom` is at most `window.innerHeight`.

`order details stack each code over its product at 375px`:
- For each `ul li` in the dialog's «کدهای MI» list: the product span's `top` is at least the code's
  `bottom` minus 1, and the product span's width is at least the `li`'s `clientWidth` minus 1.

`order details footer is two rows of 48px buttons at 375px`:
- The boxes of «افزودن کد MI» and «ویرایش» (by role and name, `exact: true`) have `top`s within
  1px of each other.
- «حذف»'s `top` is at least «ویرایش»'s `bottom`.
- All three have a `height` of at least 48.

Outside the phone block, with the default desktop viewport:

`order details stay a 34rem dialog on a desktop`:
- The dialog's width is between 530 and 560.
- In the first `li`, the code's and the product's `top`s are within 4px of each other (same row).
- «حذف»'s `top` equals «ویرایش»'s `top` within 1px (one footer row, as today).

- [ ] **Step 2: Run them to see them fail**

Run: `make lint-accessibility`
Expected: the three phone checks FAIL (about 300px wide, product beside its code, uneven footer at
40px). The desktop check PASSES; it is a guard.

- [ ] **Step 3: Add `.dialog--full-on-phone` to `_dialog.scss`**

Inside `@media (width < 40rem)`:
- `inline-size: 100vw; block-size: 100dvh;`
- `@include mat.dialog-overrides((container-max-width: 100%, container-min-width: 0, container-shape: 0));`
  Use the key names Material 21 accepts; `.dialog--wide` in `_overrides.scss` shows
  `container-max-width`. Drop a key the mixin rejects only if the layout check still passes without
  it.

Add a header comment saying what the class is for, that the opener also passes `maxWidth: '100vw'`
and why, and that only the order details use it so far.

- [ ] **Step 4: Add the phone block to `order-details-dialog.scss`**

Inside `@media (width < 40rem)`, as the spec's "The dialog's own phone block" describes:
- `:host` fills the surface as a flex column. `.order-details` grows (`flex: 1 1 auto`), has
  `max-block-size: none`, and scrolls. Make the stretch work with our own host and classes only.
  If it needs a `.mat-*` selector, stop and report.
- `.order-codes` becomes one column. Each `li` is a flex column with `gap: var(--cablan-space-1)`:
  the code, then the product at full width.
- `.order-details__actions` is a grid: `grid-template-columns: 1fr 1fr`,
  `gap: var(--cablan-space-2)`, and `padding-block-end: calc(var(--cablan-space-4) + env(safe-area-inset-bottom))`.
  Buttons stretch to their cell.
- `.order-details__delete`: `grid-column: 1 / -1; margin-inline-start: 0;`
- On `.order-details__actions`, `mat.button-overrides((outlined-container-height: var(--cablan-space-12), text-container-height: var(--cablan-space-12)))`.
  Add `@use '@angular/material' as mat;` to the file.

Update the component's doc comment with one sentence: on a phone it fills the screen
(`dialog--full-on-phone`), with codes over products and a two-row footer.

- [ ] **Step 5: Run the checks and look at it**

Run: `make lint-accessibility`
Expected: the four new tests PASS. Every existing route still passes in both schemes and at both
widths, including `/orders with an order's details open … at 375px` with no sideways scroll.

Then look at it with the `run` skill and the browser tools (`frontend/CLAUDE.md`, "Skills") at
375px, in both schemes:
- `ORD-5002` as the System Admin;
- an order in use as Management (reason above the footer, edit and delete disabled, layout
  unchanged);
- a long list of codes (temporarily stub ten codes in your local session only), where the list
  scrolls and the head and footer stay put.

At 1280px, the dialog must look as it does on `main`. Adjust the head's phone padding by eye if
needed (tokens only).

- [ ] **Step 6: Update the docs**

- `frontend/CLAUDE.md`, the `OrderDetailsDialog` bullet: below 40rem of viewport it opens full
  screen (`panelClass: 'dialog--full-on-phone'`, `maxWidth: '100vw'`), each code over its product,
  «افزودن کد MI» and «ویرایش» in one row, «حذف» alone under them, 48px buttons.
- `frontend/CLAUDE.md` "Phones": a new bullet. A detail dialog can fill a phone's screen with
  `panelClass: 'dialog--full-on-phone'` plus `maxWidth: '100vw'`. The `maxWidth` is needed because
  Material writes its `80vw` default inline. The query is on the viewport because the overlay is
  outside every container.
- `frontend/CLAUDE.md`, the browser-gate list: the order details' phone layout and desktop width
  are measured.
- `cablan-design-system` SKILL: if it states dialog widths (34rem / 32rem), add the phone
  full-screen option in one line.

- [ ] **Step 7: Lint, format, unit tests**

Run: `make lint-styles && make format && make lint && make run-unit-tests`
Expected: all green. If not, run `make fix-violations` and re-run.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/styles/_dialog.scss frontend/src/app/features/orders/order-details-dialog.scss \
  frontend/src/app/features/orders/order-details-dialog.ts frontend/a11y/accessibility.spec.ts \
  frontend/CLAUDE.md frontend/.claude/skills/cablan-design-system/SKILL.md
git commit -m "feat(orders): order details fill a phone screen, codes over products, two-row footer"
```

### Task 3: Guardrails

**Files:** none.

- [ ] **Step 1: Acceptance scope**

Run: `make acceptance-scope`
Expected: a floor, probably `all` because of the shared `_dialog.scss`. Record it.

- [ ] **Step 2: Guardrails**

Run: `make run-guardrails`, or, under `CABLAN_HEAVY_CHECKS_IN_CI`, a full CI run on the wip branch.
Expected: all ten checks green. The acceptance suite's orders scenarios still find the dialog by
«جزئیات سفارش <n>» and its buttons by text. Report the floor, the run and its link.
