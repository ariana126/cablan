# Desktop fixed top bar and menu: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** At 60rem and wider, the app bar stays at the top of the screen and the pinned drawer stays beside the page, scrolling on its own when it is taller than the screen. Only the page scrolls.

**Architecture:** CSS only, under `@media (width >= 60rem)`. `mat-toolbar` becomes sticky. The side-mode `mat-sidenav` becomes fixed from the bar's lower edge to the screen's bottom. `html` gets a top scroll padding equal to the bar's height. The document stays the scroller.

**Tech Stack:** Angular Material 21, SCSS, Playwright (`frontend/a11y`).

**Spec:** [the design](../specs/2026-12-21-desktop-fixed-top-bar-and-menu-design.md). Read it first, especially "Risks", which has the fallback if the fixed drawer misplaces.

Work in `frontend/`. Read `frontend/CLAUDE.md` and invoke the skills it names, `cablan-design-system` first. Every check runs in Docker through the Makefile.

## Global Constraints

- Breakpoint: `@media (width >= 60rem)`, matching `WIDE = '(min-width: 60rem)'` in `app-shell.ts`. Nothing changes below it.
- Bar height token: `--cablan-app-bar-height: 56px` in `src/styles/_tokens.scss`, and `_overrides.scss`'s toolbar `standard-height` reads it. The phone task (`phone-top-bar-returns-on-scroll-up`) adds the same token. If it is already there, use it and don't add it again.
- The document stays the vertical scroller. No change to `mat-sidenav-content`'s overflow, and no TypeScript change.
- No physical CSS properties, no literals outside the token partials, no `.mat-*` selectors (`make lint-styles`).
- No Gherkin, API, permission or dependency changes.

## Review Focus

