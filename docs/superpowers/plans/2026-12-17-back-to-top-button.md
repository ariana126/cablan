# Back to Top Button Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On every page, someone who has scrolled down more than one screen can return to the top with one click.

**Architecture:** A new `BackToTop` component, rendered once by `AppShell` after the routed page. It listens for scrolling anywhere in the document and shows a slim bar fixed to the bottom edge, with the button in its end corner. A spacer of 4rem keeps the end of the page clear of the bar.

**Tech Stack:** Angular 21 (signals, zoneless), Angular Material 21, SCSS, Vitest, Playwright.

**Spec:** [design](../specs/2026-12-17-back-to-top-button-design.md)

## Global Constraints

- The root `CLAUDE.md` assigns work under `frontend/` to the `frontend-engineer` agent. Read `frontend/CLAUDE.md` and the `cablan-design-system` skill first.
- The button's text and accessible name are exactly «بازگشت به بالا».
- It shows only while the distance scrolled is **greater than** `window.innerHeight`.
- Either the document or `mat-sidenav-content` scrolls, whichever overflows. Support both.
- The button never lies on top of a visible control: the bar is opaque.
- Only design tokens in SCSS. No `.mat-*` or `.cdk-*` selectors, `::ng-deep`, `!important` or physical properties.
- No Gherkin, API or dependency changes.

## Review Focus

Each line is covered by a test below.

- The inner container scrolls instead of the document: the button still appears and works (Task 1).
- Moving from a long page to a short one: the button doesn't stay behind (Task 1).
- The visitor asks for reduced motion: the page jumps, with no animation (Task 1).
- The last row's action at the very bottom of a page: it is above the bar and clickable (Task 2).
- A short page, the login card included: no button, and the layout is as before (Task 2).

---

### Task 1: The `BackToTop` component

**Files:**
- Create: `frontend/src/app/ui/back-to-top/back-to-top.ts`
- Create: `frontend/src/app/ui/back-to-top/back-to-top.scss`
- Test: `frontend/src/app/ui/back-to-top/back-to-top.spec.ts`

**Interfaces:**
- Consumes: `MatButton`, `MatIcon`, `Icon` (`appIcon="move-up"`), `MediaMatcher` from `@angular/cdk/layout`, `Router`.
- Produces: `BackToTop`, selector `app-back-to-top`, no inputs or outputs. Its **parent element** is the inner scroller, and that parent holds the page's `<main>`.

- [ ] **Step 1: Write the failing tests**

The test host is `<div class="scroller"><main tabindex="-1"></main><app-back-to-top /></div>`, attached to `document.body`. Provide `provideRouter([{ path: 'other', children: [] }])` and a `MediaMatcher` stub, as `bom-dashboard-page.spec.ts` does. jsdom has no `Element.prototype.scrollTo`: stub it with `vi.fn()` and restore it afterwards. Reset `document.documentElement.scrollTop` to 0 after each test.

Helpers:

```ts
function scroll(element: Element, scrollTop: number): void {
  element.scrollTop = scrollTop;
  // Like the browser's: a scroll event does not bubble.
  (element === document.documentElement ? document : element).dispatchEvent(new Event('scroll'));
}

const button = (): HTMLButtonElement | null => document.querySelector('app-back-to-top button');
```

Tests, each awaiting `fixture.whenStable()` after acting:

| Name | Act | Assert |
| --- | --- | --- |
| is absent at the top | none | `button()` is null and the component has no child elements |
| stays absent at exactly one screen | document to `innerHeight` | `button()` is null |
| appears past one screen of the document | document to `innerHeight + 1` | text is «بازگشت به بالا», `type` is `button` |
| appears past one screen of the inner scroller | `.scroller` to `innerHeight + 1` | `button()` is not null |
| disappears back within one screen | past, then document to 10 | `button()` is null |
| returns both scrollers to the top | past, click | `scrollTo` was called on `documentElement` and on `.scroller`, each with `{ top: 0, behavior: 'smooth' }` |
| jumps under reduced motion | same, reduced motion on | `behavior` is `'instant'` |
| hands focus to the page | past, click | `document.activeElement` is `<main>`, and its `focus` got `{ preventScroll: true }` |
| checks again after a navigation | past, set `scrollTop = 0` with no event, navigate to `/other` | `button()` is null |
| checks again on resize | past, raise `innerHeight` above the distance, dispatch `resize` on `window` | `button()` is null |

- [ ] **Step 2: Run them and see them fail**

From `frontend/`: `make run-unit-tests`
Expected: FAIL, because `./back-to-top` can't be resolved.

