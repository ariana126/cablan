# Manufacturing Information (MI, «روش تولید») Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. In this repo the tasks run through `/develop-feature` (QA → backend → frontend), each section going to its owning agent, who reads its own `CLAUDE.md` first.

**Goal:** Make the MI an explicit record that owns a product variation's composition, put standard BOMs under it as successive measuring standards, point orders and daily BOMs at MIs, pin each daily BOM to one standard BOM, and migrate the existing data.

**Architecture:** A new `ManufacturingInstruction` aggregate in the `manufacturing-instructions` module, beside a `StandardBom` aggregate (today's misnamed `ManufacturingInstruction`, renamed back). `products` loses composition. `boms` reads MIs and standard BOMs through narrow `QueryBus` carve-outs, and late pinning crosses back through a framework port. One release, three migrations (additive schema → carry-over → cleanup).

**Tech Stack:** NestJS + Prisma + Postgres (DDD/CQRS), Angular 21 + Material 3 (signals, zoneless), Cucumber + Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`, ADR `docs/adrs/0011-manufacturing-information-owns-the-recipe.md`. Gherkin (approved, commit `5409657`): `bom-registration/registring-mi.feature` (new), `registring-product.feature`, `registring-standard-bom.feature`, `registring-bom.feature`, `planning/registring-order.feature`, `bom-analyzing/{bom-dashboard,resampling-bom}.feature`, `bom-reporting/{reporting,exporting}-standard-bom.feature`, `bom-reporting/exporting-bom.feature`, `bom-registration/{product-tree,registring-material,registring-component}.feature`, `audit-logging/viewing-audit-log.feature`.

## Global Constraints

- «فعال» is the sales flag only; "current" is «جاری». Never use «فعال», `active` or `isActive` for "current" in code, UI copy or the API (`isCurrent`).
- Current standard BOM of an MI = its most recently registered standard BOM still in existence (`createdAt` desc, then a `registration_sequence` SERIAL as tie-break).
- A daily BOM's pin never moves to a later standard BOM. The only ways to set one are: registration, re-sampling, re-pointing to another MI (current standard of the target MI, or none), and late pinning (null → the next standard BOM registered for its MI).
- Issue #94 everywhere: MI referenced by standard BOM / order / daily BOM → 409 `record-has-dependents` (`recordType: 'ManufacturingInstruction'`, kinds `standard-bom`, `order`, `daily-bom`). A standard BOM a daily BOM is pinned to → kind `daily-bom`. Product / Material / Component referenced by an MI → new kind `manufacturing-instruction` (named by MI code).
- System Admin exceptions exactly as the design's table: MI composition add/replace (#136) and standard length (#126), both confirmed with `applyToRelatedRecords`; MI reorder (#122) for every writer; standard BOM weights/description/«فعال» without confirmation. MI code, MI product and removing a composition line are locked for everyone.
- Roles: MI write = SystemAdmin, Management, FactoryManager; MI read = `PRODUCTION_ROLES`. Standard BOM roles unchanged.
- MI codes: required, unique after `toAsciiDigits`, stored with English digits.
- UI copy (Persian, RTL): menu «روش تولید» under «اطلاعات پایه», directly above «محصولات»; page heading «مدیریت روش‌های تولید»; create dialog «ثبت روش تولید جدید»; offers «محصول با موفقیت ثبت شد. آیا می‌خواهید برای این محصول روش تولید تعریف کنید؟» and «روش تولید با موفقیت ثبت شد. آیا می‌خواهید برای این روش تولید آنالیز استاندارد تعریف کنید؟» (buttons «بله، تعریف روش تولید» / «بله، تعریف آنالیز استاندارد» and «خیر»); row action «تعریف روش تولید مشابه»; no-standard label «بدون آنالیز استاندارد»; current column «جاری» (بله/خیر); the dependents label for the new kind «روش تولید».
- Backend and frontend never reference `acceptance-tests/`. Generated files (`openapi.*`, `frontend/src/app/api/*`, `prisma/migrations/**`) come from their make targets only.
- Done = a green wip-branch CI run (`CLAUDE.local.md`), not local heavy targets.

## Review Focus

1. **Two standard BOMs registered in the same instant for one MI** — "current" must still be one well-defined row (tie-break on `registration_sequence`), and late pinning must pin to the first one committed. Backend task B3 adds a unit test for the ordering and B6 an integration test for concurrent registration (the MI row locked `FOR UPDATE` while registering a standard BOM).
2. **Deleting the only standard BOM of an MI that has unpinned daily BOMs waiting** — legal only when nothing is pinned to it, and the waiting daily BOMs stay unpinned and get pinned to the next one. B6 integration test.
3. **A daily BOM edit that changes nothing about its MI** must not re-pin it, even if a newer standard exists. B5 unit test on `Bom.editRepointed` / edit path.
4. **Orphaned or colliding legacy data in the carry-over** — orphan daily BOM attached by normalised MI code; no match → the migration raises and names them; digit-colliding MI codes → raises and names them. B2 integration tests, plus the pre-release data check (task R1).
5. **The dashboard / export with a mix of pinned and unpinned daily BOMs of one product** — unpinned ones are listed after scored ones and never fail the request; the export writes `-`. B5 unit tests on the handlers.

---

## Pinned contract

### `/manufacturing-instructions` (new, `ManufacturingInstructionController`, tag `Manufacturing Instructions`)

| Route | Roles | Body → Answer |
|---|---|---|
| `GET /manufacturing-instructions?productId=` | `PRODUCTION_ROLES` | → `{ items: ManufacturingInstructionReadModel[] }`, sorted by MI code |
| `GET /manufacturing-instructions/:id` | `PRODUCTION_ROLES` | → `ManufacturingInstructionReadModel` (404 unknown) |
| `POST /manufacturing-instructions` | MI writers | `RegisterManufacturingInstructionDto` → 201 read model |
| `PATCH /manufacturing-instructions/:id` | MI writers | `UpdateManufacturingInstructionDto` → 200 read model |
| `DELETE /manufacturing-instructions/:id` | MI writers | → 204 |

```ts
ManufacturingInstructionReadModel {
  id; miCode; standardLength: number;
  productId; productName /* full name */; productCode: string | null;
  components: { componentId; name; materials: { materialId; name }[] }[]; // stored order
  standardBomCount: number; currentStandardBomId: string | null;
  createdAt; updatedAt;
}
RegisterManufacturingInstructionDto {
  productId: uuid; miCode: string (non-empty); standardLength: number (> 0);
  components: { componentId: uuid; materialIds: uuid[] (min 1) }[] (min 1);
}
UpdateManufacturingInstructionDto {          // every field optional; absent = unchanged
  miCode?; standardLength?; productId?;      // productId/miCode never change on an MI in use
  components?: { componentId: uuid; replacesComponentId?: uuid;
                 materials: { materialId: uuid; replacesMaterialId?: uuid }[] }[];
  standardWeights?: { standardBomId: uuid; componentId: uuid; materialId: uuid; weight: number }[];
  applyToRelatedRecords?: boolean;
}
```

Edit semantics are `products`' issue #122/#136 semantics moved here unchanged: a pure reorder of an MI in use is allowed for every writer; add/replace on an MI in use only for SystemAdmin with `applyToRelatedRecords: true`, every added line needing a positive weight for **every** standard BOM of the MI (400 `standard-weight-required`, `missing: [{ standardBomId, registeredAt, componentName, materialName }]`); a `standardLength` change on an MI in use is SystemAdmin + `applyToRelatedRecords` only, propagated into `bom.standard_length`.

Problem types (new): 409 `mi-code-already-exists` (`miCode`), 400 `manufacturing-instruction-product-not-found`, 400 `manufacturing-instruction-must-have-at-least-one-component`, 400 `manufacturing-instruction-component-must-have-at-least-one-material`, 400 `manufacturing-instruction-component-not-found` / `-material-not-found` (unregistered catalog entry).

### `/standard-boms` (changed)

- `RegisterStandardBomDto` → `{ manufacturingInstructionId: uuid; active: boolean (required, no default); description?; weights: { componentId; materialId; weight > 0 }[] }`. `productId`, `miCode`, `standardLength`, `components` are gone (a body sending them is a 400 — `forbidNonWhitelisted`).
- `UpdateStandardBomDto` → `{ active?; description?; weights? }` — `manufacturingInstructionId` not accepted.
- Weights must name exactly the MI's `(componentId, materialId)` pairs: missing → 400 `standard-bom-weight-missing` (`missing: [{ componentName, materialName }]`); unknown pair → 400 `standard-bom-line-not-in-mi` (`componentId`, `materialId`).
- Read model (`GET /standard-boms`, report rows, detail) gains `manufacturingInstructionId`, `registeredAt`, `isCurrent: boolean`; `miCode`, `productName`, `standardLength` read through the MI; composition lines are the MI's, each with `weight`.
- `GET /standard-boms/report/detail/:miCode` → `GET /standard-boms/report/detail/:id`.
- Report rows sort by MI code, then `registeredAt` desc. Filters unchanged (`miCodes`, `productNames`, `componentNames`, `activeStatuses`). Both export formats add «جاری» (بله/خیر) right before «فعال».
- Registering a standard BOM runs late pinning in its transaction (port below).

### `/orders` (wire unchanged, meaning changed)

`miCodes: string[]` now resolve to MIs (`order-mi-code-not-found` when no MI has the code). `OrderReadModel.miCodes[]` becomes `{ manufacturingInstructionId, miCode, productId, productName }` (was `standardBomId`). An MI without a standard BOM is assignable.

### `/boms` (changed)

- `RegisterBomDto.standardBomMiCode` / `UpdateBomDto.standardBomMiCode` / `LegacyDailyBomDto` → renamed **`miCode`**; every read model's `standardBomMiCode` → `miCode`.
- Read models (`GET /boms/:id`, report rows, dashboard `ProductDailyBom`, preview) gain `standardBomId: string | null` (the pin). Comparison fields (`standardWeight`, `difference`, `score`, `differenceFromStandard`) are `null` when unpinned. A daily BOM's composition is cloned from the MI.
- Dashboard: unpinned daily BOMs after scored ones, then by registration desc.
- Export per-BOM «اختلاف با استاندارد» from the pinned standard's total × standard length; `-` when unpinned.

### `/products` (changed)

`components` disappears from `POST`/`PATCH`/read models; `replacesId`/`standardWeights` on products are gone. A product with an MI is in use (kind `manufacturing-instruction`).

### Framework ports

- `StandardBomPinPropagator` (new, `framework/application/dependents/` beside the other propagators): `pinWaitingDailyBoms(tx, { manufacturingInstructionId, standardBomId }): Promise<void>`. Implemented by `boms` (`PrismaBomsStandardBomPinPropagator`): `UPDATE bom SET standard_bom_id = $2 WHERE manufacturing_instruction_id = $1 AND standard_bom_id IS NULL` by raw SQL (`updated_at` untouched, no event, no audit entry).
- `CompositionOrderPropagator`, `CompositionChangePropagator`, `CorrectionPropagator` keep their shapes; the composition ones are now driven by the MI handlers (keyed by MI id) instead of `products`.
- `ReferencedRecordType` gains `'ManufacturingInstruction'`; `DEPENDENT_KINDS` gains `'manufacturing-instruction'` (between `product-in-use` and `standard-bom`).

### Cross-module queries (`manufacturing-instructions` → `boms`)

`GetManufacturingInstructionByMiCodeQuery(miCode: string)` → `ManufacturingInstructionReadModel` (`EntityNotFound` with the code). `GetCurrentStandardBomQuery(manufacturingInstructionId)` → `{ standardBomId } | null`. `GetStandardBomDetailQuery(standardBomId)` → `{ standardBomId, manufacturingInstructionId, components: [{ componentId, name, materials: [{ materialId, name, weight }] }], totalWeight }` (replaces `GetManufacturingInstructionDetailQuery`). dependency-cruiser carve-outs renamed to match.

### Storage

- `manufacturing_instruction` (`id`, `mi_code` unique, `standard_length`, `product_id`, `product_name`, `product_code`, timestamps), `manufacturing_instruction_component` (`position`), `manufacturing_instruction_material` (`position`) — composition rows referencing catalog ids by plain column (ADR 0004).
- `standard_bom`: + `manufacturing_instruction_id` (FK, NOT NULL after cleanup), + `registration_sequence` SERIAL; − `mi_code`, `standard_length`, `product_id`, `product_name`, `product_code`, `legacy_brand`. `standard_bom_component`/`_material` keep ids, names, positions and weights (names/positions mirror the MI and are rewritten by the same propagators).
- `bom`: + `manufacturing_instruction_id` NOT NULL; `standard_bom_id` becomes nullable (the pin); `standard_bom_mi_code` → `mi_code`.
- `bom_order_mi_code`: `standard_bom_id` → `manufacturing_instruction_id` (unique with `order_id`).
- `product_component`, `product_material`: dropped.

Migrations, in order: `…_manufacturing_instruction_schema` (additive), `…_manufacturing_instruction_carry_over` (one idempotent `DO` block, design § Migration incl. its three edge cases, `RAISE EXCEPTION` naming the offending rows), `…_manufacturing_instruction_cleanup` (drops, NOT NULLs, renames).

---

## QA (`qa-engineer`)

### Task Q1: Automate `registring-mi.feature`

**Files:** `step-definitions/bom-registration/registring-mi.steps.ts`, `screenplay/bom-registration/manufacturing-instruction*.ts`, `screenplay/ui/manufacturing-instructions-page.ts` (Lean Page Object; locators `ASSUMPTION` until the frontend lands), `acceptance-tests/CLAUDE.md` door table.

- [ ] Run `npx cucumber-js --dry-run` on the feature to list undefined steps; reuse every existing step that matches (issue #94 refusals, #110 confirmation, #122 reorder, #136 standard-weights dialog, #128/#133 offer and similar-record tasks) — move their target from product to MI rather than duplicating.
- [ ] Doors: UI for active `When`s on `/manufacturing-instructions` (register, edit, reorder, corrections with the stacked standard-weights dialog — its field label now «وزن استاندارد {material} جز {component} آنالیز استاندارد {registeredAt}» — and confirmation, similar MI, the offer, the menu); API for «تلاش …» access attempts, every precondition and every fact (as یاشار).
- [ ] «آنالیز استاندارد قبلی / جاری روش تولید "X"» resolve through `GET /standard-boms` filtered by MI, ordered by `registeredAt`.
- [ ] Dry-run shows no undefined/ambiguous step; pending is acceptable until the backend lands.
- [ ] Commit `test(acceptance): automate registring MI`.

### Task Q2: Re-target the changed features

**Files:** step definitions and screenplay under `bom-registration/`, `planning/`, `bom-analyzing/`, `bom-reporting/`, `audit-logging/`; shared fixtures (`register-standard-bom.ts`, `register-bom.ts#RegisterBomAndRememberIt`, `define-order.ts`).

