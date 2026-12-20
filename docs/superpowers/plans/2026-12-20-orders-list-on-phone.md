# The orders list on a phone — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a phone, `/orders` does four things. Each card shows an arrow, the hint speaks of
tapping a card, «تعریف سفارش» stays pinned at the bottom for writers, and the description shows only
its first part. The desktop doesn't change.

**Architecture:** Presentation over the same DOM, switched by the layout's own breakpoints:

- an `aria-hidden` `next` icon beside the order-number button, shown only in the card layout
  (`@container stacked-table (width < 40rem)`), letting taps through;
- two hint sentences, each shown in its own layout;
- the existing `.pinned-actions` building block for «تعریف سفارش»;
- a new optional `descriptionDetail` input on the shared `PageHeader`, hidden by
  `@media (width < 40rem)`.

**Tech Stack:** Angular 21, Angular Material 21, SCSS container and media queries, Vitest + jsdom,
Playwright (`frontend/a11y/`).

**Spec:** `docs/superpowers/specs/2026-12-20-orders-list-on-phone-design.md`. Read it first; it has
the approaches, the reasons and a text sketch.

## Global Constraints

- Only `frontend/` changes. The orchestrator dispatches the `frontend-engineer` (root `CLAUDE.md`,
  "Orchestration and delegation"). No backend, `acceptance-tests/` or Gherkin change.
- Read `frontend/CLAUDE.md` ("Phones", the `/orders` section, "Accessibility") and the
  `cablan-design-system` skill first.
- `make lint-styles` rules:
  - tokens only;
  - no `.mat-`, `.cdk-` or `::ng-deep` selector;
  - no `!important`;
  - logical properties only.
- No new token. If one is missing, stop and report.
- Exact copy:
  - phone hint «برای دیدن جزئیات هر سفارش روی کارت آن بزنید.»;
  - desktop hint unchanged, «برای مشاهده جزئیات هر سفارش روی ردیف آن کلیک کنید.»;
  - description «هر سفارش و کدهای MI تخصیص‌یافته به آن»;
  - detail «؛ آنالیز روزانه فقط با همین کدها ثبت می‌شود».
- Accessible names and roles stay:
  - «تعریف سفارش» is one button, in the header's DOM;
  - «جزئیات سفارش <n>» buttons, whose cell text is exactly the order number;
  - no `(click)` on a `tr`.
- «تعریف سفارش» and its bar exist only for `canManageOrders` roles (System Admin, Management,
  Factory Manager), as today.
- Nothing visible changes on a desktop.
- Done = `make run-guardrails` green, or a full CI run on the wip branch. The shared
  `ui/page-header` means choosing the full acceptance suite. Report what `make acceptance-scope`
  printed.

## Review Focus

1. **A tap on the arrow itself** must open the details, like anywhere else on the card. *Test:*
   Task 2, `tapping the arrow opens the order's details`.
2. **A long product name** must not run under the arrow. *Test:* Task 2,
   `orders cards show an arrow at the end edge`, which checks that the products list's box ends
   before the arrow starts.
3. **A reader role** (for example the reporter) must get no pinned bar, no empty fixed strip and no
   reserved space. *Test:* Task 1, `gives a reader no pinned bar`.
4. **Scrolled to the end of a list**, the paginator and the last card must stay clear of the
   pinned bar and the back-to-top bar. *Test:* Task 2, `«تعریف سفارش» stays at the bottom of a
   phone`, which checks that the button is hit at its centre after scrolling to the end. The
   existing no-sideways-scroll audit covers width.
5. **Focus after deleting an order** still lands on «تعریف سفارش», now in the pinned bar. *Test:*
   the existing orders-page unit test of the delete flow stays green, unchanged.

---

### Task 1: The DOM: arrow, two hints, pinned bar, description detail

**Files:**
- Modify: `frontend/src/app/ui/page-header/page-header.ts`, `page-header.scss`
- Test: `frontend/src/app/ui/page-header/page-header.spec.ts`
- Modify: `frontend/src/app/features/orders/orders-page.ts`, `orders-page.scss`
- Test: `frontend/src/app/features/orders/orders-page.spec.ts`

**Interfaces:**
- Consumes: the `Icon` directive (`appIcon="next"`), `.pinned-actions` / `.pinned-actions__bar`
  from `styles/_pinned-actions.scss`.
- Produces:
  - `PageHeader.descriptionDetail = input<string>()`, rendered as
    `span.page-header__description-detail` inside `p.page-header__description`;
  - classes `.order-chevron`, `.orders-hint__pointer`, `.orders-hint__touch`.

  Task 2 measures these classes.

- [ ] **Step 1: Write the failing unit tests**

In `page-header.spec.ts`:
- `renders the description detail right after the description, in the same paragraph`: with
  `description="الف"` and `descriptionDetail="؛ ب"`, the `p.page-header__description` text is
  exactly `الف؛ ب` (no space). It has one child `span.page-header__description-detail` whose text
  is `؛ ب`.
