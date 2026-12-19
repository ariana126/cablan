# Daily PM list: a fixed place for the arrow and the counts in each equipment's header

Task: `daily-pm-header-arrow-alignment`. Plan: [implementation plan](../plans/2026-12-19-daily-pm-header-arrow-alignment.md).
Builds on [the collapsed daily list](2026-12-17-collapse-daily-pm-by-equipment-design.md) (issue #158).

## Intent and why

On «برنامه روزانه PM» (`/pm-schedule/daily`) each equipment is a closed `mat-expansion-panel`. Its
header holds the equipment's name, «N فعالیت برای انجام» and «M عقب افتاده» (a red pill when M > 0).
Material's expand arrow (the indicator) is the last thing in the header.

The stakeholder reported, on staging, that the arrow's position next to the overdue box isn't right.
All three header items sit in one wrapping flex row
([daily-pm-schedule-page.ts](../../../frontend/src/app/features/pm-schedule/daily-pm-schedule-page.ts),
`.equipment-tasks__head` in
[pm-schedule-page.scss](../../../frontend/src/app/features/pm-schedule/pm-schedule-page.scss)), so
where the counts land depends on how long the name is:

- **Short name:** the counts follow the name from the start (right) edge, and a wide empty gap
  separates the overdue pill from the arrow at the end (left) edge.
- **Long name / phone:** the row wraps, the counts move to a second line, and the overdue pill ends
  up pressed against the arrow, so the arrow can't be seen.

As a result rows look untidy and people lose the arrow.

## What was agreed with the stakeholder

- Each header has two fixed parts. The **name** is at the start (right) edge and takes all the
  remaining room. A long name wraps inside its own part.
- **«N فعالیت برای انجام» and the «M عقب افتاده» box always sit together at the end (left) edge,
  just before the arrow**, with one small fixed gap between the box and the arrow.
- So in every row the counts and the arrows line up under each other, whatever the name's length.
- **On a phone**, when there isn't room, the counts drop below the name, but they stay at the end
  edge with the same gap to the arrow. The arrow stays vertically centred in the header.
- Layout only: no change to what is shown, the counts' wording, the overdue pill's look, the order
  of the equipment, or opening and closing.

## Goals, non-goals, anti-goals

- **Goals:** the counts are always end-aligned against the arrow with a constant gap, on desktop
  and at 360–390px. The arrow is always fully visible.
- **Non-goals:** changing texts, colours, counts, ordering, the tables inside a panel, or other
  pages that use expansion panels (`/pm-plans`' archive panel, the dashboard's «جدول روند»).
- **Anti-goals:** a fixed width for the counts or the name. That would break wrapping on a phone
  (frontend CLAUDE.md, "Everything else wraps"). Changing the header's accessible name or DOM order.
  Renaming the `.equipment-tasks__*` classes that the page spec relies on. Any `.mat-*` selector
  or `::ng-deep`, which the design-system gate forbids.

## Constraints

- Design-system gate (`make lint-styles`): tokens only (`--cablan-space-*`), logical properties
  only, no `.mat-*`/`::ng-deep`, no inline styles.
- RTL: "start" is right, "end" is left. Use logical properties only (`margin-inline-start`,
  `justify-content: flex-end`), which mirror themselves.
- **Markup contract:** the header's accessible name is its text content in DOM order: name, then
  count, then overdue. The acceptance suite and the page spec find a panel by
  `.equipment-tasks__title` and read `.equipment-tasks__count` / `.equipment-tasks__overdue`. The
  DOM order and those classes must stay as they are. The page spec's `texts()` collapses
  whitespace, and the `&ngsp;` separators must stay so the words don't run together.
- jsdom can't measure layout. The visual result has to be checked in a real browser.

## Approaches

1. **Group the counts and push the group to the end edge (chosen).** Wrap `.equipment-tasks__count`
   and `.equipment-tasks__overdue` in one new `<span class="equipment-tasks__sums">`. In the
   header's flex row the title grows (`flex: 1 1 auto`). The group gets `margin-inline-start: auto`,
   doesn't shrink, and lays out its two items in a row of its own that wraps and is justified to the
   end. When everything fits on one line, the group sits at the end edge. When the row wraps, the
   group goes to its own line, and the auto margin still pushes it to the end edge. A fixed
   `padding-inline-end` on the header content sets the gap to the arrow. Trade-offs: one extra
   wrapper element, but the DOM order and the accessible name stay the same. Pure CSS on our own
   classes.
2. **CSS grid on the header content** (`grid-template-columns: minmax(0, 1fr) auto`, with a
   container query that stacks the two parts below a breakpoint). This gives the same result on
   desktop. But the wrap point becomes a hard-coded breakpoint instead of "when it doesn't fit".
   An in-between width could then squeeze a long name to a few characters per line. It also needs a
   container on a Material-owned element. Rejected.
3. **Move the arrow to the start edge, before the name** (Material's `togglePosition="before"`).
   This removes the gap problem, but it isn't what the stakeholder agreed to (the arrow stays at the
   end, right after the counts). It would also change every reader's habit. Rejected.

## Technical decisions

- **New wrapper `.equipment-tasks__sums`** around the count and the overdue spans. Its parts stay in
  the same order, joined by `&ngsp;`. An `&ngsp;` also stays between the title and the wrapper, so
  the header's text and accessible name don't change.
- **`.equipment-tasks__head`** keeps `display: flex; flex-wrap: wrap; align-items: center` and its
  gap. It gains `padding-inline-end: var(--cablan-space-3)` as the fixed gap between the overdue
  pill (or plain text at «۰») and the arrow. Reason: Material's own spacing before the indicator
  isn't ours to style without a `.mat-*` selector. Padding on our own element is.
- **`.equipment-tasks__title`**: `flex: 1 1 auto` (keeps `min-inline-size: 0` and
  `overflow-wrap: anywhere`), so the name takes the free room and wraps inside it.
- **`.equipment-tasks__sums`**: `display: inline-flex; flex: 0 0 auto; flex-wrap: wrap;
  justify-content: flex-end; align-items: center; gap: var(--cablan-space-1) var(--cablan-space-3);
  margin-inline-start: auto`. The auto margin keeps it at the end edge on both one-line and wrapped
  headers. Its own wrap only matters on very narrow columns, where the two counts may stack, still
  end-aligned. If stylelint refuses `auto` as a margin value (it shouldn't, since it isn't a length),
  use `justify-content: space-between` on the head plus `justify-content: flex-end` and
  `flex-grow` on the group, and record that here.
- **Vertical centring:** Material centres the indicator in the header already (`align-items: center`
  on the header). The header stays `height: auto` (the existing `expansion-overrides`), so a
  two-line header keeps the arrow at mid-height. Nothing to add. Check it in the browser.
- **Unit test:** a page-spec case asserting that the count and the overdue elements are children
  of one `.equipment-tasks__sums`, which comes after the title. It pins the structure the layout
  depends on. The layout itself is checked by eye at 1280px and 375px.
- **Docs:** update the issue #158 paragraph in `frontend/CLAUDE.md` (Maintenance, `/pm-schedule/daily`)
  and the component's doc comment to mention the end-aligned sums group.

## Decided by the technical person

None.

## Left to the builder

- The exact token for the gap to the arrow (`--cablan-space-3` proposed; `--cablan-space-2` is fine
  if it reads better next to Material's own indicator padding). It must be the same in every row.
- Whether the sums group's inner gap matches the head's (proposed: yes).