- [ ] Fixture funnel: «آنالیز استانداردی با کد MI "X" برای محصول "P"» registers (unless registered) an MI `X` for `P` with the lines the scenario names (reuse `sample-length.ts#noteTheLinesNamedIn`-style read-ahead), then a standard BOM for it. Every standard-BOM precondition goes through this funnel.
- [ ] Rename request fields: `standardBomMiCode` → `miCode`; standard BOM bodies `{ manufacturingInstructionId, active, description, weights }`; product bodies without `components`.
- [ ] New steps from the fork's list: «آنالیز روزانه "X" "بدون آنالیز استاندارد" باشد», «آنالیز استاندارد "MI-300" ثبت و سپس حذف شده باشد», «… با وزن استاندارد "N" مواد اولیه … مقایسه شود» (reads `standardWeight` of that line from `GET boms/:id` or the dashboard), «رویداد "…" توسط مصطفی با نوع رکورد "روش تولید" …», «… لیست آنالیزهای استاندارد … ردیف های زیر …» (report rows with «تاریخ ثبت» Jalali and «جاری»).
- [ ] `brand-in-product-name.feature` and its fixtures (`legacy-standard-boms`, `brand-backfill`) are retired together with the backend's in Task B7 — delete the feature file only after the user confirms at the B7 checkpoint.
- [ ] `--dry-run` across the whole suite: zero undefined, zero ambiguous.
- [ ] Update the door table rows for issues #94, #101, #122, #126, #128, #133, #136, #139, #142 where their wording names product composition; commit `test(acceptance): re-target the suite at MIs`.

