# Sample length and per-metre weights in daily BOMs — design (issue #143)

## Intent

Today the QC inspector weighs a sample of the cable, works out each material's weight **per metre**
by hand and types that into the daily BOM. Hand arithmetic means rework and mistakes. From now on
the inspector types the **sample length in centimetres** and the **measured sample weights**, and
the system computes and stores the per-metre weight. Everything downstream — the comparison with
the standard BOM, the preview, the dashboard, reports, exports — keeps working on the per-metre
weight, unchanged.

Agreed with the stakeholder (issue #143, approved Gherkin proposal):

- per-metre = sample weight × 100 ÷ sample length (cm), **rounded half-up to 2 decimals**
  (0.125 → 0.13, 23.333… → 23.33, 6.666… → 6.67);
- the sample length is **required**, a **whole number > 0**, no upper bound (150 cm is fine);
  empty, 0, -10 and 25.5 are refused;
- only the sample length is stored with the daily BOM; the sample weights exist only for the
  computation at registration / re-sampling (the stakeholder's answer 6, confirmed as assumption 1);
- later edits change the per-metre weights **directly** (the list's edit form, the preview's
  «ویرایش», and Management's dashboard edit);
- correcting the sample length rescales every measured per-metre weight in proportion:
  new = round2(current × old length ÷ new length), and the edit details get one line for the
  length plus one line per material whose weight changed;
- a re-sample takes a new sample length and new sample weights, the same as a registration;
- daily BOMs registered before this change keep no sample length (`null`) and edit as before.

## Scenarios

`bom-registration/registring-bom.feature` (this run):
- «مشاهده پیش نمایش اختلاف وزن پس از ثبت آنالیز روزانه» (changed) — **UI**
- «محاسبه وزن یک متر همه مواد اولیه یک نمونه» — **UI**
- «محاسبه وزن یک متر و گرد کردن آن» (outline) — **UI** (active voice)
- «ثبت آنالیز روزانه با طول نمونه نامعتبر» (outline) — **UI** (form error)
- «پاک کردن طول نمونه» — **UI** (edit form error)
- «ویرایش وزن یک متر», «اصلاح طول نمونه» — **UI** (edit form)
- «آنالیز روزانه قبلی بدون طول نمونه», «ویرایش آنالیز روزانه قبلی» — API carry-over / UI edit

Later runs of `/develop-feature`: `bom-analyzing/daily-bom-edit-details.feature` («جزئیات ویرایش
طول نمونه») and `bom-analyzing/resampling-bom.feature` («نمونه گیری مجدد با طول نمونه جدید»,
«نمونه گیری مجدد با طول نمونه نامعتبر»). The backend and frontend of **this** run already cover
re-sampling and the edit-details line, because the request shapes are shared; those runs mostly
automate.

## Approaches

1. **Server computes (chosen).** `POST /boms` and `POST /boms/:id/resampling` take
   `sampleLength` and the *sample* weights; the backend computes and stores the per-metre weight.
   The rule and its rounding live in one place, the domain, and the API door can't bypass it.
   The form also shows the per-metre weights live before submitting (the issue asks for a preview),
   computed by the same formula on the client purely for display.
2. Client computes, server stores per-metre weights + length. The rule would live only in the
   browser; an API caller could store anything. Rejected.
3. Store sample weights and length and derive per-metre on read. Every read path (report SQL,
   dashboard, export) would change, and edits change the per-metre value directly. Rejected —
   the stakeholder also said only the length need be kept.

## Decisions

### Backend (`boms` module)

- **Domain.** A value object `SampleLength` (whole centimetres, > 0) and a pure domain function
  `perMetreWeight(sampleGrams, sampleLength)` doing the half-up 2-decimal rounding **decimally**
  (no binary-float drift: 0.1 g over 80 cm must give 0.13). Rescaling on a length correction uses
  the same rounding: `rescaled(weight, oldLength, newLength)`. `Bom` gets `sampleLength(): SampleLength | null`.
- **Persistence.** Nullable `bom.sample_length_cm INTEGER`, plain additive migration, **no
  backfill** — earlier rows stay `null`.
- **Register** (`POST /boms`): `RegisterBomDto.sampleLength` **required** (`@IsInt() @Min(1)`,
  a 400 `validation-error` on field `sampleLength` otherwise). `components[].materials[].weight` is
  now the **sample weight** (still required, > 0); the handler converts each to per-metre before
  the composition is built, so `BomCompositionFactory`, events and the stored weights all see
  per-metre values. The `BomRegistered` event/audit snapshot carries `sampleLength`.
- **Re-sample** (`POST /boms/:id/resampling`): `ResampleBomDto` picks `sampleLength` too, same
  rules, same conversion.
- **Edit** (`PATCH /boms/:id`): optional `sampleLength` (`@IsOptional() @IsInt() @Min(1)`; `null`
  or `''` refused → 400 `validation-error` field `sampleLength`). `components[].weight` stays the
  **per-metre** weight (edits change it directly).
  - Length changed on a daily BOM that has one: if the request carries no `components`, every
    measured (non-null) weight of the current composition is rescaled; if it carries
    `components`, those weights are taken as the **final** per-metre weights (the edit form has
    already rescaled them on screen) and nothing is rescaled again.
  - A legacy daily BOM (`null` length) may be given one: stored, nothing rescaled.
  - Change line `طول نمونه از {old} به {new} تغییر کرد` (old `-` when there was none), field key
    `sampleLength` in `BomEdited.changes` and so in the audit entry. **Order:** the sample-length
    line comes **first**, before the material lines, then the other scalar fields as today.
  - It counts as an effective edit like any other (reason required, return to pending, edit
    details / management note).
- **Reads.** `sampleLength: number | null` on `GET /boms/:id`, every `GET /boms` item, every
  `POST /boms/report` item and every `POST /boms/dashboard/:productId/daily-boms` item. The export
  is unchanged.
- **Legacy test door.** `POST /api/testing/boms/legacy-daily-boms` keeps registering "as before":
  its DTO makes `sampleLength` absent/ignored, weights stored verbatim, `sample_length_cm` null.
  «امکان ثبت طول نمونه راه اندازی می شود» is re-applying migrations (`POST testing/migrations`,
  idempotent), as issue #141 did.
- The audit-logging module labels field `sampleLength` «طول نمونه» wherever it labels fields.

### Frontend

- The daily-BOM registration form and the re-sample form gain **«طول نمونه (سانتی‌متر)»**, a
  required `type="number"` field (integer ≥ 1; a `mat-error` for empty, 0, negative and
  non-integer). The weight fields keep their accessible name `وزن «<material>» (گرم)` but now
  hold the sample weight; next to each, a read-only «وزن یک متر: N گرم» text computed live
  (same formula, display only), updated whenever the length or a weight changes; `-` while it
  can't be computed. Same material in two components (the scenario's «پی وی سی» in «عایق» and
  «روکش») must stay reachable: each component's lines are wrapped in a `role="group"` named by
  the component, so a field is found within its component's group.
- The edit form (from the list and from the preview) shows **«طول نمونه (سانتی‌متر)»** filled
  with the stored length (empty for a legacy daily BOM, then optional) and the **per-metre**
  weight fields as today. Changing the length rescales the weight fields on screen from the values
  the form opened with (`round2(opened × openedLength ÷ newLength)`), so the person sees and
  can still override the result; it sends both. Clearing it on a daily BOM that has one shows the
  same error and does not save.
- The row's «جزئیات» dialog shows «طول نمونه (سانتی‌متر)» (`-` for null). *Revised during the
  run:* no `/boms` list column — `reporting-bom.feature` pins the list's nine headers exactly.
- The dashboard's inline weight edit is unchanged (per-metre).

### Acceptance tests

- Suite-wide: every daily-BOM registration and re-sample (API funnel, UI forms) now sends a sample
  length. A step that names none uses **100 cm**, so sample weight = per-metre weight and every
  existing scenario keeps its numbers.
- New sentences per the scenarios above; facts read `GET boms/:id` (`sampleLength`, weights).

## Risks

- Changing the meaning of `weight` on `POST /boms` is a contract break for any caller; only the
  frontend and the suite call it, both updated in this change.
- Decimal rounding: binary floats give 0.1*100/80 = 0.12499999…; the domain must round on a
  decimal representation (e.g. via a scaled-integer/decimal library), pinned by unit tests on the
  Gherkin's five rows.
- The edit form's on-screen rescale and the backend's rescale must use the same rounding; the
  backend only rescales when no `components` are sent, so the two never compound.

## Run 2 — `bom-analyzing/daily-bom-edit-details.feature`

Scenario: «جزئیات ویرایش طول نمونه» — **UI-voiced** (the `/boms` edit form, reason in «دلیل ویرایش»).
No new backend or frontend work: run 1 built the `PATCH /boms/:id` `sampleLength`, its change line
`طول نمونه از {old} به {new} تغییر کرد` (first, before the material lines) and the edit form's
length field, which rescales the weight fields on screen and sends `sampleLength` with the
components (final weights, so the backend's own rescale doesn't apply). So 50 → 25 cm with مسی at
3 gives the lines «طول نمونه از 50 به 25 تغییر کرد» and «وزن جز مغزی مواد اولیه مسی از 3 به 6 تغییر کرد».
The precondition «طول نمونه آن آنالیز روزانه "50" سانتی متر باشد» can't be set by an edit (it would
enter the edit details the scenario asserts), so it replaces the background's daily BOM: delete,
re-register with the same order number at 50 cm and sample weights half the per-metre ones
(3 → 1.5), the pattern the area already uses for «شماره ردیابی آن … باشد».
«شامل خط های زیر» — the listed lines appear, in that order, in the latest edit record.

## Run 3 — `bom-analyzing/resampling-bom.feature`

Scenarios: «نمونه گیری مجدد با طول نمونه جدید» (**UI-voiced** — the `/boms` row's «نمونه گیری مجدد»
form) and the outline «نمونه گیری مجدد با طول نمونه نامعتبر» (UI, already automated in run 1 and
green in CI). No new backend or frontend work: run 1 made `POST /boms/:id/resampling` take
`sampleLength` and sample weights, and the re-sample form the length field and «وزن یک متر» hints.
50 cm with مسی 1.5 g → stored per-metre 3. The new daily BOM's facts are read over the API
(`POST boms/report` filtered by tracking number, then `GET boms/:id` for `sampleLength` and weights).