- `renders no detail span without a detail`: with `description` only, there is no
  `.page-header__description-detail`.

In `orders-page.spec.ts`, keep `HINT` as the desktop sentence and add
`TOUCH_HINT = 'برای دیدن جزئیات هر سفارش روی کارت آن بزنید.'`:
- `says how to see an order's details, for a table and for cards`: `.orders-hint__pointer` text is
  `HINT` and `.orders-hint__touch` text is `TOUCH_HINT`. Neither is present when no order is
  defined (extend the existing empty-list test with `TOUCH_HINT`).
- `marks each card with a decorative arrow`: every row's `td.mat-column-orderNumber` has one
  `mat-icon.order-chevron` with `aria-hidden="true"`, outside the `.order-select` button. The
  cell's text is still exactly the order number (`shownOrders` unchanged).
- `pins «تعریف سفارش» for a writer`: as `Role.management`, the «تعریف سفارش» button's closest
  `.pinned-actions__bar` exists. Its closest `.page` has the class `pinned-actions`. There is
  exactly one button named «تعریف سفارش».
- `gives a reader no pinned bar`: as `Role.reporter`, there is no `.pinned-actions__bar`, and
  `.page` lacks `pinned-actions`.
- `shortens its description on a phone, keeping the full sentence on a desktop`: the page header's
  description paragraph text is
  `هر سفارش و کدهای MI تخصیص‌یافته به آن؛ آنالیز روزانه فقط با همین کدها ثبت می‌شود`, and its
  `.page-header__description-detail` text is `؛ آنالیز روزانه فقط با همین کدها ثبت می‌شود`.

- [ ] **Step 2: Run them to see them fail**

Run: `make run-unit-tests`
Expected: the new tests FAIL (no detail input, no spans, no icon, no bar). Existing tests PASS.

- [ ] **Step 3: Add `descriptionDetail` to `PageHeader`**

Put `readonly descriptionDetail = input<string>();` on the component. Render the span inside the
description `<p>`, right after `{{ text }}`, with no whitespace between them in the template. In
`page-header.scss`, add `@media (width < 40rem) { .page-header__description-detail { display: none; } }`.
Extend the component's doc comment with one sentence: the detail is the part of the description
that steps aside on a phone.

- [ ] **Step 4: Change `orders-page.ts`**

- Page column: `class="page stack"` and `[class.pinned-actions]="canManage()"`.
- Page header: `description="هر سفارش و کدهای MI تخصیص‌یافته به آن"` and
  `descriptionDetail="؛ آنالیز روزانه فقط با همین کدها ثبت می‌شود"`.
- Actions: `@if (canManage()) { <div ngProjectAs="[pageHeaderActions]" class="pinned-actions__bar">…the existing button, unchanged…</div> }`.
  Add a comment: in the header on a wide column, pinned to the bottom of the screen on a phone.
- Hint: `<p class="orders-hint"><span class="orders-hint__pointer">…</span><span class="orders-hint__touch">…</span></p>`
  with the exact copy.
- `orderNumber` cell: after the button, add `<mat-icon appIcon="next" class="order-chevron" />`.
- Update the class doc comment: the arrow, the two hints, and the pinned «تعریف سفارش».

- [ ] **Step 5: Change `orders-page.scss`**

- Outside any query: `.order-chevron { display: none; }` and `.orders-hint__touch { display: none; }`.
- In `@container stacked-table (width < 40rem)`:
  - `.orders-hint__pointer { display: none; }` and `.orders-hint__touch { display: inline; }`;
  - `.order-chevron`: `display: block; position: absolute; inset-inline-end: var(--cablan-space-4); inset-block-start: 50%; translate: 0 -50%; pointer-events: none; color: var(--mat-sys-on-surface-variant);`;
  - `tr[mat-row] { padding-inline-end: calc(var(--cablan-space-4) + var(--cablan-space-6)); }`.

- [ ] **Step 6: Run the unit tests to see them pass**

Run: `make run-unit-tests`
Expected: all PASS, including the existing delete-flow focus test and every other orders spec.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/app/ui/page-header frontend/src/app/features/orders/orders-page.ts \
  frontend/src/app/features/orders/orders-page.scss frontend/src/app/features/orders/orders-page.spec.ts
git commit -m "feat(orders): phone list shows card arrows, a tap hint, a pinned «تعریف سفارش» and a short description"
```

### Task 2: Measure it in the browser, look at it, document it

**Files:**
- Test: `frontend/a11y/accessibility.spec.ts`
- Modify: `frontend/CLAUDE.md`, `frontend/.claude/skills/cablan-design-system/SKILL.md`

**Interfaces:**
- Consumes: Task 1's classes. In the a11y spec: `seedAuthenticatedPage` (a System Admin, so a
  writer), `phone` (375×812), the `**/api/orders` stub (`SO-9999`, `ORD-5002`), the
  `openOrderDetails` helper, and the dialog names «جزئیات سفارش SO-9999» and «تعریف سفارش».
- Produces: nothing.

- [ ] **Step 1: Write the browser checks**

Inside `test.describe('on a phone, portrait', …)`, light scheme, `page.goto('/orders')`, first
`tbody tr` visible:

`orders cards show an arrow at the end edge at 375px`:
- For the first row: `.order-chevron` is visible.
- Its box is inside the row's box.
- Its `left` minus the row's `left` is less than 48. RTL: the end edge is the left.
- Its vertical centre is within 4px of the row's vertical centre.
- `ul.products`'s box `left` is at least the chevron's `right`.

`tapping the arrow opens the order's details at 375px`:
- `page.mouse.click` at the first row's `.order-chevron` centre.
- Expect `getByRole('dialog', { name: 'جزئیات سفارش SO-9999', exact: true })` to be visible.

