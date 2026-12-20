# Readable cards for every list on a phone — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a phone, every stacked list row becomes a framed card. The row's first cell is its bold
title, every other cell shows its label above a full-width value, and the row actions sit in a footer.
Desktop doesn't change.

**Architecture:** CSS only, in the shared stacked-table partial, inside its existing
`@container stacked-table (width < 40rem)` block. The table's DOM, roles, names and order stay as
they are, so the acceptance suite and screen readers see the same page. A browser check in the
accessibility gate's phone block grades the layout (jsdom has no layout).

**Tech Stack:** Angular 21 + Angular Material 21 (M3 tokens), SCSS container queries, Playwright
(`frontend/a11y/`).

**Spec:** `docs/superpowers/specs/2026-12-20-phone-list-cards-design.md`. Read it first; it has the
approaches and the reasons.

## Global Constraints

- Only `frontend/` changes. The orchestrator dispatches the `frontend-engineer` (root `CLAUDE.md`,
  "Orchestration and delegation"). No backend change, no `acceptance-tests/` change, no Gherkin
  change.
- Read `frontend/CLAUDE.md` ("Phones", "Accessibility") and the `cablan-design-system` skill before
  writing CSS.
- Tokens only (`make lint-styles`): `--cablan-space-*`, `--mat-sys-outline-variant`,
  `--mat-sys-corner-medium`, the data sheet's own surface token, `--cablan-weight-semibold`,
  `--cablan-table-header`, `--cablan-data`. No literal colour, spacing, radius or type value. No
  new token: if one is missing, stop and report.
