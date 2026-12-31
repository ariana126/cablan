# Maintenance (PM)

For the features in `specs/maintenance-management/`, their steps, this folder, and the page objects `equipment-page`,
`maintenance-activities-page`, `specialty-assignment-dialog`, `daily-pm-schedule-page` and `pm-*` in
`screenplay/ui/`. The header comment of each module and step file says which steps it holds and through which door.
[quality-control](../quality-control/CLAUDE.md) shares this folder's equipment registry, page helpers and steps.

## Doors

- **UI** for the plain voice, and for what the daily list, «برنامه PM», the technical dashboard, the import's dialog
  and the folder's tabs show.
- **API** for the «تلاش …» attempts, every precondition and nearly every fact. Two attempts are about the recording
  dialog, so they are UI: «… را با هم ثبت کند» and «… بدون انتخاب هیچ کاری …».
- **The plain «… انجام … را ثبت می کند» is API**: who may record and which occurrence it lands on are backend rules,
  and an early recording has no row on the daily list. With notes, operating hours or a scan it is UI.
- **The maintenance history is API throughout**, «مشاهده می کند» included.
- A choice the page can't express is asked of the API: both specialties at once, a partial legacy assignment, a
  row's reactivation, the resend after a lost answer.

## The clock and who reads

- **Move the clock first, then log in** (`asPersonaOn`, `asTheSystemAdminOn`): a session from before a forward jump
  answers 401.
- **After an attempt by یاشار, read facts through `asAMaintenanceObserver`.** Reading as یاشار would overwrite the
  answer that the next step judges. It reads as رضازاده, who must already be logged in: provisioning goes
  through یاشار too.
- «… فقط موعد «…» بدون انجام مانده باشد» needs the day that a *later* «امروز …» states, so the dashboard's `Before`
  hook reads it off the pickle.
- «… بوده و غیرفعال شده باشد» lets a minute pass, or two inactive rows would tie on the frozen clock.

## What would pass for the wrong reason

- **An overview attempt sends a valid range** even when it is about access: without one the answer is a 400 for every
  role.
- **A closed panel of the daily list holds no rows**, so `TheDailyPmRows` throws on one. «… را مشاهده می کند» opens
  every equipment, «… را باز می کند» none.
- **Rows of the page's default filter look like an answer.** The overview waits until every row fits the choice, the
  dashboard until each filter shows it.
- **«هیچ انجامی برای X و Y …» checks each task** (`theMaintenanceTasksNamed`). Read as one name it would find
  nothing and pass.
- **The history lists missed occurrences too.** A fact about «انجام» or «سابقه انجام» uses `readMaintenanceExecutions`,
  and only «خالی» means no entry of either kind.
- A precondition checks its answer. Where its step names a «موعد», it also checks that the recording landed there: the
  backend picks the occurrence.
- The history is compared regardless of order: the API lists the newest first, the Gherkin the oldest.

## Sentences

- **`{maintenanceTask}` is unquoted and takes any Persian words**, so it swallows «موعدهای …», «ردیف فعال …», «ردیف
  غیرفعال …» and «هیچ کاری از …». A new sentence of that shape is ambiguous with the old ones, or silently taken by
  one: use a regular expression, or branch on the opening inside the one definition, as the existing ones do.
- It is split at the equipment **registered in this scenario**, so register equipment through this folder's tasks.
- **«حذف» from a plan means deactivation** in the older features. Only the System Admin's «حذف ردیف» deletes.
- **Six flags in `common/` decide what a shared sentence means**: `pm-plan-statement-context` (a plan row stated or
  checked), `pm-plan-folder-context` and `pm-schedule-view-context` (page or API), `maintenance-history-view-context`
  (the range or the shifts), `last-submission` (a QC or a PM resend), `refusal-door-context` (below). A new step that
  opens one of those pages or sends one of those requests sets its flag.
- **A «تلاش …» that «به او گفته شود که … استفاده شده است» may follow calls `triedThrough('api')`.** That sentence reads the
  409 or the open dialog by this flag, and no hook resets it: without the call, a browser attempt in an earlier scenario
  decides, and the step fails depending on the order of the scenarios.
- A step that names no specialty registers «مکانیک». The inactive rows are grouped by specialty and ordered by
  deactivation only within a group, so a scenario that reads them in order keeps to one.
- After a correction or a deletion, find equipment by its present name (`readTheEquipmentNamed`): the registry knows
  the old one.

## The pages

- **Open the tab you need first** (`LocateThePlanOf`, `ShowTheInactivePlanItems`): the folder opens on «سابقه PM», and
  a closed tab's content isn't in the page. The history shows ten rows a page, and no step turns it.
- Row buttons such as «حذف سابقه» don't carry the row's name. Reach them through `ClickInTheRowWhere`.
- **«ثبت انجام» opens the submission dialog over the recording dialog, and both may carry the equipment's name**: the
  recording one is the first of that name, the submission one the last dialog open.
- A scan gets 15 seconds, and is answered by the recording dialog, by «کار سررسیده …», or by the scan dialog
  closing.
- «… بارگذاری و تایید …» presses «تایید» only if it is enabled. A file with errors stops at the check, on purpose.
- The calendar refuses a day with «+N مورد دیگر» rather than read half of it, so a scenario keeps to three entries a
  day.
