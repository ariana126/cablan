# Reviewing, comparing and re-sampling daily BOMs

For the features in `specs/bom-analyzing/`, their steps, `screenplay/bom-analyzing/`, and the page objects
`screenplay/ui/bom-dashboard-page.ts` and `boms-page.ts`. The header comment of each module gives its doors and its requests.

## Doors

- **approving-bom goes over HTTP throughout**: who may review, what a reason must be and what an edit does to a review are
  backend rules. The browser variants of the same goals are bom-dashboard's.
- **The dashboard's score is read over HTTP**, because the page no longer shows one, only the order it gives. The ordering
  `Then` still checks the order on screen. It leaves aside the panel's other daily BOMs, so only a table that lists every
  one of them pins the whole order.
- **What the dashboard was filtered by is page state**, so even a passive «پیش تر … مشاهده کرده باشد» uses the browser.
- An attempt to delete a re-sampled daily BOM goes over HTTP: it shares its order number with the re-sample, and the
  row's actions on `/boms` are named by that number.

## The clock

- **«بازه زمانی امروز» is 1403/06/15**, and the dashboard's table isn't in time order. The fixtures leave the clock on the
  newest registration, or a daily BOM registered afterwards would fall outside «امروز».
- **daily-bom-edit-details opens the dashboard with no date range.** Its scenarios move the clock back, so what the
  background registered is later than "now" and no range up to today holds it.
- **The dashboard fixtures register times as UTC**, 3.5 hours behind Tehran, so near a shift boundary a daily BOM falls
  in another shift than its table's time suggests.
- «آخرین» in resampling-bom is decided by the registration time, so each registration lets a minute pass.

## What would pass, or fail, for the wrong reason

- **In daily-bom-edit-details, a precondition doesn't edit a daily BOM to set a value**: the edit would land in the edit
  details the scenario compares exactly. It replaces the daily BOM, or registers it with the value.
- **The weight preconditions shared with approving-bom do edit**, when a stated weight differs from the one the background
  registers (`daily-bom-approval.ts#ensureMaterialWeightsAsAPrecondition`). They edit as نیکروش, because an inspector's edit
  never reaches a management note. In daily-bom-edit-details, state only the registered weights.
- **An edit says where it was made** (`common/edit-reason.ts`): `dashboard` is a review edit and writes the management
  note, `dailyBoms` a correction and writes the edit details. The wrong one leaves the expected text empty.
- **«جدیدی» in resampling-bom means not registered by a precondition**, so every precondition there records what it
  registered.
- **A reviewed daily BOM leaves the default «در انتظار تایید» view.** To find its card again, widen the filter with
  `ApprovalFilter.everyStatus`. The dialog lists only statuses in use, so naming one may find nothing.

## The pages

- **A panel is waited for by its heading, after `Scroll.to`**: the panel is taller than the viewport, so the whole of it
  never becomes visible.
- **«… نمونه گیری مجدد می کند» may be amended by a later «اما …» step.** A `Before` hook looks ahead for one, and the form
  is then left open for it to submit. A new amending sentence has to be known to that hook.

## Flags these steps set

All in `screenplay/common/`, for a sentence another feature says too:

- `daily-bom-list-context`, by the dashboard's background: which list «فقط آنالیز های روزانه با شماره سفارش … نمایش داده شود»
  and «وضعیت تایید آنالیز های روزانه …» read.
- `refusal-door-context`, by the attempt to delete a re-sampled daily BOM: where «به او گفته شود که از آن آنالیز روزانه نمونه
  گیری مجدد شده است» reads the refusal.
- `edit-target`, by the edit from the preview: which record «اطلاعات ویرایش شده در سیستم ثبت شده باشد» checks.
