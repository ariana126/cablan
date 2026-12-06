# Inspection monitoring dashboard — design (issue #145)

## Capability

Management (مدیریت, مدیر کارخانه, مدیر سیستم — the QC manager roles, unchanged) checks, for any
range and any combination of filters, how often each piece of equipment was inspected, by whom and
with which activities, and how each inspector worked — without reading the records one by one. The
page «سوابق فعالیت‌های QC» (`/qc-executions`) becomes «پایش بازرسی حین تولید»; the per-record
history it shows today stays, as one of its tabs.

Feature: `acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature`
(approved on the issue, 17 scenarios counting the outline's four examples).

Scenarios, by rule:

1. A submission is one visit — «ثبت جداگانه پنج دقیقه بعد مراجعه دوم است», «فرستادن دوباره همان
   ثبت مراجعه تازه ای نمی سازد», «هر سابقه قدیمی که جداگانه ثبت شده یک مراجعه است».
2. Summary — «شاخص های کلی یک روز».
3. Equipment visit intervals — «میانگین و بیشترین فاصله بین مراجعات داخل بازه», «با کمتر از دو
   مراجعه در بازه تناوب قابل محاسبه نیست», «با فیلتر بازرس …», «با فیلتر فعالیت …».
4. Last visit — «مراجعه بعد از پایان بازه آخرین بازدید را تغییر نمی دهد», «در بازه آماده پایان
   بازه همین لحظه است».
5. Per-activity intervals — «تناوب جداگانه دو فعالیت یک تجهیز».
6. Which equipment is listed — «تجهیزی که در بازه ثبتی ندارد», the outline «تجهیزی که دیگر قابل
   بازرسی نیست …» (×4).
7. Inspectors — «پایش دو بازرس در یک روز».
8. Deletion — «حذف یکی از دو فعالیت یک مراجعه», «حذف تنها فعالیت یک مراجعه».

**No scenario is UI-voiced in the sense that matters.** Every `When` is «… داشبورد پایش بازرسی را …
مشاهده می کند», but what each scenario pins is a computation — what a visit is, what an interval is
measured over, which equipment is listed. Those are backend rules, so the acceptance suite drives
them over HTTP, like the rest of quality-control's history (the root CLAUDE.md's "a backend rule
with no screen as the point stays on the API door even when phrased actively"). The deletion `When`
is qc-execution-history's existing step. The dashboard page is still built in full (the issue asks
for it and attaches its design); it is covered by the frontend's unit tests and the accessibility
gate, not by the suite.

## Decisions

