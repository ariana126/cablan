# Sample length and per-metre weights — plan (issue #143)

Design: `docs/superpowers/specs/2026-12-01-sample-length-design.md`.

## Contract (pinned field names)

| Endpoint | Change |
|---|---|
| `POST /boms` | body adds `sampleLength: integer ≥ 1` (required). `components[].materials[].weight` = **sample** weight (> 0). Stored weight = round-half-up-2(weight × 100 ÷ sampleLength). Invalid/missing `sampleLength` → 400 `validation-error`, `errors[].field = "sampleLength"`. |
| `POST /boms/:id/resampling` | same `sampleLength` (required) and same meaning of `weight`. |
| `PATCH /boms/:id` | body adds optional `sampleLength: integer ≥ 1`; `null`/`""`/0/negative/non-integer → 400 `validation-error` field `sampleLength`. `components[].materials[].weight` stays **per-metre**. Length change without `components` → stored measured weights rescaled round2(w × old ÷ new); with `components` → taken as final. Change line `طول نمونه از {old|-} به {new} تغییر کرد`, first among the change lines; field key `sampleLength`. |
| `GET /boms/:id`, `GET /boms` items, `POST /boms/report` items, `POST /boms/dashboard/:productId/daily-boms` items | add `sampleLength: number \| null`. |
| `POST /api/testing/boms/legacy-daily-boms` | unchanged behaviour: no sample length, weights stored verbatim, `sampleLength` null. |

## QA (`acceptance-tests/`)

1. Suite-wide default: the daily-BOM API funnel (`register-bom.ts#RegisterBomAndRememberIt`), the
   re-sample API calls and every UI daily-BOM/re-sample form fill send/type `sampleLength` 100
   unless a step names one.
2. Automate registring-bom's new/changed scenarios (design lists them and their doors):
   registration with «طول نمونه» and «وزن نمونه» tables, the rounding outline, the invalid-length
   outline (form error «پیغام خطای طول نمونه نامعتبر»), clearing the length in the edit form, the
   two edit examples, the two legacy examples (`POST testing/boms/legacy-daily-boms` then
   `POST testing/migrations`).
3. Locators: «طول نمونه (سانتی‌متر)» spinbutton; weight fields `وزن «<material>» (گرم)` within
   the component's `role="group"` named by the component name. Mark `ASSUMPTION` until confirmed.
4. Typecheck, lint, format, `--dry-run` clean.

## Backend (`backend/src/modules/boms`)

1. Domain: `SampleLength` VO; `perMetreWeight` / `rescaledWeight` pure functions with decimal
   half-up rounding (unit tests: 5/25→20, 5/100→5, 30/150→20, 7/30→23.33, 2/30→6.67, 0.1/80→0.13,
   rescale 20 @25→20cm = 25, 3 @50→25cm = 6). `Bom` holds `sampleLength | null`; register,
   resample and edit accept it; edit emits the change line first and rescales as specified.
2. Application: `RegisterBomCommand`, `ResampleBomCommand`, `EditBomCommand` carry it; handlers
   convert sample weights before the composition is built; read models carry `sampleLength`.
3. Infrastructure: migration (nullable `sample_length_cm`), mapper, DTOs, OpenAPI regenerated,
   report/dashboard SQL selects the column; legacy testing DTO without it; audit label
   «طول نمونه» for `sampleLength`.
4. Unit + integration tests green; `lint`, `lint-architecture`, `lint-swagger` green.

## Frontend (`frontend/`)

1. After `make sync-api-contract`: registration and re-sample forms get the required
   «طول نمونه (سانتی‌متر)» field, live «وزن یک متر» read-outs, component groups.
2. Edit form: length field (optional for legacy), on-screen rescale of the weight fields, error on
   clearing a stored length.
3. `/boms` list: «طول نمونه» column.
4. Specs, `lint`, `lint-styles`, `format`, unit tests, a11y route list unchanged unless new routes.

## Run 2 — daily-bom-edit-details

QA only: replace the three pending stubs («اینکه طول نمونه آن آنالیز روزانه {string} سانتی متر باشد»,
«{actor} طول نمونه آن آنالیز روزانه را از لیست آنالیز های روزانه با دلیل {string} به {string} سانتی متر
تغییر می دهد», «جزئیات ویرایش آن آنالیز روزانه شامل خط های زیر باشد») with real automation; backend
and frontend unchanged.

## Run 3 — resampling-bom

QA only: replace the two pending stubs («{actor} از آنالیز روزانه عدم تایید شماره ردیابی {string} با طول
نمونه {string} سانتی متر و وزن نمونه {string} برای مواد اولیه {string} جز {string} نمونه گیری مجدد می کند»,
«آنالیز روزانه جدیدی برای شماره ردیابی {string} با طول نمونه {string} سانتی متر ثبت شده باشد») with real
automation; backend and frontend unchanged.
