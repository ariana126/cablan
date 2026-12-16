# Temporary product registration implementation plan

> Executed through `/develop-feature`: one agent per project, each with
> `superpowers:test-driven-development`. Only the orchestrator commits.

**Goal:** the System Admin switches temporary product registration on and off; while on, product writers
register a product by its full name alone.

**Architecture:** a singleton aggregate and two handlers in the backend's `products` module, two audit
additions, one section and one form choice in the frontend.

**Tech stack:** what the repo has. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-16-temporary-product-registration-design.md`. Read it first.
**Scenarios:** `acceptance-tests/specs/bom-registration/registring-temporary-product.feature`.

## Global constraints

- Gherkin is read-only. Persian, RTL. Classified registration (`POST /products`) doesn't change.
- Work only in this worktree; never commit. An own Compose stack uses `-p <default>-i152`.

## HTTP contract (binding for all three agents)

| Route | Body | Answer | Roles |
|---|---|---|---|
| `GET /api/temporary-product-registration` | – | 200 `{ enabled: boolean }` | `PRODUCTION_ROLES` |
| `PUT /api/temporary-product-registration` | `{ enabled: boolean }` | 200 `{ enabled: boolean }` | System Admin |
| `POST /api/temporary-products` | `{ name: string }` | 201, the body of `POST /api/products` | System Admin, Management, Factory Manager |

A temporary product reads `{ name: "<X> *", fullName: "<X> *", naming: "manual", code: "TMP-<n>",
fullCode: "TMP-<n>", folderId: null, familyId: null, familyName: null, attributes: [] }`.

Problem types: 409 `temporary-product-registration-disabled` (new, no extension); 409
`product-full-name-taken` (existing shape, with the starred name); 400 `validation-error` on `name` or
`enabled`; 403 as everywhere.

Audit entries (`GET /api/audit-log`): switching on is `recordType` `TemporaryProductRegistration` (new),
`action` `Activated` (new); switching off the same type with `Deactivated`; both without change lines.
Registering is `Product` / `RegisteredTemporarily` (new), with the lines of `Registered` (`name`, `code`,
`fullName`, `fullCode`).

## Markup contract (binding for QA and frontend; names exact, ZWNJ as written)

- `/product-classification`, System Admin only: `region` «ثبت محصول موقت» (heading of that name) holding
  one `switch` (`mat-slide-toggle`) named «ثبت محصول موقت». `aria-checked` is the saved state and moves
  only once the server answered; a failure is a `role="alert"` in the region.
- `/products` › «محصول جدید» and «تعریف محصول مشابه», while the switch is on: `radiogroup` «روش ثبت» with
  radios «بر اساس خانواده و ویژگی‌ها» (preselected) and «محصول موقت (بدون طبقه‌بندی)», above everything
  else in the form. It is absent while the switch is off.
- With «محصول موقت (بدون طبقه‌بندی)» chosen, the form holds the one textbox «نام کامل» and «ذخیره»: no
  family, attribute, «نحوه نام‌گذاری» or «مسیر در درخت». A hint says what name will be stored.

## Review focus

- The highest temporary product is deleted or recoded: its number isn't given again (backend).
- The switch goes off while a registration waits for the lock: refused, nothing stored (backend).
- «X*», «X *», « X » and «*» typed as names (backend value object; frontend hint agrees).
- The families read fails or is empty: a temporary product can still be registered (frontend).
- Switching the way back and forth in the form loses neither the choices nor the name (frontend).

## Task 1: QA — Business Flow and Technical layer

Follow the door table (UI for active `When`s, API for `Given`s and access-denied attempts).
- [ ] Steps, tasks and questions for every scenario; reuse the bindings that exist (product at the root
  with a code, family and allowed values, MI, order, daily BOM, access denied).
- [ ] «… را فعال / غیرفعال می کند»: UI switch, then wait for `aria-checked`. Registering a temporary
  product and the duplicate-name attempt: UI dialog, the latter reading its alert, which must hold the
  starred name. Attempts by roles without access, and attempts while the switch is off: API.
- [ ] The similar-product attempt while off: UI. Open «تعریف محصول مشابه» of «کابل NYY *», ensure there is
  no «روش ثبت», type the manual name, choose no family, save: the form stays open with its error.
- [ ] Audit outline: `GET audit-log` as یاشار, per the mapping above, with the actor and for the product
  its `fullName` line.
- [ ] Typecheck, lint and a whole-suite dry-run clean. Update the door table in `acceptance-tests/CLAUDE.md`.

## Task 2: Backend — domain and application (`backend/src/modules/products`)

- [ ] `domain/value/temporary-product-name`: the typed name → the starred `ProductName`
  (spec, "The star"); empty throws `ProductFullNameEmpty`.
- [ ] `TreeNodeCode.temporary(n)` → `TMP-<n>`, and reading `n` back: a number for `TMP-<n>`, nothing for
  `07`, `TMP-B3` or `TMP-`.
- [ ] `TemporaryProductRegistration` aggregate: `enable()`, `disable()` (an event each, none when nothing
  changes), `isEnabled()`, and issuing the next code given the highest number held now: refuses with
  `TemporaryProductRegistrationDisabled` when off, else `max(held, last issued) + 1`, remembered. Port
  `TemporaryProductRegistrationRepository`.
- [ ] `Product.registerTemporary(fullName, code)`: root, no classification, records
  `TemporaryProductRegistered` (the fields of `ProductRegistered`).
- [ ] Commands `RegisterTemporaryProduct`, `SetTemporaryProductRegistration`; query
  `GetTemporaryProductRegistration`. Both commands: `UnitOfWork.run`, `lockStructureExclusive()` first.
  Registering checks the switch, then `ProductTree.assertFullNameFree`.
- [ ] `audit-logging`: three handlers, `AuditRecordType.TemporaryProductRegistration`,
  `AuditAction.Activated` and `AuditAction.RegisteredTemporarily`.

## Task 3: Backend — infrastructure

- [ ] Table `temporary_product_registration` (`id`, `enabled`, `last_number`), migration seeding one row
  (off, the highest number used; spec, "Numbers are never reused"). Mapper, repository (no row → off, 0).
- [ ] Two controllers with DTOs, exception mapping, `route-roles.spec.ts`, regenerated OpenAPI.
- [ ] Integration spec: number after deletion, concurrent registrations get distinct numbers, a switch-off
  racing a registration, the audit entry committing with the change, the migration's seed.

## Task 4: Frontend

- [ ] Gateway in `core/products/` for the three routes; `PROBLEM` entry and wording «ثبت محصول موقت غیرفعال
  است.»; a permission of its own for the switch (System Admin alone).
- [ ] The section on `/product-classification`, shown whatever the families' read does.
- [ ] The way in `ProductFormDialog`, read afresh each time it opens. A failed read of the switch offers the
  classified way only, with a retry. A similar product's name is prefilled without its star.
- [ ] After saving, the unclassified section is selected, the row marked and the MI offered, as for any
  new product.
- [ ] Audit labels: record type «ثبت محصول موقت»; `Activated` «فعال‌سازی», `RegisteredTemporarily` «ثبت
  موقت»; by record «فعال‌سازی ثبت محصول موقت», «غیرفعال‌سازی ثبت محصول موقت», «ثبت محصول موقت».
- [ ] Accessibility: stub the new route in `a11y/accessibility.spec.ts` (switch on) and grade the section and
  the temporary form.