## Backend (`backend-engineer`)

### Task B1: `ManufacturingInstruction` and `StandardBom` aggregates (pure domain)

**Files:** `modules/manufacturing-instructions/domain/{manufacturing-instruction.aggregate.ts,standard-bom.aggregate.ts}` (+ specs), `domain/value/`, `domain/events/`.

**Produces:** `ManufacturingInstruction.register({ id, miCode: MiCode, standardLength, product: ProductSnapshot, components })`, `.edit(...)`, `.reorder(componentIds)`, `.changesOnlyCorrectableFields(...)`, `.delete()`; events `ManufacturingInstructionRegistered/Edited/Deleted` (audit record type `ManufacturingInstruction`). `StandardBom.register({ id, manufacturingInstructionId, recipe: MiRecipe, weights, active, description })` where `MiRecipe` is the MI's `(componentId, materialId)` pairs; `.edit(...)`, `.changesOnlyCorrectableFields()` (weights/description/active ⇒ true; anything else is unrepresentable now).

- [ ] Rename the existing aggregate, its value objects, events, repository port and Prisma model to `StandardBom*` (pure rename commit, all tests green, `make lint-architecture` green).
- [ ] Failing specs: MI invariants (≥1 component, each ≥1 material, no duplicate component, MI code normalised); `StandardBom` weights cover the recipe exactly (`missing` lists by recipe order; unknown pair rejected); reorder keeps materials with their component; edit events carry `componentOrder` / composition before-after lines like `Product`'s today.
- [ ] Implement; `make backend/run-unit-tests` green; commit.

