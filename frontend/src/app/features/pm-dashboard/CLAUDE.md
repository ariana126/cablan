# «داشبورد مدیریتی فنی» (`/pm-dashboard`)

**Read [pm-plans/CLAUDE.md](../pm-plans/CLAUDE.md) first**: the shared maintenance rules. Design:
`docs/superpowers/specs/2026-11-01-technical-management-dashboard-design.md`.

- **One request answers every panel**, so all stand on the API's one "today". The page derives no figure.
- **«سررسید امروز» and «عقب افتاده» count only `recordable` rows**, so the follow-up table filters by it too, or a
  card and its rows wouldn't add up. It doesn't mean that they can be recorded here: that takes a scan.
- **The charts are built by hand, here and in `qc-executions/`; don't add a chart library.** They draw to a canvas
  or write colours inline, so they can take neither the `light-dark()` tokens `make lint-styles` demands nor the
  colour scheme.
- **The theme has no pair of colours safe for colour blindness**, so a series also differs by its stroke and marker,
  and the legend shows both.
- **The trend's plot is `aria-hidden`; «جدول روند» is its text alternative** and the keyboard's way in. What a point
  does, its row must do too.
- An SVG knows no direction, so the lines' x is mirrored by hand. The markers use `inset-inline-start`.
- Each panel has a row to itself: at half width its table fell under 40rem and folded into cards on a desktop.

## Markup that must not change

Browser tests outside this project find these by role, name and position.

- **A card's name starts with its title, and its first number is its figure.** Keep the `&ngsp;` between the spans:
  Angular drops plain whitespace there, and «سررسید امروز۱» matches nothing. A note has no digit before the figure.
- **Each panel is a `<section>` named by its `h2`** (`aria-labelledby`), and is found by that name.
- «عملکرد PM» and «پوشش برنامه PM» give their figures as one `<dl>` each. A `dt`'s text is exactly the label, so an
  explanation goes in the icon button's tooltip.
- **The links under «فاقد برنامه» are in the DOM only while it is open**: whether they are there decides whether to
  click.