- [ ] **Step 3: Implement `BackToTop`**

- `OnPush`, external stylesheet, and a class comment on why the bar is opaque and why the listener captures.
- `protected readonly shown = signal(false)`.
- `private update(): void` sets `shown` to `documentElement.scrollTop + parentElement.scrollTop > window.innerHeight`.
- Call `update` on: `scroll` on `document` with `{ capture: true, passive: true }`; `resize` on `window`; each `NavigationEnd`, through `afterNextRender` so that the new page is in place. Remove every listener on destroy.
- `protected toTop(): void`: focus the parent's `main` with `{ preventScroll: true }`, then call `scrollTo({ top: 0, behavior })` on both scrollers. `behavior` is `'instant'` when `(prefers-reduced-motion: reduce)` matches, otherwise `'smooth'`.

Template:

```html
@if (shown()) {
  <div class="space"></div>
  <div class="bar">
    <button matButton="outlined" type="button" (click)="toTop()">
      <mat-icon appIcon="move-up" />بازگشت به بالا
    </button>
  </div>
}
```

Styles:

- `:host` is `display: block`.
- `.space` has `block-size: var(--cablan-space-16)`.
- `.bar` is `position: fixed`, `inset-block-end: 0`, `inset-inline: 0`, `z-index: 1`; a flex row with `justify-content: flex-end`; padding `var(--cablan-space-2) var(--cablan-space-4)`; `border-block-start: 1px solid var(--mat-sys-outline-variant)`; background `var(--mat-sys-surface-container-lowest)`; no shadow.

- [ ] **Step 4: Run them and see them pass**

`make run-unit-tests`, then `make lint` and `make lint-styles`. Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/ui/back-to-top
git commit -m "feat(back-to-top): a bar that returns to the top of a long page"
```

### Task 2: Show it on every page

**Files:**
- Modify: `frontend/src/app/ui/app-shell/app-shell.ts` (imports, template)
- Modify: `frontend/src/app/ui/app-shell/app-shell.scss` (`mat-sidenav-content`)
- Modify: `frontend/src/styles/_a11y.scss`
- Modify: `frontend/CLAUDE.md`
- Test: `frontend/a11y/accessibility.spec.ts`

**Interfaces:**
- Consumes: `BackToTop` from Task 1; `seedAuthenticatedPage`, `auditRoute`, `waitForRenderToSettle`, `expectNoSidewaysScroll`, `colourSchemes` and `phone`, all already in the spec file.
- Produces: nothing for later tasks.

- [ ] **Step 1: Write the failing browser tests**

Add them after the `on a phone, portrait` block. The page is made long by adding rows to `<main>`, so the tests don't depend on how many rows a real list shows.

```ts
/** «بازگشت به بالا»: on any page scrolled past one screen, never over another control. */
const backToTop = (page: Page): Locator =>
  page.getByRole('button', { name: 'بازگشت به بالا', exact: true });

async function lengthenPage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const rows = document.createElement('div');
    for (let row = 1; row <= 80; row++) {
      const line = document.createElement('p');
      const action = document.createElement('button');
      action.type = 'button';
      action.textContent = `ردیف ${row}`;
      line.append(action);
      rows.append(line);
    }
    document.querySelector('main')?.append(rows);
  });
}

/** The document and the shell's content: whichever of them overflows is the one that scrolls. */
async function scrollPage(page: Page, to: 'bottom' | number): Promise<void> {
  await page.evaluate((target) => {
    for (const box of [document.documentElement, document.querySelector('mat-sidenav-content')]) {
      box?.scrollTo({ top: target === 'bottom' ? box.scrollHeight : target, behavior: 'instant' });
    }
  }, to);
}

const scrolledBy = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      document.documentElement.scrollTop +
      (document.querySelector('mat-sidenav-content')?.scrollTop ?? 0),
  );