### Task B2: Schema and carry-over migrations

**Files:** `prisma/schema/manufacturing-instructions.prisma`, `boms.prisma`, `products.prisma`; migrations via `npx prisma migrate dev --create-only` inside the dev container; `test/integration/manufacturing-instruction-carry-over.int-spec.ts`.

- [ ] Schema migration (additive) per "Storage".
- [ ] Carry-over `DO` block: step 1–6 of the design § Migration; orphan daily BOMs by `toAsciiDigits(mi_code)` match; `RAISE EXCEPTION` listing orphan daily BOM ids/order numbers with no match, and listing colliding MI code pairs, before writing anything.
- [ ] Cleanup migration per "Storage".
- [ ] Integration spec (runs the carry-over SQL read from `prisma/migrations` against seeded pre-cleanup tables in a throwaway schema, as `order-backfill.ts` does): 1:1 mapping with composition from the standard BOM (an unused product line not copied); orders and daily BOMs re-pointed; existing pin = old `standard_bom_id`; orphan re-attached by Persian-digit code; orphan with no match raises; digit collision raises; second run changes nothing.
- [ ] Commit `feat(manufacturing-instructions): MI schema and carry-over`.

### Task B3: MI and standard-BOM application + HTTP

**Files:** `application/commands/{register,edit,delete}-manufacturing-instruction/`, `{register,edit,delete}-standard-bom/`, `application/queries/{list,get}-manufacturing-instructions`, `get-current-standard-bom`, `get-standard-bom-detail`, `get-manufacturing-instruction-by-mi-code`; `infrastructure/http/controllers/manufacturing-instruction/`; `infrastructure/persistence/*`; `exception.mapper.ts`; `.dependency-cruiser.cjs`.

