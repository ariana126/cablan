# Daily PM header: two lines on a phone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a narrow page column (below 40rem), every equipment header on `/pm-schedule/daily` is two lines: the name alone on the first, and the counts on the second, at the end (left) edge beside the arrow. Wide columns keep today's one-line header.

**Architecture:** Frontend only, CSS only. One `@container pinned-actions (width < 40rem)` rule gives `.equipment-tasks__title` `flex-basis: 100%`. Issue #162's existing sums group (`margin-inline-start: auto`, end-justified) and the head's fixed end padding then put the counts on line two, end-aligned, with the same gap to the arrow.

**Tech Stack:** Angular 21, Angular Material 21 expansion panels, SCSS container queries, design tokens.

**Spec:** [docs/superpowers/specs/2026-12-20-daily-pm-header-two-lines-on-phone-design.md](../specs/2026-12-20-daily-pm-header-two-lines-on-phone-design.md)

## Global Constraints

- The main session orchestrates. The `frontend/` change goes to the `frontend-engineer` sub-agent, told to read `frontend/CLAUDE.md` (root `CLAUDE.md`, "Orchestration and delegation").
- Before touching the stylesheet, invoke `cablan-design-system`.
- The threshold is exactly `@container pinned-actions (width < 40rem)`, the page column's container from `frontend/src/styles/_pinned-actions.scss`. Not a media query.
- Never truncate or ellipsise the name. Keep `overflow-wrap: anywhere` on the title.
- Keep the DOM, classes, `&ngsp;` separators and the header's accessible name exactly as they are. Use no `.mat-*` / `::ng-deep` selector and no hand-authored values (`make lint-styles`).
- At 40rem of column and wider, the header looks exactly as it does today.
- No Gherkin change: no business rule changes.
- Done means `make run-guardrails` is green, or a green scoped CI run under the root `CLAUDE.md` "Definition of done".

## Review Focus

jsdom evaluates no container queries, so these are checked by eye in Task 1, Step 4:

- A short name on a phone (375px). It is on its own line, and the counts are on line two at the end edge, not after the name.
- A name longer than one line on a phone. It wraps inside the name part, never with «…», and the counts come under the last name line.
- Rows with «۰ عقب افتاده» (no pill) and with a red pill on a phone. Both keep the same gap to the arrow, and the arrow is vertically centred in the taller header.
- 1280px with the drawer open, and a column just over 40rem. Headers stay one line, exactly as before.
- An opened panel on a phone keeps the two-line header.

The existing page spec case «keeps the counts together after the name, for the end edge» pins the structure the rule depends on. It must stay green, unchanged.

---

### Task 1: Two-line equipment headers below 40rem of page column

**Files:**
- Modify: `frontend/src/app/features/pm-schedule/pm-schedule-page.scss`: add the container rule right after `.equipment-tasks__sums`
- Modify: `frontend/src/app/features/pm-schedule/daily-pm-schedule-page.ts`: one sentence in the class doc comment's issue #158/#162 paragraph
- Modify: `frontend/CLAUDE.md`: one sentence in the Maintenance → `/pm-schedule/daily` (issue #158) bullet
- Test: `frontend/src/app/features/pm-schedule/daily-pm-schedule-page.spec.ts` is unchanged. It has to stay green.

**Interfaces:**
- Consumes: `.equipment-tasks__head`, `.equipment-tasks__title`, `.equipment-tasks__sums` (issue #162), and the `pinned-actions` container on the page's `.page` column.
- Produces: nothing other code relies on.

- [ ] **Step 1: Add the rule** in `pm-schedule-page.scss`, after `.equipment-tasks__sums`, with a one-line comment: on a narrow column every header is the name over its counts, so all rows share one shape.

```scss
@container pinned-actions (width < 40rem) {
  .equipment-tasks__title {
    flex-basis: 100%;
  }
}
```

- [ ] **Step 2: Update the docs.** Add one sentence to the component doc comment and to the `frontend/CLAUDE.md` bullet: below 40rem of the page column (the `pinned-actions` container) every equipment header is two lines, the name over the end-aligned counts, and the name is never truncated. Then run `make fix-format`.

- [ ] **Step 3: Run the checks**

Run: `make frontend/run-unit-tests && make lint-styles && make lint && make format`
Expected: all pass. «keeps the counts together after the name, for the end edge» and the other daily-page cases are green.

- [ ] **Step 4: Look at it in a real browser** (`run` + `anthropic-skills:chrome-browser`, or headless Chromium with stubbed API data if the extension isn't available). Show a day with:
  - a short name
  - a name long enough to need two lines at 375px
  - one row with «۰ عقب افتاده»
  - one row with a red pill

  Check at 375px, at a column just under and just over 40rem, and at 1280px with the drawer open, in light and dark. Expected: every Review Focus line holds. Below 40rem all headers have the same shape, and the gap from counts to arrow is the same 12px in every row. At 40rem and wider, headers are one line as before. Use a tall viewport, not `fullPage`, at desktop width.

- [ ] **Step 5: Commit**

```bash
git add -- frontend/src/app/features/pm-schedule/pm-schedule-page.scss frontend/src/app/features/pm-schedule/daily-pm-schedule-page.ts frontend/CLAUDE.md
git commit -m "fix(pm-schedule): daily list headers are two lines on a narrow column"
```

### Task 2: Guardrails

**Files:** none.

- [ ] **Step 1: Run the full mirror of CI**

Run: `make run-guardrails`
Expected: every check green, including `lint-accessibility` and the acceptance suite's `maintenance-management` area.

If `CABLAN_HEAVY_CHECKS_IN_CI` is set, run the light checks locally instead. Then dispatch `ci-scoped.yml` with at least the floor that `make acceptance-scope` prints. Report the floor, any added areas with reasons, and the run link in the report and the commit body.
