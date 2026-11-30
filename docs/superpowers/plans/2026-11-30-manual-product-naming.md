# Manual product naming — plan

Design: `docs/superpowers/specs/2026-11-30-manual-product-naming-design.md`. Issue #141.

## Contract (pinned for all agents)

- `POST products` body: `{ name: string, code: string, folderId?: string|null, components: [...], naming?: 'path'|'manual' }` — `naming` default `'path'`; `name` may be `''` only when naming is `'path'` and `folderId` is set.
- `PATCH products/:id` body: as today plus `naming?: 'path'|'manual'` (absent = unchanged).
- Product read model (`GET products`, POST response): adds `naming: 'path'|'manual'`.
- Refusals: empty full name → 400 `validation-error`, field `name`; sibling name → 409
  `product-tree-name-taken`; full name → 409 `product-full-name-taken` (`fullName`); in use →
  409 `record-has-dependents`; System Admin with `applyToRelatedRecords: true` passes.
- Migration: `products.naming TEXT NOT NULL DEFAULT 'path'` (check in ('path','manual')); the
  `(folder_id, name)` unique made partial to exclude `name = ''`.

## Backend (`backend/src/modules/products`)

1. `ProductNaming` VO; `Product` holds it; `register(name, code, location, components, naming)`,
   `relocate(name, code, location, naming)`, `followLocation` keeps manual full names; empty full
   name / empty manual name refused (mapped to 400 on `name`). `ProductName` allows empty.
2. `ProductRenamed` event gains `previousNaming`, `naming`; a naming-only change records it.
3. Register / edit commands and handlers take `naming`; edit treats a naming change as a name
   change (dependents check, System Admin correction, correction propagation of the full name).
   Similar sibling-name check skips empty names.
4. Read model `naming`; Prisma schema + migration; mapper; DTOs; OpenAPI regenerated.
5. Audit handler: `naming` change line.

## Frontend (`frontend/`)

1. Product form: radio group «نحوه نام‌گذاری» («بر اساس مسیر» default, «دستی»); text field
   «عبارت تکمیلی» (path, optional) / «نام کامل» (manual, required); `<output>` «نام کامل محصول»
   live preview from the chosen «پوشه»'s folder names. Sends `naming`.
2. Edit and similar product open with the product's `naming` and `name`.
3. Tree node label: `name`, or `fullName` when `name` is empty.

## QA (`acceptance-tests/`)

1. Step definitions for every new sentence of the two features (doors per the design).
2. `RegisterProduct` / edit tasks: set the naming radio; the name field's locator by mode.
3. Product-path lookup: a path's last segment is matched against the product's own `name` in that
   folder (manual products' full names don't follow their path).
4. Carry-over: precondition `POST products` without `naming`; the `When` re-applies migrations
   (`POST testing/migrations`, idempotent); `Then` reads `naming === 'path'` and the full name.
