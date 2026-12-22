# Desktop: sticky list bar and page actions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On screens at 60rem and wider, once a list's bar has scrolled past the app bar, the bar
(title, count, search, filters, sheet actions) stays fixed under the app bar while its sheet is on
screen. The page header's own action buttons ride at the bar's inline end.

**Architecture:** A root service, `ListBarStickiness`, keeps a registry of the `app-data-sheet`s
and the one `app-page-header` actions slot inside `main`. It reads their geometry once per frame on
scroll and resize, and a pure function decides which sheet (at most one) is stuck. `DataSheet` and
`PageHeader` read the service's signals and switch their own elements to `position: fixed` through
host classes and CSS variables. Each control stays one element in its own DOM place.

**Tech Stack:** Angular 21 (signals, zoneless), Angular Material 21 / CDK (`BreakpointObserver`,
`Directionality`), SCSS with the design-system gate, Vitest on jsdom, Playwright a11y gate.

**Spec:** [design](../specs/2026-12-22-desktop-sticky-page-actions-and-filters-design.md). Read
it first, and read `frontend/CLAUDE.md` before touching the frontend.

## Global Constraints

- Applies only while `(min-width: 60rem)` matches. This is the same query as `WIDE` in
  `frontend/src/app/ui/app-shell/app-shell.ts`. Below it nothing renders differently.
- The app bar is 56px: `--cablan-app-bar-height` in CSS and `APP_BAR_HEIGHT_PX` (import it from
  `ui/app-shell/top-bar-reveal.ts`) in TypeScript. Never write a third 56.
- Only sheets and headers that are descendants of `main` take part. Dialogs never do.
- One element per control. No copies of buttons, no DOM moves, no change to DOM order or
  accessible names.
- The stuck bar uses `z-index: 1` and `background-color: var(--mat-sys-surface-container-lowest)`,
  with no shadow. The design-system gate rules out `.mat-*` selectors, physical properties,
  hand-written values and inline `styles:`. Use logical properties and `--cablan-space-*` tokens.
- `/boms`' `.filter-bar` (date range) and `[sheetChips]` are not part of the band.
- No Gherkin, no API or dependency changes.
- Done means `make run-guardrails` is green at the repo root, plus a full acceptance run, because
  this is shared code (root `CLAUDE.md`, "Definition of done").

## Review Focus

1. **Window resized or drawer toggled while stuck.** The band must follow the sheet's new inline
   position and width at once. Pinned by Task 2's "re-reads on section resize" test.
2. **Navigating away while stuck.** `--cablan-stuck-band-height` must not survive on `<html>` into
   the next page. Pinned by Task 2's "clears the variable when the last sheet unregisters" test.
3. **Crossing below 60rem while stuck.** Nothing may stay fixed. Pinned by Task 2's "narrow means
   nothing stuck" test.
4. **A page whose header has no actions** (a reader on `/orders`). The bar must not reserve empty
   room. Pinned by Task 4's "empty slot is not registered" test.
5. **The last rows of a sheet followed by another sheet.** The first band must leave before the
   second one arrives, with no overlap. Pinned by Task 1's bottom-edge test and Task 5's
   customer-account check.

---

### Task 1: the stuck decision

**Files:**
- Create: `frontend/src/app/ui/list-bar-stickiness/stuck-sheet.ts`
- Test: `frontend/src/app/ui/list-bar-stickiness/stuck-sheet.spec.ts`

