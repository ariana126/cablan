# Pages for the long lists

Plan: [implementation plan](../plans/2026-12-17-paginate-long-lists.md)

## Intent

Nine list pages draw every row at once. As the data grows, so does the page, and the stakeholder has
to scroll through all of it. Other lists in the product, such as the daily BOMs, already have pages.
These nine should work the same way.

| List | Path | Component |
| --- | --- | --- |
| سفارشات | `/orders` | [orders-page.ts](../../../frontend/src/app/features/orders/orders-page.ts) |
| مواد اولیه | `/materials` | [materials-page.ts](../../../frontend/src/app/features/materials/materials-page.ts) |
| اجزا | `/components` | [components-page.ts](../../../frontend/src/app/features/components/components-page.ts) |
| روش تولید | `/manufacturing-instructions` | [manufacturing-instructions-page.ts](../../../frontend/src/app/features/manufacturing-instructions/manufacturing-instructions-page.ts) |
| تجهیزات | `/equipment` | [equipment-page.ts](../../../frontend/src/app/features/equipment/equipment-page.ts) |
| فعالیت‌های PM | `/maintenance-activities` | [maintenance-activities-page.ts](../../../frontend/src/app/features/maintenance-activities/maintenance-activities-page.ts) |
| فعالیت‌های QC | `/qc-activities` | [qc-activities-page.ts](../../../frontend/src/app/features/qc-activities/qc-activities-page.ts) |
| کاربران | `/users` | [users-page.ts](../../../frontend/src/app/features/users/users-page.ts) |
| پیش‌فاکتورها | `/finance/proformas` | [proformas-page.ts](../../../frontend/src/app/features/finance/proformas-page.ts) |

## Agreed behaviour

- A list shows 20 rows at a time. The visitor can change that to 10 or 50.
- A list of 10 rows or fewer shows no paging controls.
- Where a list has a search, it looks through every row, not only the page on screen, and its results
  start from the first page.
- The order of rows and who may see or do what don't change.

## Today

Each page reads its whole list in one request and keeps it in the browser. Eight of them have a
search box, which filters the rows there; `/maintenance-activities` also has a «تخصص» filter. The
pro-formas have neither. All nine draw one `mat-table` inside `app-data-sheet`, which has a slot for a
paginator (`[sheetFooter]`). The Persian labels of `mat-paginator` are already registered for the
whole app.

[table-view.ts](../../../frontend/src/app/features/qc-executions/table-view.ts) does sorting and
paging in the browser for the QC dashboard. It returns to the first page whenever its rows change.

## Non-goals

- The other tables with no pages: the PM and QC histories and the technical dashboard are separate
  tasks.
- Sorting, new filters, or a search for the pro-formas.
- Remembering the page or its size after leaving the list.
- Jumping to a record that was just registered. It takes its usual place in the order.

Anti-goal: losing one's place. Someone who edits a row on page 3 should still be on page 3 afterwards.

## Approaches

1. **Page the rows in the browser, through one shared piece (chosen).** The whole list is already
   there and the search works on it, so "search every row" holds by itself. No API changes. The
   request stays as large as today, which is not what was reported.
2. **Page on the server, as `/boms` does.** Smaller answers, but nine endpoints would need paging and
   a search that folds Persian letters as the browser's does. Several of these endpoints also fill
   pickers that need the whole list, and Nosa's pro-formas are read live. It is far more work and risk
   for the same result on screen.
3. **Reuse `TableView`.** Its return to the first page on any new rows suits a dashboard. Here the list
   is read again after every edit, so it would break the anti-goal. It also brings sorting, which
   these lists don't have.

## Design

Two small units in `frontend/src/app/ui/paged-rows/`:

- **`PagedRows<T>`**, a plain class over signals. It takes the filtered rows and a signal of what the
  visitor searched or filtered by. It gives the rows of the current page.
  - It starts with 20 rows a page and offers 10, 20 and 50.
  - A changed search or filter returns to the first page.
  - New rows under the same search keep the page. If that page no longer exists, for example after
    deleting its only row, the last existing page is shown.
- **`app-rows-paginator`**, which draws `mat-paginator` for a `PagedRows`, and nothing while there are
  10 rows or fewer.

Each page gives its filtered rows to a `PagedRows`, its table draws `pageRows()`, and the paginator
goes in the sheet's footer. The «N نتیجه» count, the empty states and the details dialog of an order
keep using the whole list.

While a list is read again after a change, its rows stay in memory, so the paginator and the page
stay in place. If the read fails, there are no rows and no paginator, only the error message.

## Technical decisions

- **"10 rows or fewer" counts the rows found by the search**, since those are what the list shows. A
  list of 15 shows the controls even though 20 fit on a page, because 10 can be chosen.
- **The page size is kept while the visitor stays on the list**, also through searches.
- **`TableView` stays as it is.** Its rule about returning to the first page is different on purpose,
  and changing the QC dashboard is outside this task.
- **The shared files are in `ui/`**, because nine features use them. All nine pages are lazy, so the
  paginator doesn't enter the initial bundle; the plan checks the budget.
- **No Gherkin.** This is how lists are drawn. No business rule, order or permission changes.
- **No API, data or dependency changes.**

## Risks

The acceptance suite may look for a row that is now on a second page. It empties its data between
scenarios, so lists longer than 20 rows are unlikely, but the suite has to run for every area these
pages belong to.

## Verification

On each of the nine lists:

- with 25 records, the first 20 are shown in today's order, and the next page has the other 5;
- with 10 records there is no paginator, with 11 there is;
- searching from page 2 for a record on page 1, or the reverse, finds it and shows it on the first
  page;
- editing a record on page 2 leaves the visitor on page 2;
- the count shows all the results, not the number on the page.

A list with its paginator passes axe in both colour schemes, also at phone width, and doesn't scroll
sideways there.

## Left to the builder

The order in which the pages are changed, and how each page's spec builds its 25 records.

## Decided by the technical person

None.
