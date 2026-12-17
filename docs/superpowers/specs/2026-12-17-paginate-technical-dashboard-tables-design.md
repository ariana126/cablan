# Shorter tables on the technical dashboard

Plan: [implementation plan](../plans/2026-12-17-paginate-technical-dashboard-tables.md)

## Intent

On `/pm-dashboard` («داشبورد مدیریتی فنی») the tables are stacked, and two of them draw every row. To
reach a lower table, the visitor has to scroll past all the rows of the ones above it.

## Agreed behaviour

- The dashboard stays one page.
- «بیشترین عقب افتادگی» and «برنامه هفت روز آینده» show 10 rows at a time. The visitor can change that
  to 20 or 50.
- A table of 10 rows or fewer shows no paging controls.
- «فعالیت های نیازمند پیگیری» already has pages and doesn't change.
- The figures and charts are still calculated from all the data.

## Today

[pm-dashboard-page.ts](../../../frontend/src/app/features/pm-dashboard/pm-dashboard-page.ts) reads
everything in one request, and
[its template](../../../frontend/src/app/features/pm-dashboard/pm-dashboard-page.html) binds the two
tables straight to the answer's lists. The API puts no limit on either list: one row per equipment with
overdue work, and one per activity due in the next seven days. The figures come ready from the API, so
none is counted from these tables. The last answer stays on screen while the next one loads.

## Non-goals

- Tabs, or a different order of the panels.
- Sorting or searching in the two tables.
- Changes to
  [the follow-up table](../../../frontend/src/app/features/pm-dashboard/pm-follow-up-sheet.ts), its
  25, 50 and 100 rows included.
- Remembering the page or its size after leaving the dashboard.

Anti-goal: losing one's place in a table because the dashboard was refreshed.

## Approaches

1. **Page the rows in the browser with the shared `PagedRows` (chosen).** The task "paginate-long-lists"
   ([its design](2026-12-17-paginate-long-lists-design.md)) introduces it for lists that are read whole,
   which these are. It already has the sizes 10, 20 and 50 and hides the controls for 10 rows or fewer.
2. **Copy the follow-up table's own paging code.** It works, but the same page logic would then exist
   three times on one page.
3. **Page on the server.** One request answers every panel, so that all of them stand on the same
   "today". Separate paged requests would break that, for lists that are small to send.

## Design

Each of the two tables gets its own `PagedRows`, starting at 10 rows, and an `app-rows-paginator` under
the table, inside its panel. They page independently.

- Choosing another «بازه زمانی» or «تجهیز» returns both to the first page and keeps their size.
- «به‌روزرسانی», and the re-read after «ثبت انجام», keep the page. If it no longer exists, the last one
  that does is shown.
- The order of the rows, the empty messages, «پیگیری» and the links to the folders stay as they are.

## Technical decisions

- **`PagedRows` takes an optional initial page size.** It starts at 20 for the long lists. The task
  "tab-equipment-folders" needs the same option. Whichever task is built first creates it, and the plan
  covers each case.
- **The filters restart the pages, the data doesn't.** The follow-up table on the same page already
  follows this rule.
- **No Gherkin.** This is how tables are drawn. No business rule, order, figure or permission changes.
- **No API, data or dependency changes.**

## Risks

- The acceptance suite reads the rows of both tables as drawn. Its scenarios have only a few rows, so
  they fit on the first page, but they have to be run.
- Up to three paginators are on the page. Each is inside its own named region, which tells them apart.

## Verification

- With 25 rows in each table, both show 10, and paging one to its last 5 rows leaves the other alone.
- With 10 rows there is no paginator, with 11 there is.
- The cards, figures and charts are the same on every page of the tables.
- From page 2, «به‌روزرسانی» stays on page 2, and another equipment starts from the first page.
- With paginators shown, the dashboard passes axe in both colour schemes, also at phone width, and
  doesn't scroll sideways there.

## Left to the builder

The spacing between a table and its paginator, within the design system.

## Decided by the technical person

None.
