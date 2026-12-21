# Phone top bar returns on scroll up: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Below 60rem, the app bar slides out of view while the document scrolls down and comes back after a pull up of 8px or more. It is always shown at the top. The floating drawer opens in view wherever the page is scrolled.

**Architecture:** A pure `TopBarReveal` class turns successive document scroll readings into "tucked or not". `AppShell` feeds it from a passive document `scroll` listener and puts `toolbar--tucked` on `mat-toolbar`. CSS under the shell's existing `width <= 59.99rem` media query makes the toolbar sticky, slides it with `transform`, and fixes the floating drawer under the bar.

**Tech Stack:** Angular 21 (zoneless, signals), Angular Material 21, SCSS, Vitest (jsdom), Playwright (`frontend/a11y`).

**Spec:** [the design](../specs/2026-12-21-phone-top-bar-returns-on-scroll-up-design.md). Read it first: the thresholds, the reasons, and the risk about Material's drawer CSS are there.

Work in `frontend/`. Read `frontend/CLAUDE.md` and invoke the skills it names, `cablan-design-system` first. Every check runs in Docker through the Makefile.

## Global Constraints

- Narrow means `!isWide()`, the shell's existing `WIDE = '(min-width: 60rem)'`; in CSS, the existing `@media (width <= 59.99rem)` block in `app-shell.scss`. Nothing changes at 60rem and wider.
- Bar height: a new token `--cablan-app-bar-height: 56px` in `src/styles/_tokens.scss`; `APP_BAR_HEIGHT_PX = 56` in TypeScript, with a comment naming the token.
- Reveal / tuck step: `REVEAL_STEP_PX = 8`, both ways.
- Only the **document's** vertical scroll counts. The listener is passive and **not** capturing.
- The bar is never `hidden`, `inert` or `aria-hidden`; `:focus-within` overrides the tuck.
- Bar shown whenever the drawer is open or the account menu is open.
- No physical CSS properties, no literals outside the token partials, no `.mat-*` selectors (`make lint-styles`). Element selectors like `mat-toolbar` and `mat-sidenav.drawer--over` are fine, and already used.
- No Gherkin, API, permission or dependency changes.

## Review Focus

1. **iOS rubber-band at the page's end:** the position overshoots `max` and springs back. Expect the bar to stay tucked. Clamp test in Task 1.
2. **Opening the menu from mid-page:** expect the drawer's navigation inside the viewport. Browser test in Task 3.
3. **Keyboard Tab into a tucked bar:** expect the bar in view. A CSS rule (`:focus-within`) in Task 2, checked in the browser test in Task 3.
4. **Scrolling behind the open drawer's scrim:** expect the bar to stay, so «بستن منو» stays reachable. AppShell test in Task 2.
5. **Navigating while tucked:** expect the new page to start with the bar shown. AppShell test in Task 2.

---

### Task 1: `TopBarReveal`, the decision

**Files:**
- Create: `src/app/ui/app-shell/top-bar-reveal.ts`
- Test: `src/app/ui/app-shell/top-bar-reveal.spec.ts`

**Interfaces:**
- Produces:
  - `export const APP_BAR_HEIGHT_PX = 56;`
  - `export const REVEAL_STEP_PX = 8;`
  - `export class TopBarReveal { read(top: number, max: number): boolean; reset(): void; }`. `read` returns **`true` when the bar is tucked**.

- [ ] **Step 1: Write the failing tests** (`describe('TopBarReveal')`, importing from `vitest`). Each uses a fresh `new TopBarReveal()`, with `max = 5000` unless stated otherwise:
  - `shows the bar at the top`: `read(0, 5000)` → `false`; `read(56, 5000)` → `false`.
  - `tucks it once the page has gone 8px down past the bar`: `read(56)`, then `read(63)` → `false`, then `read(64)` → `true`.
  - `brings it back after an 8px pull up, wherever the page is`: `read(3000)` → `true`; `read(2993)` → `true`; `read(2992)` → `false`.
  - `measures the pull from the lowest point reached`: `read(3000)`, `read(3100)`, then `read(3093)` → `true`, then `read(3092)` → `false`.
  - `does not tuck on jitter after a reveal`: `read(3000)`, `read(2990)` (shown), then `read(2997)` → `false`, then `read(2998)` → `true`.
  - `ignores a rubber-band past the end`: `read(5000, 5000)` → `true`; `read(5040, 5000)`, then `read(5000, 5000)` → `true`.
  - `ignores a rubber-band above the top`: `read(-30, 5000)` → `false`.
  - `shows the bar again on the way into the top zone`: `read(3000)` (tucked), `read(40)` → `false`.
  - `reset shows the bar and starts over from the top`: `read(3000)` → `true`; `reset()`; `read(30)` → `false`.

- [ ] **Step 2: Run them to see them fail**
  Run: `make run-unit-tests`. Expected: FAIL, module `./top-bar-reveal` not found.

