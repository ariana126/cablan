# Tabs in the equipment folders

Plan: [implementation plan](../plans/2026-12-17-tab-equipment-folders.md)

## Intent

An equipment has two folders: the technical one (`/pm-plans/:equipmentId`) and the QC one
(`/qc-equipment/:equipmentId`). Each stacks several tables on one page, with the history last, so
reaching the history means scrolling through every table before it. The stakeholder wants each
section one click away, and the history first.

## Agreed behaviour

- Each section has its own tab, and a folder always opens on its history.

| Folder | Tabs, in order |
| --- | --- |
| Technical | «سابقه PM», «برنامه PM», «فعالیت‌های غیرفعال» |
| QC | «سوابق انجام فعالیت‌ها», «فعالیت‌های QC تجهیز» |

- The equipment's name and status, and the technical folder's summary tiles, stay above the tabs.
- Both histories are paged: 10 rows at a time, or 20 or 50 if the visitor chooses.
- Filters still apply to every record, and survive going to another tab and back.
- The plan and the history are no longer visible together. The stakeholder accepted this.
- The list of records on «پایش بازرسی حین تولید» (`/qc-executions`) is paged the same way.

## Today

- [equipment-folder-page.ts](../../../frontend/src/app/features/pm-plans/equipment-folder-page.ts)
  stacks the plan, the inactive activities and the history. It reads the equipment; the history reads
  its own data. Deleting executions from the plan makes the page reload the history through
  `viewChild`.
- [qc-equipment-folder-page.ts](../../../frontend/src/app/features/qc-equipment/qc-equipment-folder-page.ts)
  stacks the assigned activities and the records in the same way.
- [pm-history-section.ts](../../../frontend/src/app/features/pm-plans/pm-history-section.ts) filters
  by name and specialty in the browser, and by date through the API.
- [qc-execution-history.ts](../../../frontend/src/app/features/qc-executions/qc-execution-history.ts)
  is shared by the QC folder and `/qc-executions`. The API applies all its filters and returns every
  matching record.
- [pm-inactive-items-section.ts](../../../frontend/src/app/features/pm-plans/pm-inactive-items-section.ts)
  opens collapsed, behind a «نمایش» button, to keep it out of the plan's way.
- The product page and `/qc-executions` already use `mat-tab-group`.

## Non-goals

- Paging the plan, the inactive activities, the assigned activities or the counts per activity.
- A link or address that opens a given tab, or remembering the last one. The folder always opens on
  the history, also from the links on `/pm-dashboard` and `/equipment`.
- Changes to permissions, columns, row order, the API or data.

Anti-goal: losing one's place. Changing the plan must leave the visitor on the plan's tab, and a
filter set on the history must still be there afterwards.

## Approaches

1. **`mat-tab-group` with ordinary tab content (chosen).** It is the design system's component for
   tabs and is used on two pages already. Material creates ordinary content with the page and only
   detaches its elements while another tab is open. The section components stay alive, so filters,
   the page of the history and the existing reloads keep working without extra code. The history and
   the plan are both prepared on opening, as they are today.
2. **`mat-tab-group` with lazy content (`matTabContent`).** It draws less at first, but destroys a
   section when its tab closes. Filters would be lost unless they moved up into the pages, and the
   reload of a closed history would have nothing to call.
3. **A child route per tab.** It would give every tab its own address, which nobody asked for, and
   needs changes to routes, the menu's `within` patterns and the sharing of the equipment read.

## Design

**Folder pages.** Both replace the stack with a `mat-tab-group` in the style of the product page. The
selected tab is a signal that returns to the first tab when the route names another equipment. It
lives in the page, so a failed read followed by a retry comes back to the same tab. The sections keep
their own headings, counts, buttons and dialogs.

**Inactive activities.** The «نمایش» / «پنهان کردن» toggle goes away: the tab now does its job, and
keeping it would make the visitor click twice. The empty message stays.

**Paged histories.** Each history passes its filtered rows through `PagedRows` and puts
`app-rows-paginator` in the footer of its sheet:

- it starts with 10 rows and offers 10, 20 and 50;
- a changed filter returns to the first page; records read again, for example after a deletion, keep
  the page, or fall back to the last page that still exists;
- there is no paginator for 10 rows or fewer, since every choice would show the same;
- the «N نتیجه» count, the counts per activity and the empty messages keep using all the rows;
- when a read fails, only the error is shown. Both histories remember their last rows, so the
  paginator has to be hidden explicitly.

## Technical decisions

- **`PagedRows` is shared with the task "paginate-long-lists"**
  ([design](2026-12-17-paginate-long-lists-design.md)), which starts at 20. Neither task waits for the
  other: whichever is built first creates `frontend/src/app/ui/paged-rows/`, and the plan covers both
  cases. This task adds an optional initial page size, defaulting to 20.
- **`TableView` is not reused.** It returns to the first page on any new rows, which would move the
  visitor after every deletion.
- **Paging is in the browser.** Both APIs already return the whole history, and the browser's filters
  need all of it.
- **Tab labels are the section headings, word for word**, with no counts. Headings stay, because they
  name the regions that screen readers and the tests rely on.
- **The accessibility gate opens the other tabs.** It visits each folder once and would now see only
  the history, so the plan, the inactive and the assigned sections would no longer be checked.
- **The acceptance suite opens the tab it needs.** Several existing steps use the plan and the inactive
  activities in the browser; their wording doesn't change.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/maintenance-management/planning-preventive-maintenance.feature | rule | "پرونده فنی هر تجهیز با سابقه PM باز می شود و بخش های دیگر آن در زبانه های جدا هستند" | new | - | - |
| acceptance-tests/specs/quality-control/qc-execution-history.feature | rule | "پرونده QC هر تجهیز با سوابق انجام فعالیت ها باز می شود و فعالیت های تخصیص یافته در زبانه ای جدا هستند" | new | - | - |

The scenarios are in
[planning-preventive-maintenance.feature](../../../acceptance-tests/specs/maintenance-management/planning-preventive-maintenance.feature)
and
[qc-execution-history.feature](../../../acceptance-tests/specs/quality-control/qc-execution-history.feature).
Paging and surviving filters are covered by unit tests.

## Risks

- That the sections survive a change of tab comes from reading how Material and the product page
  work. It was not run. A unit test in each folder proves it.
- On a phone the three tabs of the technical folder may not fit side by side. Material then adds
  arrows to the tab bar. The builder looks at this at 375px.
- A step that reads a history row beyond the tenth would no longer find it. The steps that do so
  today work with short histories.

## Verification

- Open an equipment's technical folder: the history is shown, the name, status and summary are above
  the tabs, and one click opens the plan. Do the same in its QC folder.
- Filter the history, open another tab and come back: the filter and its result are still there.
- Deactivate an activity on the plan: the plan's tab stays open, and the activity is in the inactive
  tab without a further click.
- With 25 records, 10 are shown, the third page has 5, and a filter finds a record from any page. The
  same holds on `/qc-executions`.
- Every tab passes axe in both colour schemes, also at phone width.

## Left to the builder

Class names, and how each spec builds its 25 records.

## Decided by the technical person

None.