`orders hint speaks of cards at 375px`:
- `getByText('برای دیدن جزئیات هر سفارش روی کارت آن بزنید.')` is visible.
- `getByText('برای مشاهده جزئیات هر سفارش روی ردیف آن کلیک کنید.')` is hidden.

`orders description is one short sentence at 375px`:
- The `p.page-header__description` `innerText`, trimmed, is exactly
  `هر سفارش و کدهای MI تخصیص‌یافته به آن`.

`«تعریف سفارش» stays at the bottom of a phone at 375px`:
- Scroll the page to its end (`window.scrollTo(0, document.body.scrollHeight)`).
- `getByRole('button', { name: 'تعریف سفارش', exact: true })`'s box has `bottom` at most
  `window.innerHeight`, `top` at least `window.innerHeight - 128`, and `height` at least 48.
- `document.elementFromPoint` at its centre is inside it.
- Clicking it shows `getByRole('dialog', { name: 'تعریف سفارش' })`.

Outside the phone block (desktop default):

`orders list is unchanged on a desktop`:
- `.order-chevron` is hidden.
- The pointer hint is visible and the touch hint is hidden.
- The description's `innerText` is the full sentence
  `هر سفارش و کدهای MI تخصیص‌یافته به آن؛ آنالیز روزانه فقط با همین کدها ثبت می‌شود`.
- «تعریف سفارش»'s box `bottom` is above the first `tbody tr`'s `top`, so it is in the header.

- [ ] **Step 2: Run them**

Run: `make lint-accessibility`
Expected: all new tests PASS, and every existing route passes in both schemes and at both widths,
including `/orders` at 375px with no sideways scroll. If the arrow is hidden under the row's hit
area or clipped, give `.order-chevron` a `z-index` (keep `pointer-events: none`) and re-run.

- [ ] **Step 3: Look at it**

With the `run` skill and the browser tools (`frontend/CLAUDE.md`, "Skills"):

- At 375px in both schemes, as the System Admin: the arrow, the hint, the short description, and
  the pinned button after scrolling, also while the back-to-top bar shows. Search for something
  with no match: no hint and no arrows show, and the pinned button stays.
- As a reader (a reporter user in the dev stack): no bar.
- At 1280px: the page looks as on `main`.

Choose the arrow's size by eye (spec, "Left to the builder"), using tokens only.

- [ ] **Step 4: Update the docs**

In `frontend/CLAUDE.md`:

- The `/orders` bullet. The hint is two sentences, switched by the cards' container query. On a
  phone each card shows an `aria-hidden` `next` arrow beside the order-number button. It is
  `pointer-events: none`, so the row's single hit area still takes the tap. For writers,
  «تعریف سفارش» sits in a `.pinned-actions__bar` on a `.pinned-actions` column (readers get
  neither).
- "Phones". The pinned-actions bullet names `/orders`' «تعریف سفارش» beside the QC scan. Add a
  bullet: `PageHeader`'s optional `descriptionDetail` is the part of the description that steps
  aside below 40rem of viewport.
- The browser-gate list: `/orders`' phone list (arrow, hint, description, pinned button) and its
  desktop guard are measured.

If the `cablan-design-system` skill describes the page header, add one line on
`descriptionDetail`.

- [ ] **Step 5: Lint, format, unit tests**

Run: `make lint-styles && make format && make lint && make run-unit-tests`
Expected: all green. If not, run `make fix-violations` and re-run.

- [ ] **Step 6: Commit**

```bash
git add frontend/a11y/accessibility.spec.ts frontend/CLAUDE.md frontend/.claude/skills/cablan-design-system/SKILL.md
git commit -m "test(orders): measure the phone list's arrow, hint, description and pinned button"
```

### Task 3: Guardrails

**Files:** none.

- [ ] **Step 1: Acceptance scope**

Run: `make acceptance-scope`
Expected: a floor, probably `all` because of the shared `ui/page-header`. Record it.

- [ ] **Step 2: Guardrails**

Run: `make run-guardrails`, or, under `CABLAN_HEAVY_CHECKS_IN_CI`, a full CI run on the wip branch.
Expected: all ten checks green. The orders scenarios still find «تعریف سفارش» and
«جزئیات سفارش <n>» by role and name. Report the floor, the run and its link.
