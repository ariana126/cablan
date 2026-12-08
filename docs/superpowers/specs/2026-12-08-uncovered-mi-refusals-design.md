# Uncovered MI / standard BOM refusals — design (issue #146)

## Capability

No new behaviour. Three refusals the Manufacturing Information feature
(`2026-12-07-manufacturing-information-design.md`) already enforces gain approved Gherkin, so the
acceptance suite checks them:

| Problem type | Status | Feature file |
|---|---|---|
| `mi-composition-duplicate-entry` | 400 | `registring-mi.feature` |
| `mi-composition-entry-claimed-twice` | 400 | `registring-mi.feature` |
| `standard-bom-manufacturing-instruction-immutable` | 400 | `registring-standard-bom.feature` |

## Scenarios

`registring-mi.feature`, rule «در یک روش تولید هر جز فقط یک بار می آید و در هر جز هر مواد اولیه فقط یک بار»:

- «ثبت روش تولید با جز تکراری» — مصطفی, an MI writer: by the suite's `mayWriteMis` convention the
  attempt is a **form** refusal (UI-voiced); the MI form already renders
  «جز «X» نمی‌تواند دو بار در روش تولید باشد.» from the 400.
- «ثبت روش تولید با مواد اولیه تکراری در یک جز» — same, «مواد اولیه «X» نمی‌تواند دو بار در جز «Y» باشد.»
- «افزودن دوباره جزی که روش تولید از قبل دارد» — the edit form, same message.
- «یک مواد اولیه در دو جز مختلف یک روش تولید» — a plain registration (UI), succeeds.

`registring-mi.feature`, rule «در یک اصلاح مدیر سیستم، هر مواد اولیه … فقط یک بار جایگزین می شود»:

- «جایگزینی یک مواد اولیه با دو مواد اولیه در یک اصلاح» — the form cannot express two entries
  claiming one line (each row carries only the id it opened with), so the attempt goes over HTTP:
  `PATCH manufacturing-instructions/:id` with `applyToRelatedRecords: true` and two material
  entries both carrying `replacesMaterialId` of «مسی» (one «قلع», one «PVC») → 400
  `mi-composition-entry-claimed-twice`; «پیغام خطای جایگزینی دوباره یک مواد اولیه» asserts that
  problem type. Since the System Admin's confirmed edit resolves its composition strictly before
  the in-use 409, the 400 is what comes back.

`registring-standard-bom.feature`, rule «روش تولید آنالیز استاندارد پس از ثبت تغییر نمی کند …»:

- outline «تلاش برای بردن آنالیز استاندارد استفاده نشده به روش تولید دیگر» (مصطفی, یاشار) — the
  form has no MI control on edit, so HTTP: `PATCH standard-boms/:id` with
  `manufacturingInstructionId` of MI-200 → 400 `standard-bom-manufacturing-instruction-immutable`.

## Slice

- **QA**: all of the work — step definitions, tasks, assertions, reusing the existing MI and
  standard-BOM vocabulary (`mi-form.ts`, `manufacturing-instruction*.ts`,
  `mi-composition-correction.ts`, `record-dependencies.ts`).
- **Backend**: nothing expected; every refusal exists and is unit-tested.
- **Frontend**: nothing expected; `features/manufacturing-instructions/server-errors.ts` and
  `features/standard-boms/server-errors.ts` already map the three types. A gap found by a red
  scenario (e.g. the form preventing a duplicate pick, so the browser can't send one) is routed to
  the owning agent then.

## Risks

- If the MI form's pickers exclude an already chosen component/material, the duplicate cannot be
  entered through the browser; then the duplicate attempts fall back to HTTP and the message step
  asserts the problem type (the step's dispatch on door already exists for other refusals).
