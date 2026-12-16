# Show Full Sidebar Menu Labels Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every name in the navigation drawer is shown in full, continuing on a second line when it doesn't fit on one.

**Architecture:** A styling change in the `app-shell` component: labels wrap, and Material's fixed row height becomes `auto` with our own minimum. A Playwright layout check in the browser gate covers it, because jsdom has no layout.

**Tech Stack:** Angular 21, Angular Material 21 (`mat.list-overrides`), SCSS, Playwright.

**Spec:** [design](../specs/2026-12-16-show-full-sidebar-menu-labels-design.md)

## Global Constraints

- The root `CLAUDE.md` assigns work under `frontend/` to the `frontend-engineer` agent. Read `frontend/CLAUDE.md` and the `cablan-design-system` skill first.
- Drawer width stays 15rem pinned and 17.5rem floating. Names, order, icons and roles don't change, so `navigation.ts` is not touched.
- One-line rows stay 40px at the top level and 36px inside a group.
- No `.mat-*` / `.mdc-*` selectors, `::ng-deep` or `!important`. Spacing comes from `--cablan-space-*`.
- The toolbar breadcrumb keeps its ellipsis.
- No Gherkin changes.

## Review Focus

Each line is covered by the test in Task 1.

- A long name on a **category button**, not only on a link: it wraps too, and its lines start at the right edge instead of being centred.
- A long name in the **nested** «گزارشات» folder, which has the least room: it wraps inside its row.
- The **floating drawer** on a phone: the same result as on a computer.
- A two-line row followed by another entry: the rows don't overlap.
- Short names: their rows don't grow.

---

### Task 1: Wrap the drawer's labels

**Files:**
- Modify: `frontend/src/app/ui/app-shell/app-shell.ts` (the `#level` template)
- Modify: `frontend/src/app/ui/app-shell/app-shell.scss`
- Modify: `frontend/CLAUDE.md` (Accessibility section)
- Test: `frontend/a11y/accessibility.spec.ts`

**Interfaces:**
- Consumes: `seedAuthenticatedPage(page)`, `waitForRenderToSettle(page)` and `phone`, all already in the spec file.
- Produces: the classes `entry` (each drawer link and category button) and `entry__label` (each label).

- [ ] **Step 1: Write the failing test**

Add after the `on a phone, portrait` describe block, so that `phone` is defined:

```ts
/**
 * Every name in the drawer is readable in full: a long one wraps and its row grows. axe does not
 * grade a cut-off label. The real names are measured first, then a name longer than any of them
 * stands in for entries added later.
 */
const LONG_LABEL = 'نام بسیار بلندی که در یک خط از منوی کناری جا نمی‌شود';

async function openWholeDrawer(page: Page): Promise<Locator> {
  const menuButton = page.getByRole('button', { name: 'گشودن منو', exact: true });
  if (await menuButton.isVisible()) {
    await menuButton.click();
  }
  const drawer = page.getByRole('navigation', { name: 'بخش های سامانه' });
  await expect(drawer).toBeVisible();
  const collapsed = drawer.getByRole('button', { expanded: false });
  while ((await collapsed.count()) > 0) {
    await collapsed.first().click();
    await waitForRenderToSettle(page);
  }
  return drawer;
}

/** What is wrong with the drawer's rows, one line per defect; empty when every name is whole. */
function drawerLabelDefects(drawer: Locator, expectWrapped: boolean): Promise<string[]> {
  return drawer.evaluate((nav, wrapped) => {
    const defects: string[] = [];
    let previousBottom = -Infinity;
    for (const row of nav.querySelectorAll<HTMLElement>('a, button')) {
      const name = row.textContent?.trim() ?? '';
      const label = row.querySelector<HTMLElement>('.entry__label');
      if (label === null) {
        defects.push(`«${name}» has no .entry__label`);
        continue;
      }
      const rowBox = row.getBoundingClientRect();
      const box = label.getBoundingClientRect();
      if (label.scrollWidth > label.clientWidth + 1) {
        defects.push(`«${name}» is cut off`);
      }
      if (
        box.left < rowBox.left - 1 ||
        box.right > rowBox.right + 1 ||
        box.top < rowBox.top - 1 ||
        box.bottom > rowBox.bottom + 1
      ) {
        defects.push(`«${name}» leaves its row`);
      }
      if (rowBox.top < previousBottom - 1) {
        defects.push(`«${name}» overlaps the row above`);
      }
      previousBottom = rowBox.bottom;

      if (wrapped) {
        const text = document.createRange();
        text.selectNodeContents(label);
        const lines = [...text.getClientRects()];
        if (new Set(lines.map((line) => Math.round(line.top))).size < 2) {
          defects.push(`«${name}» does not wrap`);
        }
        if (lines.some((line) => Math.abs(line.right - lines[0].right) > 1)) {
          defects.push(`«${name}» has lines that do not share their start edge`);
        }
      }
    }
    return defects;
  }, expectWrapped);
}

for (const viewport of [{ width: 1280, height: 720 }, phone]) {
  test(`the drawer shows every name in full at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await seedAuthenticatedPage(page);
    await page.goto('/');
    await expect(page.locator('app-root')).not.toBeEmpty();
    await waitForRenderToSettle(page);
    const drawer = await openWholeDrawer(page);

    await expect(
      drawer.getByRole('link', { name: 'طبقه‌بندی محصولات', exact: true }),
    ).toBeVisible();
    expect(await drawerLabelDefects(drawer, false)).toEqual([]);

    // Short names keep the design system's row heights.
    const heightOf = (row: Locator): Promise<number> =>
      row.evaluate((element) => element.getBoundingClientRect().height);
    expect(
      await heightOf(drawer.getByRole('button', { name: 'اطلاعات پایه', exact: true })),
    ).toBeCloseTo(40, 0);
    expect(
      await heightOf(drawer.getByRole('link', { name: 'محصولات', exact: true })),
    ).toBeCloseTo(36, 0);

    await drawer.evaluate((nav, text) => {
      for (const label of nav.querySelectorAll('.entry__label')) {
        label.textContent = text;
      }
    }, LONG_LABEL);
    expect(await drawerLabelDefects(drawer, true)).toEqual([]);
  });
}
```

- [ ] **Step 2: Run it and see it fail**

From `frontend/`:

```bash
docker compose up --build -d --wait app
docker compose run --rm --build a11y npm run lint:accessibility -- -g "the drawer shows every name in full"
```

Expected: both tests FAIL. At 1280px the list includes «طبقه‌بندی محصولات» `is cut off`; at both widths it includes `has no .entry__label` for the categories. If «طبقه‌بندی محصولات» is not reported as cut off at 1280px, look at the rendered drawer before going on: the spec's cause was read from the code, not seen.

If `CABLAN_HEAVY_CHECKS_IN_CI` is set, this machine leaves browser checks to CI. Push the test on your `wip/*` branch and dispatch `gh workflow run ci.yml --ref wip/<slug>` instead.

- [ ] **Step 3: Name the rows and labels in `app-shell.ts`**

In the `#level` template:
- add `class="entry"` to the page's `<a mat-list-item>`;
- change the category button's class to `class="entry category"`;
- replace `category__label` with `entry__label` (nothing else uses the old class).

- [ ] **Step 4: Let labels wrap and rows grow in `app-shell.scss`**

- In `mat-nav-list`'s `mat.list-overrides`, add `list-item-one-line-container-height: auto`.
- In `.group`, remove the `mat.list-overrides` include that sets the height to 36px.
- Add the row rule. The disable comment is the only exemption, and it needs its reason:

```scss
/* A row grows with its label: Material's fixed one-line height is `auto` above, and these minimums
   keep one-line rows at 40px, 36px inside a group. */
