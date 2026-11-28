# System Admin correction of a product's composition in use — plan

Design: `docs/superpowers/specs/2026-11-28-system-admin-product-composition-correction-design.md`.

## Wire contract (pinned)

`PATCH /api/products/:id` (`UpdateProductDto`) — unchanged fields plus:

```jsonc
{
  "name": "کابل NYY",
  "applyToRelatedRecords": true,
  "components": [
    { "id": "<core id>", "name": "مغزی", "materials": [
      { "id": "<copper id>", "name": "مسی" },
      { "name": "قلع", "standardWeights": [
        { "standardBomId": "<MI-100 id>", "weight": 20 },
        { "standardBomId": "<MI-200 id>", "weight": 25 } ] } ] },
    { "replacesId": "<old component id>", "name": "هادی", "materials": [
      { "id": "<material id of the replaced component>", "name": "مسی" } ] },
    { "id": "<x>", "name": "روکش", "materials": [
      { "replacesId": "<copper id>", "name": "آلومینیوم" } ] }
  ]
}
```

- `replacesId?: string (uuid)` on component and material entries; mutually exclusive with `id`.
- `standardWeights?: { standardBomId: string (uuid); weight: number (> 0) }[]` on material entries
  without `id`/`replacesId`.
- Refusals: 409 `record-has-dependents` (unchanged envelope) for anyone but a confirmed System Admin
  correction, and for a removal by anyone; 400 `standard-weight-required` with
  `missing: [{ miCode: string, componentName: string, materialName: string }]`; existing 400s for
  invariants / unregistered names / `product-composition-entry-not-found` (an unknown `replacesId`
  is that one).

Daily BOM reads: `weight: number | null` on `GET /boms/:id` composition materials (and report /
dashboard lines); `MaterialWeightDifference.actualWeight: number | null`, `difference: number | null`.
`PATCH /boms/:id` material `weight` may be `null` only for a line currently unmeasured.

Audit: product `Edited` entry with `component` lines (`previousValue` / `newValue` like
`مغزی: مسی` → `مغزی: آلومینیوم`); none on standard / daily BOMs.

## QA (`acceptance-tests/`)

1. Changed outline: `<کاربر>` column (مصطفی, کامرانی) and «<کاربر> وارد سیستم شده باشد» — keep the
   issue #94 UI attempt steps working for کامرانی.
2. New UI steps on the product edit dialog (`ChangeProductComposition`-style tasks):
   - «یاشار مواد اولیه X را با وزن استاندارد W برای آنالیز استاندارد M (و W2 برای آنالیز استاندارد
     M2) به جز C محصول P اضافه می کند و … را تایید می کند / اما … تایید نمی کند»: add a material row
     to C, pick X, «ثبت»; in `StandardWeightsDialog` fill «وزن استاندارد X جز C آنالیز استاندارد M»,
     «ادامه»; then the correction confirmation «تایید» / «انصراف».
   - «… جز C از مواد اولیه X را با وزن استاندارد W … به محصول P اضافه می کند …» (component added last).
   - «… تلاش می کند مواد اولیه X را فقط با وزن استاندارد W برای … M … اضافه کند»: fill only M's
     field, «ادامه», the dialog stays; «پیغام خطای وزن استاندارد برای آنالیز استاندارد M2 نشان داده
     شود» reads the `mat-error` of M2's field («وزن استاندارد را وارد کنید.»).
   - Replacements «… مواد اولیه X را در جز C … با Y جایگزین می کند و …» (change the row's material
     picker) and «… جز C محصول P را با جز D جایگزین می کند و …» (change the component picker).
   - Admin removal attempts reuse issue #94's UI removal tasks.
3. Preconditions (API, as یاشار): «… با جز C از مواد اولیه X و Y و جز D از مواد اولیه Z …»,
   «آنالیز استاندارد MI-200 برای محصول …», «وزن استاندارد مواد اولیه X جز C آنالیز استاندارد M
   برابر W باشد» (the standard BOM registered with that weight, product registered if missing),
   «آنالیز روزانه ORD-5001 بر اساس … با وزن مواد اولیه X جز C برابر W ثبت شده باشد»; reuse issue
   #126's «آنالیز های روزانه زیر با کد MI … ثبت شده باشند» with review statuses if it exists.
4. Facts (API, as یاشار / an observer other than the actor): product composition, standard weights
   (`GET standard-boms`), daily BOM lines (`GET boms/:id`, `weight === null` for «بدون وزن اندازه
   گیری شده»), review/registration fields compared with a note taken before the action, «هر سه …
   همچنان در سیستم …», audit entries (product `Edited` with the `component` line; none for the
   standard BOM / daily BOM — watched 1.5 s; «رویدادهای قبلی تغییر نکرده باشند» against a note).
5. Update `acceptance-tests/CLAUDE.md`'s door table (new issue #136 row). Lint/format/typecheck clean.

## Backend (`backend/`)

1. Domain (`products`): `Product` learns the System Admin's composition correction — classify an
   edit against the current lines into kept / added / replaced / removed (by ids); expose
   `changesOnlyCorrectableFields` (or a sibling) so that, with the flag, additions + replacements
   (+ name, + reorder) are correctable and any removal is not; record
   `ProductCompositionCorrected(productId, previous, current)` (one event per edit together with any
   rename — a single audit entry).
2. Framework: `CompositionChangePropagator` port + discovery (`DiscoveredProviders`) + stub;
   `RecordDependencies.editRecordInUse()` accepts the composition change and calls the propagators
   after the write. Unit specs.
3. Application: `EditProductHandler` passes replacements/additions (with their `standardWeights`)
   to `editRecordInUse()`. `products` must not read `manufacturing-instructions` (dependencies run
   `boms → manufacturing-instructions → products`), so the **standard-BOM-side propagator**
   validates the weights: it throws `StandardWeightRequired` (an exception of
   `manufacturing-instructions`, mapped by its mapper to 400 `standard-weight-required` with
   `missing`) when a standard BOM of the product lacks a positive weight for an added material, or
   a weight names a standard BOM not of this product; the edit's transaction rolls back. The
   `boms` propagator must run after the `manufacturing-instructions` one (or not depend on order).
4. Infrastructure: DTO fields (`replacesId`, `standardWeights`), mappers, the two Prisma
   propagators (raw SQL / `createMany` / `updateMany`, no `updated_at` bump), migration making
   `bom_material.weight` nullable, every reader of it null-safe (dashboard score, export sums,
   preview, report), `UpdateBomDto` weight nullable rule, audit-logging handler for the new event,
   exception mapper, OpenAPI regenerated, an integration spec
   (`test/integration/product-composition-correction.int-spec.ts`).
5. Update the module CLAUDE.md files.

## Frontend (`frontend/`)

1. `ProductFormDialog` edit mode: rows remember their original component/material id; a changed
   picker on an original row sends `replacesId`; System Admin correctable = removes nothing;
   additions → `StandardWeightsDialog` (contract in the design) before the confirmation; send the
   weights in `standardWeights`. `server-errors.ts`: `standard-weight-required`.
2. Unmeasured daily-BOM weights: `AppBom*` weights `number | null`; «ثبت نشده» in detail, dashboard
   card, preview; the edit form's weight empty + required; the dashboard's inline edit sends `null`
   back for other unmeasured lines.
3. a11y: grade `StandardWeightsDialog` (click-reached audit). Specs co-located.