**Interfaces:**
- Produces: `interface SheetReading { top: number; bottom: number; barHeight: number }` (viewport
  px; `barHeight` is the bar's natural height) and
  `stuckSheetIndex(readings: readonly SheetReading[], appBarHeight: number): number | null`.

- [ ] **Step 1: Write the failing tests** (import from `vitest` explicitly; `appBarHeight` 56,
  `barHeight` 60):
  - `nothing scrolled`: `[{ top: 200, bottom: 1200, barHeight: 60 }]` → `null`
  - `top just past the app bar`: `[{ top: 55, bottom: 1200, barHeight: 60 }]` → `0`
  - `top exactly at the app bar is not stuck`: `top: 56` → `null`
  - `bottom closer than one bar to the app bar`: `[{ top: -900, bottom: 110, barHeight: 60 }]` →
    `null`, and `bottom: 117` → `0`
  - `second sheet reached`: `[{ top: -2000, bottom: 40, … }, { top: 20, bottom: 900, … }]` → `1`
  - `overlap prefers the lower`: two qualifying readings → `1`
  - `empty list` → `null`
- [ ] **Step 2: Run** `cd frontend && make run-unit-tests`. Expected: the new spec fails (module
  not found).
- [ ] **Step 3: Implement.** A sheet qualifies when `top < appBarHeight` and
  `bottom > appBarHeight + barHeight`. Return the last qualifying index.
- [ ] **Step 4: Run** `make run-unit-tests`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): decide which list bar is stuck under the app bar`.

### Task 2: `ListBarStickiness` service and the scroll padding

**Files:**
- Create: `frontend/src/app/ui/list-bar-stickiness/list-bar-stickiness.ts`
- Test: `frontend/src/app/ui/list-bar-stickiness/list-bar-stickiness.spec.ts`
- Modify: `frontend/src/styles/_a11y.scss` (the `html { scroll-padding-block-start }` rule, line 31)

**Interfaces:**
- Consumes: `stuckSheetIndex`, `SheetReading` (Task 1); `APP_BAR_HEIGHT_PX`.
- Produces: `@Injectable({ providedIn: 'root' }) class ListBarStickiness` with these members:
  - `registerSheet(handle: SheetHandle): () => void` (returns its unregister);
  - `registerActions(element: HTMLElement): () => void`;
  - `readonly stuck: Signal<StuckSheet | null>`;
  - `readonly actionsSize: Signal<{ inlineSize: number; blockSize: number } | null>`;
  - `readonly bandHeight: Signal<number>`.

  The types are `interface SheetHandle { section: HTMLElement; bar: HTMLElement }` and
  `interface StuckSheet { handle: SheetHandle; inlineStart: number; inlineEnd: number; inlineSize:
  number; naturalBarHeight: number }`. `inlineStart` and `inlineEnd` are distances in px from the
  viewport's inline-start and inline-end edges, converted from `getBoundingClientRect()` with the
  CDK `Directionality`. Under RTL, `inlineStart = innerWidth - rect.right` and
  `inlineEnd = rect.left`.

- [ ] **Step 1: Write the failing tests.** Stub `getBoundingClientRect` on fake elements. Drive
  readings with `document.dispatchEvent(new Event('scroll'))`, then flush the frame (`vi` fake
  timers, or a `requestAnimationFrame` stub). Stub `BreakpointObserver` to match or not match.
  - `stuck() is the sheet whose section top passed 56`: one handle, section rect `top: 10, bottom:
    1500, left: 300, right: 1260`, bar height 60, `innerWidth` 1280, `dir` rtl → `stuck()` has
    `inlineStart: 20`, `inlineEnd: 300`, `inlineSize: 960`, `naturalBarHeight: 60`.
  - `sets --cablan-stuck-band-height on <html> while stuck`: `'60px'` while stuck, removed after
    scrolling back (`top: 200`).
  - `clears the variable when the last sheet unregisters` while stuck.
  - `narrow means nothing stuck`: breakpoint not matched → `stuck()` is `null` with the same rects,
    and no variable is set.
  - `re-reads on section resize`: change the rect to `left: 60`, fire the `ResizeObserver` callback
    (stub `ResizeObserver` globally; jsdom lacks it) → `inlineEnd` becomes 60.
  - `natural bar height is kept from before sticking`: the bar measures 60 unstuck and 100 stuck →
    `naturalBarHeight` stays 60 and `bandHeight()` becomes 100.
  - `actionsSize() follows the registered element` and is `null` after it unregisters.
- [ ] **Step 2: Run** `make run-unit-tests`. Expected: the new spec fails.
- [ ] **Step 3: Implement.**
  - Use a passive, non-capturing `document` `scroll` listener, plus `resize` and one
    `ResizeObserver` over the registered sections, bars and actions element.
  - Throttle to one `requestAnimationFrame`.
  - Listen only while at least one sheet is registered.
  - Write the `<html>` variable via `document.documentElement.style.setProperty` /
    `removeProperty`.
  - Update a signal only when its value changes.
- [ ] **Step 4: Change `_a11y.scss`** to
  `scroll-padding-block-start: calc(var(--cablan-app-bar-height) + var(--cablan-stuck-band-height, 0px));`.
  `0px` is a fallback inside `var()`. If `make lint-styles` refuses it, use
  `var(--cablan-space-0)` (`0`) and say so in the commit. Update the comment above the rule to
  name the band.
- [ ] **Step 5: Run** `make run-unit-tests && make lint && make lint-styles`. Expected: all green.
- [ ] **Step 6: Commit** `feat(frontend): track the stuck list bar and keep focus clear of it`.

### Task 3: `DataSheet` sticks its bar

**Files:**
- Modify: `frontend/src/app/ui/data-sheet/data-sheet.ts`, `data-sheet.scss`, `data-sheet.spec.ts`

**Interfaces:**
- Consumes: `ListBarStickiness.registerSheet`, `stuck`, `actionsSize` (Task 2).
- Produces: the host class `data-sheet--bar-stuck`, and the host variables
  `--data-sheet-stuck-inline-start`, `--data-sheet-stuck-inline-size` and `--data-sheet-bar-room`
  (`px` strings), and `--data-sheet-actions-room` (a `calc()` string, or `0px` when no actions are
  registered).

- [ ] **Step 1: Write the failing tests** in `data-sheet.spec.ts`, with a stub `ListBarStickiness`
  provided in `TestBed`:
  - `registers when inside main`: host wrapped in `<main>` → `registerSheet` called once with the
    section and `.data-sheet__bar`. Unregister is called on destroy.
  - `never registers outside main`.
  - `marks itself stuck from the service`: set the stub's `stuck` to this sheet's handle with
    `inlineStart: 20, inlineSize: 960, naturalBarHeight: 60` and `actionsSize` `{ inlineSize: 300,
    blockSize: 40 }` → the host has class `data-sheet--bar-stuck`, and these variables:
    - `--data-sheet-stuck-inline-start: 20px`
    - `--data-sheet-stuck-inline-size: 960px`
    - `--data-sheet-bar-room: 60px`
    - `--data-sheet-actions-room: calc(300px + var(--cablan-space-2))` (the gap stays a token,
      never a px literal in TypeScript)
  - `another sheet stuck leaves this one alone`; `no actions means no actions room` (`0px`).
- [ ] **Step 2: Run** `make run-unit-tests`. Expected: fail.
- [ ] **Step 3: Implement.**
  - Register in the constructor using `inject(ElementRef)` and `afterNextRender`, with `viewChild`
    for the section and the bar.
  - Use host bindings `[class.data-sheet--bar-stuck]` and `[style.--data-sheet-…]` from a
    `computed`.
  - In `data-sheet.scss`, under `:host(.data-sheet--bar-stuck)`, add the spec's rules
    (spec § Design › DataSheet):
    - `.data-sheet`: `padding-block-start: var(--data-sheet-bar-room)`.
    - `.data-sheet__bar`:
      - `position: fixed; inset-block-start: var(--cablan-app-bar-height);`
      - `inset-inline-start: var(--data-sheet-stuck-inline-start); inline-size: var(--data-sheet-stuck-inline-size);`
      - `padding-inline-end: calc(var(--cablan-space-4) + var(--data-sheet-actions-room));`
      - `z-index: 1; background-color: var(--mat-sys-surface-container-lowest);`
  - Extend the class comment with one paragraph on the stuck bar.
- [ ] **Step 4: Run** `make run-unit-tests && make lint && make lint-styles && make format`.
  Expected: green.
- [ ] **Step 5: Commit** `feat(frontend): a list's bar stays under the app bar on a desktop`.