1. **Tabbing backwards or focusing an error near the top of a scrolled page:** expect the control below the bar, not under it. Checked by the browser test's focus step in Task 1.
2. **A menu taller than the window (many categories open, a short window):** expect the menu to scroll on its own and its last entry to be reachable. Checked by the 1280×480 test in Task 1.
3. **Closing the pinned drawer with the menu button while scrolled:** expect it to slide away and the page to take the width. Checked by a step in the main browser test in Task 1.
4. **«بازگشت به بالا» at the bottom with the drawer fixed to the bottom edge:** expect its button clear of the drawer and working. Checked in Task 1.
5. **`/boms` fitting 1280px with the drawer open (issue #131):** expect it unchanged. Covered by the existing a11y check, which runs in Task 1's gate.

---

### Task 1: Bar and drawer stay in place on wide screens

**Files:**
- Modify: `src/styles/_tokens.scss`. Add `--cablan-app-bar-height: 56px` after the page widths, unless it is already there, with a comment: the app bar's height; the toolbar override, the pinned drawer's offset and the top scroll padding read it.
- Modify: `src/styles/_overrides.scss`. Set `standard-height: var(--cablan-app-bar-height)` in `mat.toolbar-overrides`.
- Modify: `src/styles/_a11y.scss`. Add `html { scroll-padding-block-start: var(--cablan-app-bar-height); }` under `@media (width >= 60rem)`. If the phone task already added the same declaration under `width <= 59.99rem`, replace both with one unconditional rule. Comment: the bar covers the top of the screen, so a control scrolled into view lands below it.
- Modify: `src/app/ui/app-shell/app-shell.scss`
- Test: `a11y/accessibility.spec.ts`

- [ ] **Step 1: Write the failing browser tests**, in a new `test.describe('on a wide screen, the top bar and menu stay in place')` at the default 1280×720 viewport. Seed as the neighbours do (`seedAuthenticatedPage`, System Admin). Reuse the 30-equipment `/pm-schedule/daily` stub from the phone test «… scrolled to the end of a long list …», extracted into a helper if needed. Write one test per colour scheme where it audits:
  - `the bar and the menu stay in view at the end of a long page (${colourScheme})`:
    1. Open `/pm-schedule/daily` and scroll the document to its end (`window.scrollTo(0, document.documentElement.scrollHeight)`). Wait until «بازگشت به بالا» is visible.
    2. Expect `mat-toolbar`'s box `y` to be within 1px of 0. Expect the account button (`mat-toolbar button[aria-label^="حساب کاربری"]`) to be hit at its centre (`document.elementFromPoint`, as the pinned-bar test checks its button).
    3. Expect the navigation «بخش های سامانه» box `y` ≥ 56 − 1 and its bottom ≤ the viewport height + 1.
    4. Run axe here, as `auditRoute` does.
    5. Expect «بازگشت به بالا» to be hit at its centre. Click it, then expect `document.documentElement.scrollTop` to reach 0 (`expect.poll`).
  - `a menu entry and log-out work from the bottom of the page` (one scheme is enough): scroll to the end as above. Open the drawer category «اطلاعات پایه», which holds «فعالیت های PM». Click «فعالیت های PM». Expect the URL to end with `/maintenance-activities`. Scroll to the end again, open the account menu, and expect the menu item «خروج از سیستم» to be visible. Don't click it; the unit tests cover log-out.
  - `the menu scrolls on its own when it is taller than the window`: set the viewport to 1280×480 and open `/pm-schedule/daily`. Click every collapsed category button in the drawer until none has `aria-expanded="false"`. Expect the drawer's inner scroller (the nearest descendant of `mat-sidenav` whose `scrollHeight > clientHeight`; find it with `page.evaluate`) to exist. Record `document.documentElement.scrollTop`. Scroll the drawer's last link into view with `locator.scrollIntoViewIfNeeded()`. Expect that link to be hit at its centre, and the document's `scrollTop` to be unchanged.
  - `Tab backwards leaves the control below the bar`: scroll to the end. Focus the last focusable control on the page, then press `Shift+Tab` until a control whose box top was above the viewport receives focus (or at most 30 presses). Expect the focused element's box `y` ≥ 56 − 1.
  - `closing the pinned menu while scrolled`: scroll to the end and click «بستن منو». Expect `mat-sidenav` `toBeHidden()`: Material hides a closed drawer once its slide ends. Then expect `main`'s box width to be within 1px of the viewport width.

- [ ] **Step 2: Run them to see them fail**
  Run: `make lint-accessibility`. If `CABLAN_HEAVY_CHECKS_IN_CI` is set, the gate refuses; then run the checks in CI and say so. Expected: the new tests FAIL (toolbar `y` far below 0), and every existing test passes.

- [ ] **Step 3: Add the styles to `app-shell.scss`**, in a new `@media (width >= 60rem)` block next to the existing narrow one:
  - `mat-toolbar { position: sticky; inset-block-start: 0; z-index: 2; }`
  - `mat-sidenav { position: fixed; inset-block: var(--cablan-app-bar-height) 0; }`
  - One comment: sticky works because no ancestor of the toolbar clips; `z-index: 2` lifts the bar over `mat-sidenav-container`'s stacking context, below every overlay; at this width the drawer is always the pinned one, hanging from the bar and scrolling through Material's inner container; the document is still the scroller.
  - Make the token, overrides and `_a11y.scss` edits listed under Files.

- [ ] **Step 4: Run the gate again**
  Run: `make lint-accessibility`. Expected: all pass, the existing `/boms` 1280px fit, the drawer-name measurements and the back-to-top tests included.
  If the drawer test fails because the menu sits at the page's top, apply the spec's fallback: drop the fixed rule and make the drawer's inner container `position: sticky; inset-block-start: var(--cablan-app-bar-height); max-block-size: calc(100dvh - var(--cablan-app-bar-height))`. Reach it through a class on the projected `<nav>`, never a `.mat-*` selector. Then re-run.

- [ ] **Step 5: Run the remaining checks**
  Run: `make lint && make lint-styles && make format && make run-unit-tests`. Expected: all pass (`make fix-format` if Prettier complains).

- [ ] **Step 6: Commit**
  `git add src/styles src/app/ui/app-shell a11y/accessibility.spec.ts && git commit -m "feat(app-shell): the top bar and the pinned menu stay in place on wide screens"`

---

### Task 2: Look, document, guardrails

**Files:**
- Modify: `frontend/CLAUDE.md`

- [ ] **Step 1: Look at it.** With `make up`, open `http://localhost:4200/pm-schedule/daily` at 1280×720 in the browser tool. Scroll to the end and check by eye: the bar and the menu stay; open several categories in a short window and the menu scrolls alone; «بازگشت به بالا» works; a dialog and the account menu open over the bar.

- [ ] **Step 2: Update `frontend/CLAUDE.md`.**
  - In the `ui/` paragraph, after the `app-back-to-top` paragraph, add one paragraph: on wide screens the bar is sticky and the pinned drawer fixed under `--cablan-app-bar-height`; why sticky works (no clipping ancestor) and why the document stays the scroller; `html`'s `scroll-padding-block-start`. Link the spec.
  - Add the token to the `_tokens.scss` line of the design-system file list, if the phone task hasn't.
  - Then run `make format`.

- [ ] **Step 3: Guardrails and acceptance.** From the repo root: `make run-guardrails`; expect all green. The shell is shared, so `make acceptance-scope` prints `all`. Run the full suite with `make run-acceptance-tests` (or a full CI run); expect green. It runs at 1280×720, so every scenario meets the fixed bar.

- [ ] **Step 4: Commit**
  `git add CLAUDE.md && git commit -m "docs(app-shell): document the fixed bar and menu on wide screens"`