- [ ] **Step 3: Implement `TopBarReveal`**

  State: `tucked = false` and `anchor = 0`, the page's top, both after construction and after `reset()`. In `read`:
  1. Clamp `top` to `[0, max]` (and `max` to ≥ 0).
  2. If `top <= APP_BAR_HEIGHT_PX`: `tucked = false`, `anchor = top`.
  3. Else, while shown: `anchor = min(anchor, top)`. If `top - anchor >= REVEAL_STEP_PX`, then `tucked = true` and `anchor = top`.
  4. Else, while tucked: `anchor = max(anchor, top)`. If `anchor - top >= REVEAL_STEP_PX`, then `tucked = false` and `anchor = top`.

  Return `tucked`. Add a class comment: what it decides, why it clamps, and why the step is 8px (the spec's "Design").

  Check the jitter test against these rules. After `read(2990)` reveals, `anchor = 2990`. `2997 - 2990 = 7` stays shown, and `2998` tucks.

- [ ] **Step 4: Run the tests**
  Run: `make run-unit-tests`. Expected: PASS.

- [ ] **Step 5: Commit**
  `git add src/app/ui/app-shell/top-bar-reveal.ts src/app/ui/app-shell/top-bar-reveal.spec.ts && git commit -m "feat(app-shell): decide when the phone's top bar tucks away"`

---

### Task 2: The shell tucks and reveals the bar; the floating drawer opens in view

**Files:**
- Modify: `src/styles/_tokens.scss`. Add `--cablan-app-bar-height: 56px` after the page widths, with a comment: the app bar's height; the toolbar override, the floating drawer's offset and the scroll padding all read it.
- Modify: `src/styles/_overrides.scss`. Set `standard-height: var(--cablan-app-bar-height)` in `mat.toolbar-overrides`.
- Modify: `src/styles/_a11y.scss`. Under `@media (width <= 59.99rem)`, add `html { scroll-padding-block-start: var(--cablan-app-bar-height); }`, with a comment: a control scrolled into view while moving up lands below the bar that the upward scroll brings back.
- Modify: `src/app/ui/app-shell/app-shell.ts`
- Modify: `src/app/ui/app-shell/app-shell.scss`
- Test: `src/app/ui/app-shell/app-shell.spec.ts`

**Interfaces:**
- Consumes: `TopBarReveal`, `read(top, max): boolean`, `reset()` (Task 1).
- Produces: the class `toolbar--tucked` on `mat-toolbar`. Task 3's browser test reads layout, not the class.

- [ ] **Step 1: Write the failing tests** in a new `describe('the top bar on a narrow viewport')` inside `app-shell.spec.ts`. jsdom sees a narrow viewport, as the existing drawer tests note.
  - Helpers. Stub `document.documentElement`'s `scrollHeight` (5812) and `clientHeight` (812) with `Object.defineProperty(..., { configurable: true, value })`; jsdom reports 0 for both. Write `scrollDocument(top)`: set `document.documentElement.scrollTop = top`, dispatch `new Event('scroll')` on `document`, then `await settle()`. Restore the properties and `scrollTop = 0` in `afterEach`. `toolbar = shell.querySelector('mat-toolbar')!`.
  - `is shown at the top`: after `renderShellFor(Role.system_admin)`, `toolbar.classList` does not contain `toolbar--tucked`.
  - `tucks away while scrolling down, and comes back on a small pull up`: `scrollDocument(100)`, then `scrollDocument(1000)` → contains `toolbar--tucked`; `scrollDocument(990)` → does not.
  - `ignores a scroll inside the page`: add a `div` to the shell's `mat-sidenav-content`, set its `scrollTop = 1000`, dispatch `scroll` on the div → no `toolbar--tucked`.
  - `stays while the drawer is open`: open the drawer with the menu button (as the existing tests do), then `scrollDocument(100)`, `scrollDocument(1000)` → no `toolbar--tucked`.
  - `stays while the account menu is open`: click `mat-toolbar button[aria-haspopup="menu"]`, `settle()`, scroll as above → no `toolbar--tucked`.
  - `starts shown on the next page`: tuck it, then `await TestBed.inject(Router).navigateByUrl('/boms')` and `settle()` → no `toolbar--tucked`.

- [ ] **Step 2: Run them to see them fail**
  Run: `make run-unit-tests`. Expected: the tuck test FAILS, because the class is never set. The others may already pass. That is fine: they pin the conditions.

- [ ] **Step 3: Wire `AppShell`**
  - Fields: `private readonly reveal = new TopBarReveal()`, `private readonly tucked = signal(false)`, `protected readonly accountMenuOpen = signal(false)`.
  - `protected readonly toolbarTucked = computed(() => !this.isWide() && this.tucked() && !this.drawerOpen() && !this.accountMenuOpen())`.
  - In the constructor, inject `DOCUMENT` and `DestroyRef`. Register `update = () => this.tucked.set(this.reveal.read(root.scrollTop, root.scrollHeight - root.clientHeight))`, where `root = document.documentElement`. Add it with `document.addEventListener('scroll', update, { passive: true })` (not capturing; say why in a comment) and `window.addEventListener('resize', update)`. Remove both on destroy.
  - On `NavigationEnd` (`router.events`, `takeUntilDestroyed()`): `reveal.reset()` and `tucked.set(false)`.
  - Template: `<mat-toolbar [class.toolbar--tucked]="toolbarTucked()">`. On the account button, add `(menuOpened)="accountMenuOpen.set(true)" (menuClosed)="accountMenuOpen.set(false)"`.
  - Extend the class comment: a paragraph on the tucking bar on narrow screens, and why the drawer is fixed there.

- [ ] **Step 4: Styles, in `app-shell.scss`'s existing `@media (width <= 59.99rem)` block** (or a second block with the same query, next to it):
  - `mat-toolbar { position: sticky; inset-block-start: 0; z-index: 2; transition: transform var(--cablan-duration-fast) var(--cablan-ease); }`
  - `mat-toolbar.toolbar--tucked:not(:focus-within) { transform: translateY(-100%); }`
  - `mat-sidenav.drawer--over { position: fixed; inset-block: var(--cablan-app-bar-height) 0; }`
  - One comment over the three: sticky works because no ancestor of the toolbar clips; `z-index: 2` lifts it over `mat-sidenav-container`'s stacking context, below every overlay; `:focus-within` keeps it reachable by keyboard; the drawer hangs from the bar's lower edge, and the bar never tucks while the drawer is open.

- [ ] **Step 5: Run the checks**
  Run: `make run-unit-tests && make lint && make lint-styles && make format`. Expected: all pass (`make fix-format` if Prettier complains).

- [ ] **Step 6: Commit**
  `git add src/styles src/app/ui/app-shell && git commit -m "feat(app-shell): the phone's top bar tucks away on the way down and returns on a pull up"`

---

### Task 3: Browser proof, documentation, guardrails

**Files:**
- Modify: `a11y/accessibility.spec.ts`, inside `test.describe('on a phone, portrait')`.
- Modify: `frontend/CLAUDE.md`. In "Phones", add a bullet: "**The app bar tucks away on a phone**". It says what `TopBarReveal` decides (56px top zone, 8px step, clamped), the conditions that keep the bar shown, sticky not fixed and why, the fixed floating drawer under `--cablan-app-bar-height`, and the `scroll-padding-block-start`. Link the spec. Add the new token to the `_tokens.scss` line of the design-system file list.

- [ ] **Step 1: Write the browser test.** Reuse the daily PM list's 30-equipment stub from the existing test «/pm-schedule/daily scrolled to the end of a long list …»; extract it into a helper if needed. Write one test per colour scheme: `the top bar tucks away on the way down and comes back on a pull up at ${phone.width}px (${colourScheme})`:
  1. Open `/pm-schedule/daily`, seeded and audited as the neighbours do. Expect `mat-toolbar`'s `boundingBox().y` ≥ 0 (in view).
  2. `page.mouse.wheel(0, 1500)`, then wait until the toolbar's box bottom ≤ 0 (`expect.poll`).
  3. `page.mouse.wheel(0, -20)`, then wait until its box top ≥ 0. Expect the «گشودن منو» button to be hit at its centre (`document.elementFromPoint`, as the neighbouring pinned-bar test checks its button). Run axe on the page here, as `auditRoute` does.
  4. Click «گشودن منو». Expect the navigation «بخش های سامانه»'s box to lie within the viewport, with top ≥ 56 − 1.
  5. Press Escape. Scroll down 1500 again, then press `Shift+Tab` until focus is in `mat-toolbar` (or focus the account button directly with `locator.focus()`). Expect the toolbar's box top ≥ 0.
  - Add `the top bar does not tuck at 1280px`: at the default desktop viewport, scroll `/pm-schedule/daily` down 1500 and expect `mat-toolbar` not to have the class `toolbar--tucked`.

- [ ] **Step 2: Run the browser gate**
  Run: `make lint-accessibility`. If `CABLAN_HEAVY_CHECKS_IN_CI` is set on this machine, the gate refuses; then rely on CI and say so. Expected: the new tests and every existing phone test pass, including the pinned-bar tests, whose bottom bars must still be hit at their centres.
  If step 4 fails because the drawer sits at the page's top, the container creates a containing block (the spec's Risks). Apply the spec's fallback: keep the drawer absolute and set its `inset-block-start` to the document's `scrollTop` on open. Then re-run.

- [ ] **Step 3: Look at it.** With `make up`, open `http://localhost:4200/pm-schedule/daily` at 375px in the browser tool. Scroll down, pull up a little, open the menu, and open the account menu. Confirm by eye that the slide is quick and does not flicker, and that the bottom bars are untouched.

- [ ] **Step 4: Update `frontend/CLAUDE.md`** as listed under Files. Then run `make format`.

- [ ] **Step 5: Guardrails and acceptance.** From the repo root: `make run-guardrails`; expect all green. `make acceptance-scope` prints `all`, because the shell is shared code, so run the full suite: `make run-acceptance-tests` (or a full CI run). Expected: green. Watch the phone scenarios (`UseAPhoneScreen`) in particular.

- [ ] **Step 6: Commit**
  `git add a11y/accessibility.spec.ts CLAUDE.md && git commit -m "test(app-shell): the phone's top bar tucks and returns; document it"`
