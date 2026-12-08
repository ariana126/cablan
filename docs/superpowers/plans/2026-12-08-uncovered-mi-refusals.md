# Uncovered MI / standard BOM refusals — plan (issue #146)

Design: `docs/superpowers/specs/2026-12-08-uncovered-mi-refusals-design.md`.

## QA (acceptance-tests)

1. `registring-mi.feature`, duplicate rule:
   - «… تلاش می کند روش تولید "C" را با دو بار جز "X" از مواد اولیه "M" برای محصول "P" ثبت کند»
   - «… تلاش می کند روش تولید "C" را با جز "X" از مواد اولیه "M" و "M" برای محصول "P" ثبت کند»
     (check whether the existing «تلاش … ثبت کند» step already matches it)
   - «… تلاش می کند جز "X" را دوباره به روش تولید "C" اضافه کند»
   - «پیغام خطای جز تکراری در روش تولید نشان داده شود» / «پیغام خطای مواد اولیه تکراری در جز نشان داده شود»
     — through the browser: the MI dialog's alert text; over HTTP: 400 `mi-composition-duplicate-entry`
     (`componentName`, and `materialName` for the material case).
   - the «PVC in two components» example reuses existing steps.
2. `registring-mi.feature`, claimed-twice rule:
   - «یاشار تلاش می کند در یک اصلاح مواد اولیه "M" را در جز "X" روش تولید "C" هم با "A" و هم با "B" جایگزین کند»
     → `PATCH manufacturing-instructions/:id` body `{ productId, miCode, standardLength,
     applyToRelatedRecords: true, components: [{ componentId, materials: [{ materialId: A,
     replacesMaterialId: M }, { materialId: B, replacesMaterialId: M }] }] }` (each added
     material may need `standardWeights` — send none; the claimed-twice check comes first, verify).
   - «پیغام خطای جایگزینی دوباره یک مواد اولیه نشان داده شود» → 400 `mi-composition-entry-claimed-twice`.
3. `registring-standard-bom.feature`:
   - «{actor} تلاش می کند روش تولید آنالیز استاندارد "C" را به "D" تغییر دهد» → `PATCH
     standard-boms/:id` with the current body and `manufacturingInstructionId` of D.
   - «پیغام خطای ثابت بودن روش تولید آنالیز استاندارد نشان داده شود» → 400
     `standard-bom-manufacturing-instruction-immutable`.
   - other steps exist already.
4. Dry-run proves no undefined/ambiguous steps; `make lint`, `format`, `typecheck` green.

## Backend / Frontend

No task unless a red scenario shows a gap.