### Task 4: `PageHeader` raises its actions into the band

**Files:**
- Modify: `frontend/src/app/ui/page-header/page-header.ts`, `page-header.scss`,
  `page-header.spec.ts`

**Interfaces:**
- Consumes: `ListBarStickiness.registerActions`, `stuck` (Task 2).
- Produces: the host class `page-header--actions-raised`, and the host variables
  `--page-header-raised-inline-end` and `--page-header-room`.

- [ ] **Step 1: Write the failing tests**, with a stub service:
  - `registers a filled actions slot inside main`, and unregisters on destroy.
  - `empty slot is not registered`: no projected `[pageHeaderActions]` → `registerActions` is never
    called.
  - `never registers outside main`.
  - `raises while a sheet is stuck`: stub `stuck` with `inlineEnd: 300`; stub the header's measured
    height as 120 → the host has class `page-header--actions-raised`,
    `--page-header-raised-inline-end` is `calc(300px + var(--cablan-space-4))`, and
    `--page-header-room` is `120px`.
  - `lowers when nothing is stuck`: no class, no variables.
- [ ] **Step 2: Run** `make run-unit-tests`. Expected: fail.
- [ ] **Step 3: Implement.**
  - Measure the header's height when `stuck()` goes from `null` to a value, before the class is
    applied: read it in the effect that sees the change, then set the signal the binding reads.
  - In `page-header.scss`:
    - `:host(.page-header--actions-raised) .page-header` gets
      `min-block-size: var(--page-header-room)`.
    - `:host(.page-header--actions-raised) .page-header__actions` gets
      `position: fixed; z-index: 1; inset-block-start: calc(var(--cablan-app-bar-height) + var(--cablan-space-3)); inset-inline-end: var(--page-header-raised-inline-end);`.
  - Update the component comment.
