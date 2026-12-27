# Maintenance (PM): the shared rules

For `core/maintenance/` and the features `equipment`, `maintenance-activities`, `pm-plans`, `pm-schedule` and
`pm-dashboard`. The daily list, the schedule and the dashboard have more in
[pm-schedule](../pm-schedule/CLAUDE.md) and [pm-dashboard](../pm-dashboard/CLAUDE.md). Production QC is
[qc-executions](../qc-executions/CLAUDE.md).

Designs in `docs/superpowers/specs/`: `2026-10-29-maintenance-management-design.md`,
`2026-11-01-equipment-folders-design.md`, `2026-11-03-activity-specialty-and-operating-hours-design.md`,
`2026-11-04-system-admin-dependency-exceptions-design.md`, `2026-11-08-technical-module-ux-design.md`,
`2026-11-19-pm-plan-import-design.md`, `2026-12-17-tab-equipment-folders-design.md`.

## Rules

- **The API owns every schedule rule.** Due dates, statuses, days late and the occurrence a recording lands on
  come computed. A page never filters or derives them by the browser's date. The one figure counted here is
  `folderSummary`'s «عقب افتاده», which compares the API's `nextDueDate` with Tehran's today.
- **"Today" is `tehranToday()`, read when needed and never kept**: a page left open past midnight must move on.
  Never `new Date()`: a browser on UTC is still on yesterday at 00:30 in Tehran, and at a month's end on last
  month.
- **Times**: when work was done is in the viewer's own zone, but when a plan row was deactivated is on Tehran's
  clock (`formatTehranJalaliDateTime`), as the business states it.
- **Trap: the history holds missed due dates too** (`kind: 'missed'`, with no id, performer or time). Whatever
  counts, opens or deletes executions takes `kind === 'executed'` only.
- **PM work is recorded only after a scan** of the equipment's QR, from the daily list. No other page offers it.
  How a recording is sent and resent is in [qc-executions](../qc-executions/CLAUDE.md#recording-after-a-scan).
- **Retired equipment is read-only for everyone but the System Admin**, who may rename, reactivate and delete it.
  Retiring is never described as irreversible: they can undo it.
- **"Once per plan" is the API's to refuse**, so the activity picker offers every activity, those already in the
  plan too, and the 409 says why.
- **An activity may have no specialty** (`null`, «تخصص تعیین نشده»), from before specialties existed. Grouped
  views go through `groupBySpecialty`, which drops empty groups and puts those last. Only the daily list puts
  mechanical first.
- **Keep `SpecialtyAssignmentPrompt`'s import of its dialog dynamic.** The prompt starts with the app, and a
  static import put the dialog in the first bundle and broke its 1 MB budget.
- **No delay is «-»** (`pmDelayLabel`), never blank. Only the occurrence's details dialog writes «—», like its
  other missing facts.
- **An empty table must be told from one not loaded.** The data sheet's progress bar shows until the rows are in,
  and the empty message is a `<p>` under the table. **Never `*matNoDataRow`**: Material gives that row the class
  `mat-mdc-row` too, so whatever counts rows counts it.

## The equipment's folder (`/pm-plans/:equipmentId`)

- **A later section (failures, repairs, parts) is one more `mat-tab`**, with its own component and data sheet. Copy
  `PmHistorySection`, which reads its own data keyed on `equipmentId`. No placeholders.
- **Trap: never put a tab's content in `matTabContent`.** With ordinary content Material only detaches a closed
  tab, so the history keeps its filters and page, and `reload()` reaches it through `viewChild`. Lazy content
  destroys both. The QC folder works the same way.
- **A closed tab's section isn't in the DOM**, and every folder opens on the history. A test opens the tab first:
  `tabNamed` (`testing/pm-plans-queries.ts`) in a spec, `openFolderTab` in the accessibility one.
- **What re-reads what**: a plan change re-reads the equipment alone, since history never moves. Deleting
  executions re-reads both, because the next due date moves.
- The sections take `[canDelete]` from the page. An active row leaves a plan only by deactivation, for good.

## Import from Excel

- The import's errors show the API's own reason for each cell (`message`): the one place in maintenance where the
  API's text reaches the screen.
- «تایید» sends the same file again, and the server checks it afresh. A file found with errors this time replaces
  the errors on screen.

## Markup that must not change

Browser tests outside this project find these by role, name and position. The class comments hold the details.

- **A folder's card is a link named exactly by the equipment**, inside the region «تجهیزات فعال». Its line («N
  فعالیت فعال») stays `aria-hidden`, reached through `aria-describedby`; in the name it would break the match.
  `/qc-equipment` shares the card.
- **The import dialog has no close button in its head** (`[showClose]="false"`). That button is named «بستن», and
  «بستن» appearing is the sign that the import answered.
- **The import's tables are told apart by a header**: the errors by «علت», the differences by «اختلاف».
- In-row buttons of the folder are named exactly by their action («حذف سابقه», «حذف ردیف»), and told apart by
  `aria-describedby`. A row's menu and «جزئیات» carry the activity in their name instead.
- A folder's sections and tabs have the same words, with no counts.
- «تخصص» in the activity dialog is a radio group named exactly that, so the asterisk stays outside the labelling
  element. The error under it keeps the word «تخصص».
- In the two dialogs that list activities (missing specialties, reactivation), each radio group is named exactly
  by its activity.