- Logical properties only. No `.mat-*` selector, no `::ng-deep`.
- Never change a table's markup, never reorder with CSS `order`, never change the 40rem threshold
  or anything above it (including `/boms`' 58rem and 64rem steps).
- The sortable header `th[aria-sort]` stays visible on a phone.
- Done = `make run-guardrails` green, or a full CI run (shared frontend styles: choose the full
  acceptance suite).

## Review Focus

1. **The whole-row click target on `/orders` and `/products`** (issue #114). A tap anywhere on the
   card must still open the details. A frame, padding or `position` change on `tr` must not shrink
   or detach the first cell's row-wide hit area. *Test:* Task 1, step 1, `orders card is tappable
   across its width`.
2. **A long unbroken value** (a product name or code with no spaces) must wrap inside the card,
   with no sideways scroll at 375px. The existing `expectNoSidewaysScroll` covers every route. Keep
   `min-inline-size: 0` and `overflow-wrap` behaviour on the value.
3. **A first cell that holds a control** (the orders list's `order-select` button, a checklist's
   checkbox, the PM recording dialog's checkbox) keeps working and stays focusable. Its text is only
   emphasised. *Test:* covered by the existing phone audits of `/pm-schedule/daily`'s recording
   dialog and the QC dialogs (axe and no sideways scroll). Look at them by eye in Task 2.
4. **A table whose actions column is its only unlabelled cell.** The footer divider must not appear
   on a labelled cell, and a table with no actions column gets no empty footer. *Test:* Task 1,
   step 1, `actions cell is the card footer`.
5. **Dark scheme.** Frame, divider and title must keep contrast in both schemes. The phone audits
   already run per colour scheme (axe `color-contrast`).

---

### Task 1: Titled cards in the stacked layout

**Files:**
- Modify: `frontend/src/styles/_stacked-table.scss`
- Modify: `frontend/src/app/ui/stacked-table/stacked-table.ts` (doc comment only)
- Modify: `frontend/CLAUDE.md` ("Phones" bullet "Tables fold into cards", and the line in
  "`make lint-accessibility` — the browser gate" that says the phone run is the only place stacked
  tables are graded: add that the card layout is checked there too)
- Modify: `frontend/.claude/skills/cablan-design-system/SKILL.md` (the "Tables on a phone fold into
  cards" bullet)
- Test: `frontend/a11y/accessibility.spec.ts` (inside `test.describe('on a phone, portrait', …)`,
  plus one desktop test outside it)

**Interfaces:**
- Consumes: the existing `seedAuthenticatedPage(page)`, the `phone` viewport, the `**/api/orders`
  stub (orders `SO-9999` and `ORD-5002`), and the existing stubs of whichever route below has an
  actions column.
- Produces: nothing other tasks call.

- [ ] **Step 1: Write the failing browser checks**

In the phone block, one `test` per check, each running `seedAuthenticatedPage(page)` and then
`page.goto(...)`, and waiting for the first `tbody tr` to be visible. Use the light scheme only:
contrast is already graded per scheme.

`stacked list rows are titled cards at 375px` on `/orders`:
- Use `page.evaluate` over the first two `tbody tr` of the orders table.
- The first cell's `getComputedStyle(td, '::before').content` is `'none'`.
- The computed `font-weight` of the text inside the first cell's `bdi.cell-id` is `>= 600`.
- In the «محصول» cell (the second `td`), `ul.products`'s `getBoundingClientRect().width` is at
  least the cell's `clientWidth` minus 1. The value spans the full width, not a 3/5 track.
- Each `tr` has a computed `border-block-start-width` and `border-inline-start-width` of `'1px'`.
- The second row's `top` minus the first row's `bottom` is `> 0`. There is a gap between cards.

`orders card is tappable across its width` on `/orders`:
- `page.mouse.click` at a point inside the first row's box near its inline end, away from the order
  number text, for example 10px from the far edge, vertically centred.
- Expect `page.getByRole('dialog', { name: 'جزئیات سفارش SO-9999', exact: true })` to be visible.

`actions cell is the card footer` on a route whose table has a `.visually-hidden` actions header
and stubbed rows: `/users` if its stub returns users, otherwise `/equipment` or `/materials`. Pick
the first that has rows in the stubs.
- In the first row, the last `td` has no `data-label` and a computed `border-block-start-width` of
  `'1px'`.
- No labelled `td` in that row has a `border-block-start-width` other than `'0px'`.

Outside the phone block (default desktop viewport), `stacked list stays a table on a desktop` on
`/orders`:
- `thead th` «شماره سفارش» is visible (`toBeVisible()`).
- The first `tbody tr`'s computed `display` is `'table-row'`.

- [ ] **Step 2: Run them to see them fail**

Run: `make lint-accessibility` (or the frontend's Playwright run filtered to these titles, if its
`Makefile` offers a grep variable).
Expected: the three phone checks FAIL (`::before` content is the label, the value is narrower than
the cell, `tr` has no inline border, and the actions cell has no top border). The desktop check and
`orders card is tappable across its width` may already PASS. They are guards.

- [ ] **Step 3: Restyle the container-query block in `_stacked-table.scss`**

Inside `@container stacked-table (width < 40rem)` only:
- `tbody`: a vertical stack (`display: flex; flex-direction: column`) with `gap:
  var(--cablan-space-3)` and inline/block padding `var(--cablan-space-3)`.
- `tbody tr`: a full 1px `--mat-sys-outline-variant` border, `border-radius:
  var(--mat-sys-corner-medium)`, the data sheet's surface background, padding `var(--cablan-space-3)
  var(--cablan-space-4)`, and `gap: var(--cablan-space-2)` between cells. Remove the old
  bottom-only rule and its `:last-child` exception.
- `tbody td[data-label]`: one column (label, then value), `gap: var(--cablan-space-1)`. The
  `::before` label keeps its colour and `--cablan-table-header` font.
- `tbody td:first-child[data-label]`: `::before { content: none; }`, the value semibold
  (`font-weight: var(--cablan-weight-semibold)`, inherited by a button or `bdi` inside), and
  `padding-block-end: var(--cablan-space-2)`.
- `tbody td:not([data-label])`: keep `display: block`, and add `border-block-start: 1px solid
  var(--mat-sys-outline-variant)` and `padding-block-start: var(--cablan-space-2)`.
- Keep `.cell-end { margin-inline-start: 0 }` and everything for `thead`.
- If the row-wide hit area of `/orders` or `/products` (issue #114, the first cell's button) is
  anchored with `position: relative` on `tr`, keep that anchoring so it covers the whole card.
  Check where it is defined (`orders-page.scss`, `product-table`'s stylesheet) before you change
  `tr`.

Update the file's header comment and the `StackedTable` doc comment. They should describe titled
cards: the first labelled cell is the title without its label, other cells show the label above the
value, and the unlabelled cell is the footer.

- [ ] **Step 4: Run the checks to see them pass**

Run: `make lint-accessibility`
Expected: all four new tests PASS, and every existing route still passes at both widths and in both
schemes, with no sideways scroll.

- [ ] **Step 5: Update the docs**

- `frontend/CLAUDE.md` "Phones": the bullet now says each row becomes a framed card whose first
  labelled cell is its bold title (no label shown), with other cells as label over full-width
  value, and the unlabelled actions cell as a divided footer. Add: a table whose first column isn't
  its identifier reads oddly as a card, so put the identifier first.
- The browser-gate line: the phone run also checks the card layout on `/orders`.
- `cablan-design-system` SKILL "Tables on a phone fold into cards": the same description, with
  "keep the row's identifier as the first column".

- [ ] **Step 6: Lint, format, unit tests**

Run: `make lint-styles && make format && make lint && make run-unit-tests`
Expected: all green. `stacked-table.spec.ts` is unchanged and still passes. If not green, run
`make fix-violations` and re-run.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/styles/_stacked-table.scss frontend/src/app/ui/stacked-table/stacked-table.ts \
  frontend/a11y/accessibility.spec.ts frontend/CLAUDE.md frontend/.claude/skills/cablan-design-system/SKILL.md
git commit -m "feat(stacked-table): phone list rows are titled cards with labels above values"
```

### Task 2: Look at it, then the guardrails

**Files:** none, unless the look reveals a fix inside `_stacked-table.scss`. In that case amend
Task 1's work with a new commit.

- [ ] **Step 1: Look at the rendered pages at 375px, both schemes**

Use the `run` skill and the browser tools (`frontend/CLAUDE.md`, "Skills"). Look at `/orders`,
`/boms`, `/products`, `/users`, `/equipment`, `/standard-boms`, `/pm-schedule/daily` with an
equipment open, and `/qc-inspection`. Check each against the spec's text sketch: bold title,
label above full-width value, framed cards with a gap, actions in a footer. Sorting headers
must still be visible where a sheet has them. Then open `/orders` and `/boms` at 1280px: they must be
unchanged tables.
Expected: as described. Note any table that reads badly as a card (an import preview, a dense
dialog table) in the report as a candidate for its page's own task. Don't fix it here (spec, "Left
to the builder").

- [ ] **Step 2: Choose the title type by eye**

If semibold `--cablan-data` looks too weak as a title, use the design system's next type step meant
for emphasis, if one exists. Re-run `make lint-styles && make lint-accessibility` after any change.

- [ ] **Step 3: Guardrails**

Run: `make run-guardrails`, or, under `CABLAN_HEAVY_CHECKS_IN_CI`, a full CI run on the wip branch.
Shared frontend styles call for the full acceptance suite.
Expected: all ten checks green. Report the run, and confirm that no acceptance locator broke (the
DOM is unchanged).