- [ ] **Step 4: Run** `make run-unit-tests && make lint && make lint-styles && make format`.
  Expected: green.
- [ ] **Step 5: Commit** `feat(frontend): a page's actions join the stuck list bar on a desktop`.

### Task 5: browser gate, documentation, full checks

**Files:**
- Modify: `frontend/a11y/accessibility.spec.ts` (a new `test.describe('on a wide screen, a list's
  bar and the page's actions stay in reach', …)` beside the existing `'on a wide screen, the top
  bar and menu stay in place'` block, reusing its stubs and helpers)
- Modify: `frontend/CLAUDE.md`. Add a paragraph after "The bar and the drawer stay on screen" that
  names this design, `ListBarStickiness`, the two host classes, the `main` scoping, the 60rem
  query, and "fixed, not sticky" with the reason (tabs and the shell clip).

- [ ] **Step 1: Write the browser checks** at 1280×720, signed in as System Admin, with stubbed
  routes long enough to scroll several screens (raise the stubs' page size to 50 where a list pages
  at 20):
  - **`/boms`, scrolled to the end:**
    - the `.data-sheet__bar` box top equals 56;
    - each of «فهرست آنالیزها» (heading), the filter button «شماره سفارش», «خروجی اکسل» and
      «افزودن آنالیز روزانه» is the element hit at its own centre
      (`document.elementFromPoint`, as the existing checks do);
    - clicking «افزودن آنالیز روزانه» opens its dialog;
    - the «اعمال بازه» button is outside the viewport;
    - axe passes in both colour schemes.
  - **`/boms` at scroll 0:** neither host class is present, the bar's and the header actions'
    computed `position` is `static`, and «افزودن آنالیز روزانه» lies inside the page header's box.
  - **`/orders`, scrolled:** «جست‌وجوی سفارش» and «تعریف سفارش» are hit at their own centre.
  - **`/finance/customer-accounts/<code>`, scrolled until the second sheet's top passes 56:** that
    sheet's bar is at 56, and the first sheet carries no `data-sheet--bar-stuck`.
  - **`/pm-plans/e1`:** open «سابقه PM» (`openFolderTab`), scroll, and check that the bar is at 56
    and its inline box matches its section's (±1px). If it doesn't, apply the spec's containing-block
    fallback (Risks) in Task 2's service, with a unit test, before going on.
  - **Tab backwards from a row under the band** on `/boms`: the focused element's top is at or below
    the band's bottom.
  - **At 375×812 on `/boms`, scrolled:** neither class exists anywhere, and the bar is `static`.
- [ ] **Step 2: Run** `cd frontend && make lint-accessibility`. Expected: all pass. (If
  `CABLAN_HEAVY_CHECKS_IN_CI` is set, run `CABLAN_HEAVY_CHECKS_IN_CI= make lint-accessibility`.)
- [ ] **Step 3: Look at it.** Run `make up` and check `/boms`, `/orders` and a pro-forma at 1280px
  and 375px with the browser tool (`frontend/CLAUDE.md`, Skills). The band's first line and the
  raised buttons line up, and nothing jumps when sticking or unsticking.
- [ ] **Step 4: Update `frontend/CLAUDE.md`** as listed above, then run `make format`.
- [ ] **Step 5: Run** `make run-guardrails` at the repo root, then `make run-acceptance-tests` (full
  suite, since this is shared code). Expected: green. A failure where the band covers a target is
  fixed in the band or the scroll padding, never in the scenario.
- [ ] **Step 6: Commit** `test(frontend): pin the sticky list bar in the browser gate` and
  `docs(frontend): describe the sticky list bar`.
