# System Admin's full MI correction — plan (issue #147)

Design: `docs/superpowers/specs/2026-12-08-system-admin-full-mi-correction-design.md`.
Feature: `acceptance-tests/specs/bom-registration/registring-mi.feature`.

## Contract (pinned)

- `PATCH /manufacturing-instructions/:id` — unchanged body:
  `{ miCode?, productId?, standardLength?, components?: [{ componentId, materialIds, replacesComponentId?, replacesMaterialId? … as today }], standardWeights?, applyToRelatedRecords? }`.
  On an MI in use:
  - System Admin + `applyToRelatedRecords: true` → 200, and MI code / product / removals are now
    allowed and propagated.
  - anyone else, or no flag → 409 `record-has-dependents` (`recordType: 'ManufacturingInstruction'`, `dependents: [{ kind, count, names }]`).
  - duplicate code → 409 `mi-code-already-exists` (`miCode`); empty composition → 400
    `manufacturing-instruction-must-have-at-least-one-component`; a component with no material →
    400 `manufacturing-instruction-component-must-have-at-least-one-material`.
- **New** `GET /manufacturing-instructions/:id/dependents` → 200
  `{ "dependents": [ { "kind": "standard-bom" | "order" | "daily-bom", "count": number, "names": string[] } ] }`.
  Roles: SystemAdmin, Management, FactoryManager (403 otherwise). Unknown id → 404. `names`:
  orders and daily BOMs by order number, ascending; standard BOMs by MI code.
- Audit (`GET audit-log`): one `ManufacturingInstruction` / `Edited` entry per correction; change
  lines `miCode` (`MI-100` → `MI-101`), `productName` (old full name → new), composition lines
  `مغزی: مسی، قلع` → `مغزی: مسی` (removed component: its line → `''`).
- Daily BOM reads (`GET boms/:id`, report, dashboard, export) show the new `miCode` and
  `productName`; `GET orders` shows the new MI code on the order's lines. A removed line remains in
  existing daily BOMs' `components` with its weight; standard BOMs (`GET standard-boms`) lose it.

## Confirmation sentence (pinned, frontend renders / QA reads)

`این اصلاح روی ۱ آنالیز استاندارد، ۱ سفارش «ORD-5001» و ۲ آنالیز روزانه «ORD-5002»، «ORD-5003» اثر می‌گذارد.`
Persian digits; a kind with no dependents left out; standard BOMs by count only; **an order whose
number is already named by one of the listed daily BOMs is left out of the orders part** (every
daily BOM belongs to an order of the same number, issue #101, so it would otherwise be told twice —
`GET …/dependents` itself stays factual and lists every order); orders and daily
BOMs «N <label> «n1»، «n2»»; parts joined by «، » with « و » before the last. Shown inside issue
#110's correction confirmation dialog (`role="dialog"`), before «تایید» / «انصراف». QA compares
after making digits Latin, ZWNJ a space, and treating «» and "" alike.

## Tasks

### QA (`acceptance-tests/`)
1. Step definitions for every new/changed step of the scenarios listed in the design, doors as
   marked there; reuse existing steps wherever the sentence already exists (dry-run proves no
   duplicates/undefined).
2. Admin corrections through the MI edit form + correction confirmation (confirm / decline);
   the preview scenario stops at the open confirmation and reads its text, then checks the MI over
   the API.
3. Facts over the API (MI, standard BOMs, daily BOMs, orders, audit log); product-change dashboard
   / report / export `Then` reuses the existing bom-analyzing / bom-reporting questions.
4. Update `acceptance-tests/CLAUDE.md`'s registring-mi row.

### Backend (`backend/`)
1. Domain: `classifyRevision()` / `MiRevision` admit MI code, product and removal as System Admin
   corrections; invariants unchanged.
2. Application: `EditManufacturingInstructionHandler` re-snapshots a changed product, runs the
   propagators; `GetManufacturingInstructionDependentsQuery` + handler.
3. Infrastructure: `GET …/:id/dependents`; standard BOM line removal in the composition-change
   propagator; `boms` propagators for MI code and product (daily BOMs + order lines); comparison
   code tolerant of a daily-BOM line absent from its standard BOM; OpenAPI regenerated; module
   CLAUDE.md updated.
4. Unit tests + an integration test that the correction and its propagation commit together.

### Frontend (`frontend/`)
1. Gateway method for `GET …/dependents` (generated client).
2. MI edit form: System Admin may change MI code, product, remove lines on an MI in use.
3. Correction confirmation for MI shows the pinned sentence (loading state while it loads).
4. Specs; a11y unchanged routes.