.entry {
  min-block-size: 40px;
  padding-block: var(--cablan-space-1);
}

.group .entry {
  min-block-size: 36px;
}
```

- Replace `.entry__label`'s declarations:

```scss
/* A name is never cut: it continues on the next line, undoing the nowrap Material sets around it. */
.entry__label {
  min-inline-size: 0;
  overflow-wrap: anywhere;
  white-space: normal;
  /* stylelint-disable-next-line property-disallowed-list -- logical value; a native button centres its text */
  text-align: start;
}
```

- Add `flex: none` to `.chevron`, so a long category name can't squeeze it.
- Update the comments above `mat-nav-list`, `.group` and `.entry__row`, which describe fixed heights and truncated labels.

- [ ] **Step 5: Run the test and see it pass**

Run the second command of Step 2 again. Expected: 2 passed.

If a row keeps its old height, inspect it in the browser: check that `--mat-list-list-item-one-line-container-height` computes to `auto` on the row and that `.entry`'s padding wins over Material's. Fix it through the override or our own class, never a Material selector.

- [ ] **Step 6: Look at the drawer**

Use the `run` skill. Sign in as a System Admin and open every category at 1280px and at 375px, in the light and dark schemes. «طبقه‌بندی محصولات» is whole, icons and chevrons are centred against their labels, and the hover, focus and current-page shapes cover the whole of a two-line row.

- [ ] **Step 7: Document it in `frontend/CLAUDE.md`**

In the Accessibility section, after the paragraph about phone width, add:

```markdown
**The drawer's names are measured too**, at 1280px and 375px: none may be cut off, leave its row or
overlap the next. A long name wraps and its row grows (`.entry` in `app-shell.scss`), so a new
`navigation.ts` entry needs no shortening.
```

- [ ] **Step 8: Run the checks**

From the repository root:

```bash
make fix-violations
make run-guardrails
```

Expected: every check passes. With `CABLAN_HEAVY_CHECKS_IN_CI` set, run `make lint`, `make lint-styles`, `make format` and `make run-unit-tests` locally, and take the rest from CI. The root `CLAUDE.md` ("Definition of done") says when a scoped acceptance run is enough; `make acceptance-scope` prints the areas.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/app/ui/app-shell/app-shell.ts frontend/src/app/ui/app-shell/app-shell.scss frontend/a11y/accessibility.spec.ts frontend/CLAUDE.md
git commit -m "fix(app-shell): show every drawer name in full"
```