for (const viewport of [{ width: 1280, height: 720 }, phone]) {
  test(`a long page returns to its top in one click at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seedAuthenticatedPage(page);
    await page.goto('/materials');
    const search = page.getByLabel('جستجوی نام یا کد');
    await search.fill('نمونه');
    await waitForRenderToSettle(page);
    await expect(backToTop(page)).toHaveCount(0);

    await lengthenPage(page);
    await scrollPage(page, viewport.height / 2);
    await waitForRenderToSettle(page);
    await expect(backToTop(page)).toHaveCount(0);

    await scrollPage(page, 'bottom');
    await expect(backToTop(page)).toBeVisible();
    // The bar's spacer has just lengthened the page: go to its new end.
    await scrollPage(page, 'bottom');
    const last = await page.getByRole('button', { name: 'ردیف 80', exact: true }).boundingBox();
    const bar = await page.locator('app-back-to-top .bar').boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(bar!.y);
    await page.getByRole('button', { name: 'ردیف 80', exact: true }).click({ trial: true });

    await backToTop(page).click();
    await expect.poll(() => scrolledBy(page)).toBe(0);
    await expect(backToTop(page)).toHaveCount(0);
    await expect(search).toHaveValue('نمونه');
    await expect(page.locator('main')).toBeFocused();
  });

  for (const colourScheme of colourSchemes) {
    test(`the back-to-top bar has no violations at ${viewport.width}px (${colourScheme})`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await seedAuthenticatedPage(page);
      await auditRoute(page, '/materials', colourScheme, async (opened) => {
        await lengthenPage(opened);
        await scrollPage(opened, 'bottom');
        await expect(backToTop(opened)).toBeVisible();
      });
      await expectNoSidewaysScroll(page);
    });
  }
}

test('the login card still fills the screen, with no back-to-top button', async ({ page }) => {
  await page.goto('/login');
  await waitForRenderToSettle(page);
  await expect(backToTop(page)).toHaveCount(0);
  const main = await page.locator('main').boundingBox();
  expect(main!.height).toBeGreaterThanOrEqual(page.viewportSize()!.height);
});
```

- [ ] **Step 2: Run them and see them fail**

From `frontend/`:

```bash
docker compose up --build -d --wait app
docker compose run --rm --build a11y npm run lint:accessibility -- -g "returns to its top|back-to-top"
```

Expected: the tests on `/materials` FAIL because the button is never visible. The login test passes: it guards the layout change in the next step.

If `CABLAN_HEAVY_CHECKS_IN_CI` is set, this machine leaves browser checks to CI. Push to your `wip/*` branch and run `gh workflow run ci.yml --ref wip/<slug>` instead.

- [ ] **Step 3: Render it in the shell**

- In `app-shell.ts`, import `BackToTop` and put `<app-back-to-top />` directly after `<ng-content />`, inside `mat-sidenav-content`. Add a sentence about it to the class comment.
- In `app-shell.scss`, add `grid-template-rows: 1fr auto` to `mat-sidenav-content`, so the page keeps all the spare height and the empty component takes none. Explain that in the rule's comment.
- In `_a11y.scss`, give `html` and `mat-sidenav-content` `scroll-padding-block-end: var(--cablan-space-16)`, with a comment: a control reached with Tab is not left behind the back-to-top bar.

- [ ] **Step 4: Run the tests and see them pass**

Run the second command of Step 2 again. Expected: 7 passed. Then run `make run-unit-tests`; the existing `AppShell` and `App` specs must still pass.

- [ ] **Step 5: Look at it**

Use the `run` skill. At 1280px and 375px, in both colour schemes, open a long page such as «برنامه PM»:

- the button is in the bottom left corner, and the page passes out of view behind the bar;
- the pinned drawer is drawn over the bar, and so are the open floating drawer with its backdrop, a dialog and a snackbar;
- after Tab through the rows, the focused control is never behind the bar;
- a short page shows nothing.

If the drawer is not drawn over the bar, the stacking the spec read from the code is wrong. Fix it with the bar's own `z-index` or offsets, never with a Material selector.

- [ ] **Step 6: Document it in `frontend/CLAUDE.md`**

In the list of `ui/` components, add:

```markdown
**`app-back-to-top`** (`ui/back-to-top/`) is rendered once, by `AppShell`: past one screen of
scrolling, an opaque bar at the bottom edge holds «بازگشت به بالا». A page does nothing to get it. It is
a bar and not a floating button so that it never lies on a row's actions. Anything else fixed to the
bottom edge has to make room for it.
```

- [ ] **Step 7: Run the checks**

From the repository root:

```bash
make fix-violations
make run-guardrails
```

Expected: every check passes. The shell is shared code, so run the **full** acceptance suite, not a scoped one. If a step now finds an element hidden, check whether its centre is behind the bar. Such a step has to scroll to its element first; don't weaken the bar for it. With `CABLAN_HEAVY_CHECKS_IN_CI` set, run the light checks locally and take the rest from CI.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/app/ui/app-shell frontend/src/styles/_a11y.scss frontend/a11y/accessibility.spec.ts frontend/CLAUDE.md
git commit -m "feat(app-shell): return to the top of any long page in one click"
```
