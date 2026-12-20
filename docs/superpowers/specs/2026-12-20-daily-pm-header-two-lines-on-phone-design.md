# Daily PM list: every equipment header on two lines on a phone

Task: `daily-pm-header-two-lines-on-phone`. Plan: [implementation plan](../plans/2026-12-20-daily-pm-header-two-lines-on-phone.md).
Follows [the arrow alignment](2026-12-19-daily-pm-header-arrow-alignment-design.md) (issue #162).

## Intent and why

Issue #162 gave every equipment header on «برنامه روزانه PM» (`/pm-schedule/daily`) two parts: the
name, which grows, and the `.equipment-tasks__sums` group («N فعالیت برای انجام» and «M عقب افتاده»),
which is pinned to the end (left) edge with a fixed gap before Material's expand arrow. The sums
drop to a second line only **when they don't fit**. The stakeholder looked at it on staging on a
phone. Short names gave one-line headers and longer names gave two-line ones, so the list looks
uneven. They chose that, on a phone, **every** header is two lines. They turned down the
alternative of truncating long names with «…», because similar names could then be confused.

## What was agreed with the stakeholder

- On a phone and any other narrow page, every equipment header has two lines, whatever the name's
  length. Line one holds only the name. Line two holds «N فعالیت برای انجام» and the «M عقب افتاده»
  box, at the end (left) edge beside the arrow, with the same fixed gap to the arrow as today.
- The name is never truncated and never gets «…». A name too long for one line wraps inside the name
  part, and the counts still come under it.
- On a computer nothing changes: name, counts and arrow stay on one line, as on staging now.
- No change to texts, colours, equipment order, or opening and closing.

## Goals, non-goals, anti-goals

- **Goals:** below the narrow threshold, every header is name-line + counts-line, the counts
  end-aligned with issue #162's fixed gap. At and above it, issue #162's layout is untouched.
- **Non-goals:** other pages' expansion panels. The tables inside a panel. Any wording.
- **Anti-goals:**
  - truncating or ellipsising the name
  - a media query on the viewport, which would ignore the drawer
  - changing DOM order, classes or the header's accessible name
  - `.mat-*` selectors or `::ng-deep`

## Constraints

- Design-system gate (`make lint-styles`): tokens and logical properties only, no Material
  internals.
- "Phone" must mean the same thing as the rest of the page. The page column is the
  `pinned-actions` inline-size container (`frontend/src/styles/_pinned-actions.scss`). Below
  `40rem` of it, the scan button is pinned to the bottom and data sheets fold into cards. The
  header should switch at the same point, so the page has one notion of narrow.
- jsdom evaluates no container queries, so a unit test can't see the layout. The structure the rule
  relies on (title, then the sums group, as siblings in `.equipment-tasks__head`) is already pinned
  by the page spec case «keeps the counts together after the name, for the end edge».

## Approaches

1. **Container query on the page column that gives the title the whole first line (chosen).** In
   `pm-schedule-page.scss`, `@container pinned-actions (width < 40rem) { .equipment-tasks__title {
   flex-basis: 100%; } }`. The head already wraps. With the title taking 100% of the line, the sums
   group always starts a second line, and its existing `margin-inline-start: auto` keeps it at the
   end edge. A long name still wraps inside the title (`overflow-wrap: anywhere` stays). It is one
   declaration, with the same threshold and container as the pinned scan bar
   (`page-header.scss` queries this container the same way). Trade-off: the threshold is the
   column's 40rem, not "phone" literally. A very narrow desktop column also gets two lines, which
   the agreement covers ("any other narrow page").
2. **Viewport media query** (`@media (width < 40rem)`). Simpler to read, but it disagrees with the
   rest of the page: a laptop with the drawer open could have a folded table and pinned button
   but one-line headers, or the other way round. Rejected.
3. **Always stack the head as a column on narrow widths** (`flex-direction: column;
   align-items: stretch`, with the sums `align-self: flex-end`). Same look, but it rewrites the
   head's layout model only for phones and adds more rules to keep in step with issue #162's
   styles. Rejected in favour of the one-declaration change.

## Technical decisions

- **The threshold is `@container pinned-actions (width < 40rem)`**, the page column's existing
  container and breakpoint. Reason: one notion of narrow per page, and the drawer counts.
- **The rule is `flex-basis: 100%` on `.equipment-tasks__title`** inside that query. Nothing else
  changes. The sums group's `margin-inline-start: auto`, `justify-content: flex-end` and the head's
  `padding-inline-end: var(--cablan-space-3)` (the gap to the arrow) are reused as they are.
- **No new unit test for the layout.** jsdom can't evaluate container queries. The existing structure
  test stays and is the guard. The result is checked in a real browser at 375px and 1280px.
- **Docs:** extend the issue #158/#162 sentence in `frontend/CLAUDE.md` (Maintenance →
  `/pm-schedule/daily`) and the component doc comment. Below 40rem of the page column every header
  is two lines, name over the end-aligned sums.

## Decided by the technical person

None.

## Left to the builder

- Where the `@container` block sits in `pm-schedule-page.scss`: next to the `.equipment-tasks__*`
  rules, with a one-line comment saying why.
