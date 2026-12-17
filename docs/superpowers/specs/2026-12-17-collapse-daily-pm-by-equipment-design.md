# The daily PM list, equipment first

Plan: [implementation plan](../plans/2026-12-17-collapse-daily-pm-by-equipment.md)

## Intent

`/pm-schedule/daily` («برنامه روزانه PM») shows every activity of every machine, one below the other.
The inspector can't see at a glance which machines have work today. The stakeholder wants the machines
first, and each machine's activities on a click.

## Agreed behaviour

- The page opens as a closed list of the equipment that has due or overdue work today.
- Each line gives the number of today's activities and the number of overdue ones.
- Equipment with overdue work comes first.
- A click opens an equipment's activities under it, and another click closes them. Several can be open
  at once.
- After «ثبت انجام» the equipment stays open, so the rest of its work can be recorded. When it has no
  work left, it leaves the list.

## Today

[daily-pm-schedule-page.ts](../../../frontend/src/app/features/pm-schedule/daily-pm-schedule-page.ts)
already groups the API's rows by equipment. Each equipment is a framed box, always open, with its name,
«N فعالیت برای انجام», a red «M عقب افتاده» when there is any, and one table per specialty. Boxes follow
the API's order. After a recording, the list is read again while the old rows stay on screen.

## Non-goals

- Changes to which work is due or overdue, who sees the page, or the tables inside an equipment: their
  columns, specialty groups, row order and «ثبت انجام».
- A search, a filter, an "open all" button, or remembering what was open after leaving the page.
- Changes to the API or data.

Anti-goal: an equipment that closes by itself while its work is being recorded.

## Approaches

1. **Material's accordion, `mat-accordion multi` with one panel per equipment (chosen).** The product
   page already lists its records this way, and the design system names it for the purpose. Keyboard
   use, the open/closed state for screen readers and several open panels come with it. Its header is a
   button, so the equipment's name is no longer a heading. Screen readers reach it as a button instead.
2. **Keep today's boxes and add our own toggle button.** The name could stay a heading, but the project
   would maintain its own accordion next to Material's, for one page.
3. **A table of equipment whose rows expand.** The numbers would line up in columns. It would put
   tables with buttons inside a table, which folds badly into cards on a phone.

## Design

- **Order.** Equipment with at least one overdue activity first, then the rest. Each part keeps the
  API's order. The rule is applied on every read, so an equipment whose last overdue activity was just
  recorded moves down among the others, still open.
- **Header.** Name, «N فعالیت برای انجام», «M عقب افتاده». The overdue number is always written, as
  agreed. It is a red pill with its icon when there is any, and plain secondary text when it is «۰».
- **Content.** Exactly today's specialty groups and tables, drawn when the equipment is first opened.
- **What is open** is kept in the page by equipment id, and not only in the panels. A failed read
  replaces the list with an error, and after «تلاش دوباره» the same equipment is open again.
- The sheet's title, its count of today's activities, the loading bar, the errors and «امروز کار
  سررسیده یا عقب افتاده‌ای نیست.» stay as they are.

## Technical decisions

- **The order is made in the browser.** The page already does the grouping and counting, and holds all
  of today's rows. The API's order stays as it is for anything else that reads it.
- **The specialty headings become `h3`.** With the equipment's `h3` gone, `h4` would skip a level. No
  other page uses the `h4` form of the shared specialty group, so that option is removed.
- **The acceptance suite opens what it reads.** The existing steps read every row or click «ثبت انجام»
  right away. «… مشاهده می کند» will open every equipment and then read. The new «… باز می کند» opens
  nothing. The existing wording doesn't change.
- **The accessibility gate also opens an equipment.** Otherwise it would see only closed panels, and no
  longer check the tables.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/maintenance-management/daily-pm-schedule.feature | rule | "برنامه روزانه در نگاه اول فقط تجهیزات دارای کار امروز را با تعداد کارهایشان نشان می دهد و تجهیزات دارای کار عقب افتاده بالاتر می آیند" | new | - | - |
| acceptance-tests/specs/maintenance-management/daily-pm-schedule.feature | rule | "فعالیت های هر تجهیز با انتخاب آن تجهیز در برنامه روزانه باز می شوند و پس از ثبت انجام باز می مانند" | new | - | - |

The scenarios are in
[daily-pm-schedule.feature](../../../acceptance-tests/specs/maintenance-management/daily-pm-schedule.feature).

## Risks

- A step that says work is *not* in the list would pass on a closed list without checking anything.
  Opening every equipment first prevents that.
- Nothing here was run. That a panel stays open through a re-read comes from reading the code, and a
  unit test proves it.

## Verification

- Open the page: only equipment names and numbers are visible, the ones with overdue work on top.
- Open two machines: both stay open. Click one again: it closes.
- Record one of a machine's two activities: it stays open with the other one. Record that too: the
  machine leaves the list.
- Closed and open, the page passes axe in both colour schemes, and doesn't scroll sideways on a phone.

## Left to the builder

Class names, and the exact look of the header within the design system.

## Decided by the technical person

None.