**Consumes:** B1. **Produces:** the contract above; `MiCompositionFactory` (reads `products`' catalog through `GetComponentQuery`/`GetMaterialQuery` or the existing narrow query — one carve-out).

- [ ] Failing handler specs: register/edit/delete MI incl. every problem type; MI in use refusals per kind; SystemAdmin add/replace with standard weights for every standard BOM; standard-length correction calls `CorrectionPropagator` with `{ standardLength }`; reorder calls `CompositionOrderPropagator`; register standard BOM picks current = newest, calls `StandardBomPinPropagator`, locks the MI row `FOR UPDATE`; delete current → next current; standard BOM edit lock only by pinned daily BOMs.
- [ ] `DependentsProbe`s: MI → Product, Component, Material (kind `manufacturing-instruction`); standard BOM rows → nothing outside the module.
- [ ] Implement; `make generate-swagger`; commit.

### Task B4: Products loses composition

**Files:** `modules/products/**` (product aggregate, DTOs, handlers, composition factory, the #122/#136 product paths, persistence), `products/CLAUDE.md`.

- [ ] Remove composition from `Product`, its commands, DTOs and read models; keep folders, naming, codes, corrections of name/code (now also carried into `manufacturing_instruction.product_name/product_code` by a `PrismaManufacturingInstructionsCorrectionPropagator` keyed on `product_id`).
- [ ] Specs updated/deleted accordingly; `make lint-swagger` after `make generate-swagger`; commit.

### Task B5: `boms` against MIs and pins

**Files:** `modules/boms/**` — `BomCompositionFactory`, `StandardBomLookup` (→ `ManufacturingInstructionLookup`), `StandardBomWeights` (by pinned id), `Order`/`OrderMiCode`, `Bom` (`manufacturingInstructionId`, `standardBomId | null`), register/edit/resample handlers, dashboard/report/export/preview handlers, `PrismaBomsStandardBomPinPropagator`, `PrismaBomsCorrectionPropagator` (standard length from the MI), DTO renames.

- [ ] Failing specs: register pins current or none; re-point pins target MI's current or none; an edit without an MI change never re-pins; resample pins current at re-sampling; dashboard scores against the pin, unpinned `score: null` sorted last; export `-`; preview without standard; order accepts an MI without standard.
- [ ] Implement; `make generate-swagger`; commit.

### Task B6: Integration tests

**Files:** `test/integration/manufacturing-instructions.int-spec.ts`, extend `orders.int-spec.ts`.

- [ ] Late pinning commits with the standard BOM and pins pending/approved/rejected daily BOMs without touching review fields or `updated_at`; a pinned daily BOM is not re-pinned; two concurrent standard-BOM registrations for one MI → exactly one current, waiting daily BOMs pinned to the first committed; delete of the only unpinned standard BOM leaves waiting daily BOMs unpinned; MI change + audit entry commit together (ADR 0007).
- [ ] Commit.

### Task B7: Legacy fixtures and docs — **checkpoint with the user**

- [ ] Retire `legacy-standard-boms` and `brand-backfill` testing endpoints (their data shape no longer exists); keep `legacy-daily-boms` (now taking `miCode`) and `order-backfill` only if a remaining scenario uses them. Ask the orchestrator before deleting; the orchestrator confirms `brand-in-product-name.feature`'s retirement with the user.
- [ ] Rewrite `manufacturing-instructions/CLAUDE.md` (drop "Names that still say standard BOM"; MI, standard BOM, current, pinning, late pinning), `boms/CLAUDE.md` (orders, pins, dashboard), `products/CLAUDE.md`, `framework/CLAUDE.md` (new port, kind). Commit `docs(manufacturing-information): update CLAUDE.md files`.

## Frontend (`frontend-engineer`)

### Task F1: Gateways and generated client

- [ ] `make sync-api-contract`; `core/manufacturing-instructions/` gateway (`list(productId?)`, `get`, `register`, `update`, `delete`) mapping to app models; standard-BOM, order, BOM and product gateways follow the renamed/removed fields. Unit specs; commit.

### Task F2: MI page `/manufacturing-instructions`

- [ ] Route (lazy), menu entry «روش تولید» under «اطلاعات پایه» directly above «محصولات», title «روش تولید · کابلان», heading «مدیریت روش‌های تولید».
- [ ] Table (MI code, product full name, product code, standard length) with search; row menu «ویرایش», «حذف», «تعریف روش تولید مشابه», «تعریف آنالیز استاندارد».
- [ ] Form dialog «ثبت روش تولید جدید» / edit: product picker from the tree (lockable via `lockedProductId`), MI code, standard length, the composition editor **moved** from the product form (order buttons, standard-weights dialog per standard BOM labelled by its registration date, issue #110 confirmation).
- [ ] After register: offer dialog (Global Constraints copy); «بله» opens the standard-BOM form with the MI locked.
- [ ] Refusals through `recordHasDependentsMessage()` with the new kind label «روش تولید».
- [ ] Unit specs; add the route to `a11y/accessibility.spec.ts`; `make lint-styles`; commit.

### Task F3: Products page without composition

- [ ] Product form loses composition; similar product copies name/folder/naming only; details dialog shows «روش‌های تولید» (MI code, standard length) or «برای این محصول هنوز روش تولیدی تعریف نشده است.»; post-register offer → MI form with product locked. Unit specs; commit.

### Task F4: Standard-BOM page under MIs

- [ ] Form: MI picker (`<miCode> — <product full name>`), locked when opened from the MI page, read-only MI composition with a weight field per material, «فعال», description; similar standard BOM opens for the source's MI, prefilled.
- [ ] List/report: «تاریخ ثبت» (Jalali) and «جاری» columns; detail by id. Unit specs; commit.

### Task F5: Daily BOMs, dashboard, preview, orders

- [ ] `miCode` rename; «بدون آنالیز استاندارد» where a comparison would be (dashboard card/score cell, preview, `/boms` details); dashboard sorts unpinned last as the API returns. Orders page unchanged except labels reading MIs. Unit specs; `make lint-accessibility` via CI; commit.

## Release (`orchestrator`)

### Task R1: Data check before promoting

- [ ] On staging and production (read-only SQL): count standard BOMs whose `toAsciiDigits(mi_code)` collide; count daily BOMs whose `standard_bom_id` has no row and whose normalised `standard_bom_mi_code` matches no standard BOM. Both must be 0, or fix by hand first (the carry-over would raise and the backend would not boot).
- [ ] Dispatch the wip CI run; on green, commit on `main`; `make promote-staging`; check staging's MI page and dashboard before `make promote-production`.