- **A visit is not stored; it is read.** Issue #132 already gave every record sent together a
  shared `submissionId`, and a resend is already idempotent per (submission, activity). So a visit
  is: the records sharing a `submissionId`, or a single record whose `submissionId` is `null`
  (every record before #132, and the single-activity route). No migration, no new aggregate, no
  new table. Deleting a record shrinks its visit; deleting the last removes it — for free.
- **One query, on the existing module and controller.** `GET /qc-executions/dashboard` on
  `QcExecutionController` in `maintenance` (QC manager roles, like `GET /qc-executions`), handled
  by a new `GetQcDashboardHandler`. Synchronous read, no events.
- **The arithmetic is a pure function in the domain.** `domain/qc-dashboard.ts` (like
  `pm-performance.ts` / `pm-coverage.ts`): given the filtered records, the listed equipment (with
  their assigned activities) and the range, it builds visits and every figure. The handler only
  fetches; the reader only filters in SQL.
- **Order of operations (business answer 5): filter first, then compute.** Every filter (range,
  equipment, activity, inspector, tracking number) narrows the records; visits are grouped from
  what survives (so with an activity filter a visit holding it counts as one visit with one
  activity, and a visit without it does not count); intervals are measured between consecutive
  surviving visits (or records, per activity) of the same equipment, inside the range. Fewer than
  two → `null` («قابل محاسبه نیست»).
- **Last visit** is the last surviving visit in the range; `minutesSinceLastVisit` = range end −
  that visit. A preset's end is the backend clock's now, so presets are computed **by the backend**
  (`period=24h|7d|30d`), not by the browser: the frozen test clock and the browser clock can't
  disagree about "now".
- **Which equipment is listed (answer 6):** every equipment not retired with ≥ 1 activity
  assigned now (narrowed by the equipment filter, and by the activity filter to those with that
  activity assigned), plus any equipment — retired or unassigned included — with ≥ 1 surviving
  visit. A listed one with none shows `visitCount: 0`, `lastVisitAt: null` (the page writes «بدون
  ثبت در این بازه», neutral styling, no warning colour — rule 6). `summary.equipmentWithVisitsCount`
  counts only those with visits.
- **Inspector** = the record's performer (any recorder role, the factory manager included),
  identified by `performedById`, named by the latest record's `performedByName` snapshot.
- **Durations travel as whole minutes** (`Math.round` of averages), like `intervalMinutes` today;
  the client writes them. The per-record interval of the records tab keeps the existing
  `GET /qc-executions` semantics (true interval, unaffected by filters).

## HTTP surface

`GET /qc-executions/dashboard?period&from&to&equipmentId&activityId&performedById&trackingNumber`

- `period`: `24h` | `7d` | `30d`. `from`/`to`: ISO instants, inclusive. Either `period`, or both
  `from` and `to`; none at all means `period=24h`. `period` with `from`/`to` → 400
  `validation-error` (field `period`); only one of `from`/`to` → 400 `validation-error` (the missing
  one); `from` after `to` → 400 `validation-error` on `from` (the existing `InvalidQcExecutionRange`
  shape). `trackingNumber` matches as `GET /qc-executions` matches it.
- 200 — shape pinned in the plan. 403 for other roles.

## UI scope

`/qc-executions`, renamed «پایش بازرسی حین تولید» (route title, heading, menu item), following the
attached reference (`qc-dashboard-custom-range.html`) through Material + design tokens:

- filter bar: «بازه زمانی» (24 ساعت اخیر / 7 روز اخیر / 30 روز اخیر / بازه دلخواه — the custom one
  reveals Jalali «از تاریخ» / «از ساعت» / «تا تاریخ» / «تا ساعت», Tehran time, «اعمال بازه»),
  «تجهیز», «بازرس», «فعالیت QC», «شماره ردیابی», «پاک کردن فیلترها»; a line stating the applied
  range (from the response's `from`/`to`).
- four KPI cards from `summary`.
- three `mat-tab`s, «پایش تجهیزات» first and default, «پایش بازرسین», «آخرین بازدیدها و سوابق»;
  each a sortable, paginated table (`mat-sort`, `mat-paginator`), no long tables stacked.
- equipment details dialog: visit timeline (newest first, gap to the previous visit, inspector,
  tracking number, activities and notes) and the per-activity table.
- inspector details dialog: equipment visited with visit/activity counts, activity kinds and
  counts, visits in order with gaps and tracking numbers — all derived client-side from `visits`.
- a visit-time distribution chart on the inspectors tab (one track per inspector, a mark per
  visit, positioned across the range), accessible (each mark labelled; a table alternative is
  acceptable).
- the records tab: the visits list (newest first, details on selection), plus the existing
  per-record history (`GET /qc-executions`, its details dialog and the System Admin's delete),
  kept as it is — a delete refreshes the dashboard too.

## Risks

- The page's existing acceptance locators (qc-execution-history's steps are API-only; the QC
  inspection page is separate) — renaming the menu item could break home-page or menu steps: the
  frontend keeps the route and checks every place the old label is pinned.
- A 30-day range over many records: one query, records read once; fine at this factory's scale.
- No user notes beyond the issue's UI requirements, which are relayed to the frontend.
