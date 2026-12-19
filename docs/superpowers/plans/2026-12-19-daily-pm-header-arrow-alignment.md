# Daily PM header: arrow and counts alignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In every equipment header of `/pm-schedule/daily`, keep «N فعالیت برای انجام» and «M عقب افتاده» together at the end (left) edge, with a fixed small gap before Material's expand arrow, whatever the name's length and on phones.

**Architecture:** Frontend only, layout only. Wrap the two count spans in one `.equipment-tasks__sums` group. The title grows, and the group is pushed to the end edge with `margin-inline-start: auto`. A `padding-inline-end` on the header content is the fixed gap to the arrow. DOM order, classes and the accessible name stay the same.

**Tech Stack:** Angular 21, Angular Material 21 (`mat-expansion-panel`), SCSS with design tokens, Vitest + jsdom.

**Spec:** [docs/superpowers/specs/2026-12-19-daily-pm-header-arrow-alignment-design.md](../specs/2026-12-19-daily-pm-header-arrow-alignment-design.md)

## Global Constraints

- The main session orchestrates. `frontend/` changes go to the `frontend-engineer` sub-agent, told to read `frontend/CLAUDE.md` (root `CLAUDE.md`, "Orchestration and delegation").
- Before writing styles, invoke `cablan-design-system`, as `frontend/CLAUDE.md` requires for anything that renders.
- Tokens only (`--cablan-space-*`), logical properties only, no `.mat-*` / `.cdk-*` / `::ng-deep` selector, no inline styles (`make lint-styles`).
- Keep the DOM order title → count → overdue, the classes `.equipment-tasks__title`, `.equipment-tasks__count`, `.equipment-tasks__overdue`, `.equipment-tasks__overdue--any`, and the `&ngsp;` separators. The header's accessible name must not change.
- No text, colour, count or ordering change. No Gherkin change: no business rule changes.
- Done means `make run-guardrails` is green, or a green scoped CI run under the root `CLAUDE.md` "Definition of done" rules.

## Review Focus

- A very long equipment name at 375px. The name wraps inside its part, the counts go to their own line at the end edge, and the arrow is fully visible, not touching the pill. This is checked by eye (Task 1, Step 7). jsdom can't measure it.
- A short name on a 1280px window. The counts sit at the end edge next to the arrow, with no wide gap. Checked by eye (Task 1, Step 7).
- «۰ عقب افتاده» (no pill) next to a red pill in the next row. Both rows keep the same gap to the arrow. Checked by eye (Task 1, Step 7).
- An open panel: the header keeps the same layout when expanded. Checked by eye (Task 1, Step 7).
- The accessible name stays "name count overdue". Pinned by the existing page spec «sums up the work in the header» plus the new structure test (Task 1, Step 1), and by the a11y gate.

---

### Task 1: End-aligned sums group in the daily list's equipment header

