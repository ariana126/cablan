# Brand in the product name — plan

Design: `docs/superpowers/specs/2026-11-29-brand-in-product-name-design.md`. Issue #142.

## HTTP contract (pinned)

Removed everywhere:
- `brand` disappears from `POST /api/standard-boms` and `PATCH /api/standard-boms/:id` bodies. A
  request still carrying it is rejected the same way any unknown property is, under the global
  `ValidationPipe` settings.
- `brand` disappears from every standard BOM and daily BOM response: `GET standard-boms`,
  `GET standard-boms/:id`, `POST standard-boms/report` rows and filter options, `GET boms/:id`,
  `POST boms/report` rows and filter options, dashboard payloads, wherever it appears.
- The report filter field `brand` is removed from both reports' filter DTOs and filter options.
- The «برند» column is removed from both Excel exports, both formats each.

New, test stack only:
- `POST /api/testing/standard-boms/legacy-standard-boms`: the body of `POST /api/standard-boms`
  (`productId`, `miCode`, `standardLength`, `active`, `description?`, `components`, the same shape)
  plus `brand: string`, answering `201 { "id": "<uuid>" }`. It makes a standard BOM exactly as a
  registration would, with `legacy_brand = brand`.
- `POST /api/testing/products/brand-backfill` → `204`. It runs the SQL of the migration whose
  directory ends `_brand_into_product_name`, read from `prisma/migrations`.

## Backend tasks (`backend-engineer`)

1. Domain/application: drop `brand` from `ManufacturingInstruction` (aggregate, value objects,
   events, commands, handlers, read models, report/filter queries, the issue #126 correction and
   its propagation into daily BOMs, the similar-BOM path if it exists server-side) and from `Bom`
   (aggregate, snapshot, read models, reports, filter options, exports).
2. Prisma: migration `…_brand_into_product_name_schema` renames `standard_bom.brand` →
   `legacy_brand` nullable and drops `bom.brand`. The mapped field becomes `legacyBrand String?`,
   which no domain code reads.
3. Migration `…_brand_into_product_name`: one idempotent `DO` block implementing the design's
   rules. It rewrites `product`, `product_component`, `product_material`, `standard_bom`, `bom`
   and `bom_order_mi_code`. Unit-test the pure naming rules where they live in TypeScript.
   Integration-test the SQL: single brand, two brands, the case-only clash, a name clash, and
   idempotency (a second run changes nothing).
4. Test endpoints as pinned above, beside `products-testing.controller.ts` /
   `boms-testing.controller.ts`, mounted only at `NODE_ENV === 'test'`.
5. Regenerate the OpenAPI spec.

## QA tasks (`qa-engineer`)

1. Automate `brand-in-product-name.feature`, **API throughout**:
   - «پیش از انتقال برند، آنالیز(های) استاندارد … با برند … برای محصول … (با کد …) (در ریشه درخت)
     ثبت شده باشد/باشند» registers the product unless it is registered (with the code, if one is
     given), then `POST testing/standard-boms/legacy-standard-boms` for each MI code, **a minute
     apart** (`LetTimePass`), so registration order is the Gherkin's.
   - «پیش از انتقال برند، محصول … با کد … با جز … از مواد اولیه … در پوشه … ثبت شده باشد» registers
     the folder, component and material, then the product. «و آنالیز استاندارد … و سپس … برای آن
     ثبت شده باشند» is the same legacy endpoint for that product.
   - «پیش از انتقال برند، محصول … (با کد …) بدون آنالیز استاندارد (در ریشه درخت) ثبت شده باشد» is a
     plain product registration.
   - The orders and daily BOMs preconditions reuse the existing steps if they match, otherwise use
     the existing order/daily-BOM tasks. The daily BOMs are reviewed by مصطفی into the row's
     status.
   - The `When` is `POST testing/products/brand-backfill` (204).
   - The `Then`s read `GET products`, `GET standard-boms`, `GET boms/:id` and `GET orders` as یاشار.
     «… مربوط به محصول X باشد» means the standard BOM's `productId` is the product whose `fullName`
     is X. «فقط یک محصول X» counts by `fullName`. «نام هیچ محصولی با ستاره علامت نخورده باشد» means
     no `fullName` ends in `*`. The table «محصولات زیر در پوشه …» checks name, code, the composition
     «جز: مواد اولیه» and the standard BOM. «محصول X دیگر در سیستم ثبت نشده باشد» means no product
     has that full name. «… بدون تغییر …» compares with a note taken at the precondition.
2. Remove `brand` from every existing fixture, task, question and report/export comparison across
   the suite. Follow the changed Gherkin in `registring-standard-bom.feature` (in-use outlines,
   the factory manager's attempt now on the standard length, the System Admin's correction outline
   without brand, «… متراژ استاندارد … را به "480" اصلاح می کند», the similar standard BOM
   precondition without brand, «ثبت آنالیز مشابه با تغییر برند» gone, the brand-required rule
   gone). Also follow `exporting-bom.feature`'s correction example (standard length only), and the
   reporting features' brand column and filter, now product name.
3. Keep `audit-logging/viewing-audit-log.feature`'s brand-change details example stageable without
   a brand field on the API.
4. `make lint`, `make format`, `make typecheck`, and `--dry-run` proves no undefined or ambiguous
   steps.

## Frontend tasks (`frontend-engineer`)

After `make sync-api-contract`:
1. Remove the brand field from the standard BOM form, both register and edit, and from the similar
   standard BOM form.
2. Remove the brand column and its filter from the standard BOM list/report and the daily BOM
   list/report, and from any detail view and the dashboard.
3. Keep the audit log's `brand` field label («برند») so old entries render.
4. Unit tests updated. `make lint`, `make lint-styles`, `make format`, and the unit tests are green.
