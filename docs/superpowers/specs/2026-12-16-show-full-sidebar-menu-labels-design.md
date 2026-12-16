# Show full labels in the sidebar menu

Plan: [implementation plan](../plans/2026-12-16-show-full-sidebar-menu-labels.md)

## Intent

The stakeholder reported that the product classification menu «نصفه نمایش داده میشه» in the sidebar.
The entry «طبقه‌بندی محصولات», under «اطلاعات پایه», doesn't fit its row in the navigation drawer, so
its end is cut off. We read "half shown" as this cut-off label; the agreed card says so. Nobody has
looked at the rendered page in this design: the cause below comes from reading the code.

A person must be able to read the whole name of every entry.

## Today

- The drawer is in [app-shell.ts](../../../frontend/src/app/ui/app-shell/app-shell.ts) and
  [app-shell.scss](../../../frontend/src/app/ui/app-shell/app-shell.scss). It is 15rem wide when
  pinned (60rem viewports and up) and 17.5rem when it floats over the page.
- `.entry__label` hides its overflow with an ellipsis, and Material's list item sets
  `white-space: nowrap` around it. A label longer than its row is therefore cut.
- The row height is fixed by Material's `list-item-one-line-container-height`: 40px at the top level,
  36px inside a group. A second line would not fit.
- Labels come from [navigation.ts](../../../frontend/src/app/core/identity/navigation.ts). A comment
  in the stylesheet records that other labels were cut for the same reason before.

## Goals

- «طبقه‌بندی محصولات» is shown in full, on a computer and on a phone.
- A label that doesn't fit on one line continues on the next, for every page and category in the
  drawer, including ones added later.
- No label is cut or overlaps another entry.

## Non-goals

- Drawer width, entry names, order, icons and roles don't change.
- The toolbar breadcrumb keeps its ellipsis. It is a different element, and it was not reported.

Anti-goal: short entries becoming taller or looser. One-line rows stay 40px and 36px.

## Approaches

1. **Wrap the label and let the row grow (chosen).** It fixes every entry, current and future, and
   leaves the page its width. A long entry's row is taller than the others.
2. **Widen the drawer.** Every row stays on one line, but each page loses width. `/boms` is tuned to
   fit a 1280px window with the 15rem drawer open, and the next longer name would be cut again.
3. **Keep the ellipsis and add a tooltip.** It is the smallest change, but the name is still cut on
   screen, and a tooltip doesn't serve a phone well.

The stakeholder was told that names wrap and the drawer isn't widened, and agreed to it on the card.

## Design

- Every drawer link and category button carries a class of ours, `entry`, and every label, category
  labels included, uses `entry__label`.
- `entry__label` sets `white-space: normal` and `overflow-wrap: anywhere`, with no hidden overflow or
  ellipsis. It may shrink (`min-inline-size: 0`), so it wraps inside its row.
- In the drawer, Material's row height token is `auto`. `entry` has a minimum height of 40px, or 36px
  inside a group, and 4px of block padding so that two lines don't touch the row's edges.
- The icon and the chevron keep their size and are centred against the label, as today.
- Wrapped lines start at the same edge, the right one in Persian.

## Technical decisions

- **`auto` through `mat.list-overrides`, plus our own minimum height.** The design-system gate bans
  Material's internal selectors, and the token is the supported way to change the height. Setting
  `lines` on the list item was rejected: Material then gives it another fixed height and styles plain
  content as secondary text.
- **The override is scoped to the drawer.** The global 40px in
  [_overrides.scss](../../../frontend/src/styles/_overrides.scss) stays for any other list.
- **One `text-align: start` with a line-level stylelint exemption.** A native button centres its text,
  which would centre a category's second line. The gate bans the whole property to stop physical
  values, although its own message recommends this logical one. The exemption gives its reason and
  leaves the rule as it is.
- **The check runs in a real browser**, in
  [accessibility.spec.ts](../../../frontend/a11y/accessibility.spec.ts). jsdom has no layout, and this
  file already holds layout checks that axe doesn't make. It measures the real labels, then replaces
  them with a long name to cover future entries.
- **No Gherkin.** This is how the menu is drawn; no business rule changes.

No data, API, permission or dependency changes.

## Verification

At 1280px (pinned) and 375px (floating), as a System Admin with every category open:

- no label overflows its own box or its row, and no row overlaps the next;
- with every label replaced by a long name, the same holds, each label takes more than one line, and
  its lines share their start edge;
- one-line rows are still 40px at the top level and 36px inside a group.

Someone also looks at the rendered drawer at both widths, in the light and dark schemes.

## Left to the builder

Exact class names and where the check sits in the spec file, as long as the behaviour above holds.

## Decided by the technical person

None.