**Files:**
- Modify: `frontend/src/app/features/pm-schedule/daily-pm-schedule-page.ts` (template of `mat-expansion-panel-header`, and the class doc comment's issue #158 paragraph)
- Modify: `frontend/src/app/features/pm-schedule/pm-schedule-page.scss` (`.equipment-tasks__head`, `.equipment-tasks__title`, new `.equipment-tasks__sums`)
- Modify: `frontend/CLAUDE.md` (Maintenance → `/pm-schedule/daily` (issue #158) bullet: mention the end-aligned `.equipment-tasks__sums` group and the fixed gap to the arrow)
- Test: `frontend/src/app/features/pm-schedule/daily-pm-schedule-page.spec.ts`

**Interfaces:**
- Consumes: nothing new.
- Produces: the CSS class `.equipment-tasks__sums`, a `<span>` that is a direct child of `.equipment-tasks__head`, after `.equipment-tasks__title`, holding `.equipment-tasks__count` then `.equipment-tasks__overdue`.

- [ ] **Step 1: Write the failing test** in the spec's `describe('the list of equipment')`:

```ts
it('keeps the counts together after the name, for the end edge', async () => {
  const { root } = await loaded(TASKS);
  const head = panel(root, 'اکسترودر 1')!.querySelector('.equipment-tasks__head')!;
  const sums = head.querySelector(':scope > .equipment-tasks__sums')!;

  expect(sums).not.toBeNull();
  expect(head.querySelector(':scope > .equipment-tasks__title')!.nextElementSibling).toBe(sums);
  expect(Array.from(sums.children).map((child) => child.className.split(' ')[0])).toEqual([
    'equipment-tasks__count',
    'equipment-tasks__overdue',
  ]);
  expect(texts([head])).toEqual(['اکسترودر 1 ۲ فعالیت برای انجام ۱ عقب افتاده']);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `make frontend/run-unit-tests`
Expected: the new test fails (`sums` is null). Every other test passes.

- [ ] **Step 3: Change the template.** Inside `.equipment-tasks__head`, keep the title span, then `&ngsp;`, then `<span class="equipment-tasks__sums">` wrapping the existing count span, `&ngsp;`, and the existing overdue span (its `@if` glyph and classes unchanged). No other template change.

- [ ] **Step 4: Change the styles** in `pm-schedule-page.scss`, as the spec's "Technical decisions" give them:
  - `.equipment-tasks__head`: add `padding-inline-end: var(--cablan-space-3)`. Keep everything else.
  - `.equipment-tasks__title`: add `flex: 1 1 auto`.
  - New `.equipment-tasks__sums`: `display: inline-flex; flex: 0 0 auto; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: var(--cablan-space-1) var(--cablan-space-3); margin-inline-start: auto;`. Add a one-line comment saying why: pinned to the end edge beside the arrow, on one line or wrapped.
  - If stylelint refuses `margin-inline-start: auto`, use the spec's fallback and record it in the spec's "Technical decisions".

- [ ] **Step 5: Run the unit tests and style/lint checks**

Run: `make frontend/run-unit-tests && make lint-styles && make lint && make format`
Expected: all pass, the new test included.

- [ ] **Step 6: Update docs.** Add one sentence about the end-aligned sums group and the fixed gap to the arrow to the component doc comment's issue #158 paragraph and to the `frontend/CLAUDE.md` bullet. Run `make fix-format` to keep `frontend/CLAUDE.md` Prettier-clean.

- [ ] **Step 7: Look at it in a real browser** (`run` + `anthropic-skills:chrome-browser`, as `frontend/CLAUDE.md` asks). Use a day with at least three pieces of equipment: one with a short name, one with a name long enough to wrap at 375px, and one with «۰ عقب افتاده». Check at 1280px (drawer open) and 375px, both colour schemes. Expected for each of these:
  - every row's counts end at the same distance from its arrow
  - no wide gap after a short name
  - the counts drop below a long name but stay at the end edge
  - the arrow is fully visible and vertically centred
  - an opened panel's header looks the same
  
  Use a tall viewport, not `fullPage`, at desktop width.

- [ ] **Step 8: Commit**

```bash
git add -- frontend/src/app/features/pm-schedule/daily-pm-schedule-page.ts frontend/src/app/features/pm-schedule/pm-schedule-page.scss frontend/src/app/features/pm-schedule/daily-pm-schedule-page.spec.ts frontend/CLAUDE.md
git commit -m "fix(pm-schedule): daily list headers keep their counts beside the arrow"
```

### Task 2: Guardrails

**Files:** none.

- [ ] **Step 1: Run the full mirror of CI**

Run: `make run-guardrails`
Expected: every check green. `lint-accessibility` still grades the daily page with «اکسترودر نمونه» opened. In the acceptance suite, `maintenance-management` (daily PM schedule) still passes.

If `CABLAN_HEAVY_CHECKS_IN_CI` is set on this machine, run the light checks locally instead. Then dispatch `ci-scoped.yml` with at least the floor that `make acceptance-scope` prints. Report the floor, any added areas with reasons, and the run link in the report and the commit body, as the root `CLAUDE.md` requires.
