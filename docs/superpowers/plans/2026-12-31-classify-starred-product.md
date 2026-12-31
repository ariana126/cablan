# Classify a Starred Product Directly: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A product without a family (name ending in ` *`, code `TMP-<n>`) can be given a family and values in
place, from its page. It keeps its id and its records, and its new full name and code reach every snapshot.

**Architecture:**
- **Backend:** a new `ClassifyProductCommand` in `products`, behind `POST /products/{id}/classification`.
  - It places the product as `RegisterProductHandler` does.
  - It guards the change as `EditProductHandler` does, with `RecordDependencies.editRecordInUse()` and
    `changesOnlyCorrectableFields: true`.
  - It records a new `ProductClassified` event, which `audit-logging` projects as a new `Classified` action.
- **Frontend:** a new `classify` mode of `ProductFormDialog`, opened from the product's page, saving through
  `CorrectionConfirmation`.

**Tech Stack:**
- backend: NestJS, CQRS, Prisma;
- frontend: Angular, signal forms, Material;
- acceptance tests: Cucumber, Serenity/JS.

**Spec:** `docs/superpowers/specs/2026-12-31-classify-starred-product-design.md`. Read it whole first; its
"Technical decisions" are binding.

## Global Constraints

- The agreed Gherkin in `acceptance-tests/specs/bom-registration/product-classification.feature` is not
  edited, except to remove the `@planned @task-classify-starred-product` tags.
- **Route:** `POST /products/{id}/classification`, `@Roles(Role.SystemAdmin, Role.Management,
  Role.FactoryManager)`, 200 with `ProductSchema`.
- **Body `ClassifyProductDto`:**
  - `familyId: string` (uuid, required);
  - `values: ChosenValueDto[]` (required);
  - `naming?: 'automatic' | 'manual'` (default `'automatic'`);
  - `name?: string` (manual naming only);
  - `applyToRelatedRecords?: boolean` (System Admin only, ignored otherwise).
- **New problem type:** 409 `product-already-classified`, title `Product Already Classified`, extension
  `productId: string`.
- **Reused problem types:**
  - 400: `validation-error`, `product-attribute-value-missing`, `product-attribute-value-not-allowed`;
  - 404: `entity-not-found`, `product-family-not-found`;
  - 409: `product-full-name-taken`, `product-tree-parent-full`, `record-has-dependents`.
- **New audit action:** `Classified` on record type `Product`.
- **Frontend labels:**
  - `Classified: 'طبقه‌بندی'`;
  - `Product: { Classified: 'طبقه‌بندی محصول' }`;
  - the button «طبقه‌بندی محصول»;
  - the dialog title «طبقه‌بندی «<fullName>»».
- Records in use: only the System Admin's `applyToRelatedRecords` passes for a product an MI references.
  Management and the Factory Manager get 409 `record-has-dependents`.
- Task order follows root `CLAUDE.md`: QA (red), backend, `make sync-api-contract` (main session), frontend,
  docs (main session).

## Review Focus

- **Already classified.** A classified product sent to the route must be refused with 409
  `product-already-classified` and left unchanged. The test is in Task 2.
- **Refused in use.** When a product in use is refused, no folder is made and nothing is saved. Folders are
  made only inside `write`. The test is in Task 2.
- **Uniqueness is the product's own.** Manually naming the product with its own old name minus the star must
  pass: the uniqueness check excludes the product itself. The test is in Task 2.
- **Unconfirmed.** A System Admin who declines the confirmation in the dialog must leave the product
  untouched, and the dialog stays open. The test is in Task 4.
- **The button.** It shows for a writable starred product only, never for a classified one or a reader. The
  test is in Task 4.

---

### Task 1: Acceptance automation (qa-engineer, red)

**Files:**
- Modify: `acceptance-tests/specs/bom-registration/product-classification.feature`: remove every
  `@planned @task-classify-starred-product` tag (two rules, one scenario). Nothing else.
- Delete: `acceptance-tests/step-definitions/bom-registration/classify-starred-product.planned.steps.ts`.
- Modify: `acceptance-tests/step-definitions/bom-registration/product-classification.steps.ts`: the real
  definitions.
- Modify or create in `acceptance-tests/screenplay/bom-registration/`: a `ClassifyProduct` task (UI for the
  active voice, HTTP for attempts, as the area's `CLAUDE.md` says).
- Modify: `acceptance-tests/screenplay/audit-logging/temporary-product-audit.ts` and `view-audit-log.ts`
  (the `AuditAction` union gains `'Classified'`).

**Interfaces:**
- Consumes: the route and body in Global Constraints. In the UI, the button «طبقه‌بندی محصول» on the
  product's page, and a dialog with the same labelled selects and «نحوه نام‌گذاری» radios as the create form.
- Produces: nothing other tasks use.

- [ ] **Step 1: Read** `acceptance-tests/CLAUDE.md`, `acceptance-tests/screenplay/bom-registration/CLAUDE.md`
  and `acceptance-tests/screenplay/audit-logging/CLAUDE.md`.
- [ ] **Step 2: Replace the pending definitions** with one definition per sentence shape. Delete the
  `.planned.steps.ts` file (write it empty). The shapes are:
  - When `/^(\S+) محصول "([^"]*)" را (?:با نام دستی "([^"]*)" )?در خانواده "([^"]+)" با ((?:[^"]+"[^"]*")+) طبقه بندی می کند( و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند)?$/`
    - It runs through the UI.
    - When the confirming suffix is present, it confirms the System Admin's dialog.
    - When it is absent and the product has an MI, it leaves the confirmation open, so that
      `product-tree.steps.ts`'s «اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند» declines it.
  - When `/^(\S+) تلاش می کند محصول "([^"]*)" را در خانواده "([^"]+)" با ((?:[^"]+"[^"]*")+) طبقه بندی کند$/`
    goes over HTTP.
    - Parse the values with the same helper as the existing «… محصولی … ثبت می کند» step (line ~248).
  - Then `محصولی با کد {string} در ریشه درخت نباشد`.
  - Then `محصول {string} با کد {string} همچنان در ریشه درخت باشد`.
- [ ] **Step 3: Teach `EnsureTheTemporaryProductEventWasRecorded`** the label `/^طبقه بندی محصول "(.+)" به "(.+)"$/`.
  It must expect exactly one `Classified` entry of record type `Product` by the persona, whose lines show
  `name` going from the first group to the second.
- [ ] **Step 4: Run** `make acceptance-tests/check-steps`.
  Expected: no undefined or ambiguous step, and no parse error.
- [ ] **Step 5: Run** `make acceptance-tests/typecheck`, `make acceptance-tests/lint` and
  `make acceptance-tests/format`. Expected: clean.
- [ ] **Step 6: Run the new scenarios** with
  `make run-acceptance-tests ACCEPTANCE_PATHS="specs/bom-registration/product-classification.feature"`.
  Expected: the new scenarios FAIL (route 404, button missing) and every existing scenario still passes.
- [ ] **Step 7: Commit** with the message
  `test(acceptance): classify a starred product (red)`.

### Task 2: Backend command, route and audit (backend-engineer)

**Files:**
- Create in `backend/src/modules/products/application/commands/classify-product/`:
  - `classify-product.command.ts`;
  - `classify-product.handler.ts`;
  - `classify-product.handler.spec.ts`.
- Create: `backend/src/modules/products/domain/events/product-classified.event.ts`.
- Create: `backend/src/modules/products/application/exceptions/product-already-classified.exception.ts`.
  Export it from `index.ts`, and map it in `infrastructure/http/exception.mapper.ts` to 409.
- Modify: `backend/src/modules/products/domain/product.aggregate.ts` (`classify`), and its spec.
- Modify: `backend/src/modules/products/application/commands/index.ts`.
- Create: `backend/src/modules/products/infrastructure/http/controllers/product/dto/classify-product.dto.ts`,
  with its spec.
- Modify: `backend/src/modules/products/infrastructure/http/controllers/product/product.controller.ts`
  (`classify`).
- Modify: `backend/src/modules/products/infrastructure/http/controllers/product-tree.problems.ts`
  (`ProductAlreadyClassifiedSchema`).
- Modify: `backend/src/modules/audit-logging/application/service/audit-log.repository.ts`
  (`AuditAction.Classified = 'Classified'`).
- Create: `backend/src/modules/audit-logging/application/event-handlers/products/product-classified.handler.ts`.
  Register it where the other product handlers are, and test it in `products-audit.handlers.spec.ts`.
- Regenerate: `make backend/generate-swagger`.
- Modify: `backend/src/modules/products/CLAUDE.md`. Rewrite "no route gives one a family"; a product
  without a family is given one only by `ClassifyProductHandler`.
- Modify: the `audit-logging` `CLAUDE.md`, only if it lists actions.

**Interfaces:**
- Consumes: `ProductTree.placeFor`, `assertFullNameFree`, `ProductClassifications`, `ProductTreeLock`,
  `ProductRepository.lockForEdit` and `RecordDependencies.editRecordInUse`, all existing.
- Produces:
  - `class ClassifyProductCommand(productId: Identity, familyId: Identity, values: ChosenValue[], naming: ProductNaming | undefined, name: ProductName | undefined, applyToRelatedRecords: ApplyToRelatedRecords)`;
    copy the type of the last parameter from `EditProductCommand`.
  - The handler returns `ProductReadModel`.
  - `Product.classify(classification: ProductClassification, fullName: ProductFullName, code: TreeNodeCode, location: TreePath): void`.
  - `class ProductClassified(productId, previousName, fullName, previousCode, code, previousFullCode, fullCode, folderId: string | null, previousNaming, naming)`,
    with every name and code as a string. `previousCode` is `''` when there is none.
  - `ProductAlreadyClassified.of(productId: string)`.
  - In OpenAPI: `ClassifyProductDto`, `ProductAlreadyClassified`, and `Classified` in the audit action enum.

- [ ] **Step 1: Read** `backend/CLAUDE.md`, `backend/src/modules/products/CLAUDE.md`,
  `backend/src/framework/application/dependents/CLAUDE.md` and `backend/src/modules/audit-logging/CLAUDE.md`.
- [ ] **Step 2: Write the failing aggregate tests** in `product.aggregate.spec.ts`:
  - `classify gives a temporary product its classification, full name, code and folder`. Expect:
    `classification()` is the given one, `fullName()` the given one, `code()` the new one, and `folderId()`
    the path's folder.
  - `classify records ProductClassified with old and new names and codes`. For a `TMP-254` product, expect
    the event's `previousFullCode: 'TMP-254'` and its `fullCode` to be the path's full code plus the code.
  - `classify throws for a product that has a family`.
- [ ] **Step 3: Write the failing handler tests** in `classify-product.handler.spec.ts`, on
  `product-classification-world.ts`. Use the family «کابل شبکه» as the feature's background defines it.
  1. `classifies a starred product without an MI`: the product is in folder
     `کابل شبکه › مس › 0.52 › ساده › U/UTP › Legrand`, its full name is `کابل شبکه مس 0.52 U/UTP Legrand`
     (automatic), and its full code no longer starts with `TMP-`.
  2. `keeps a manual name, its own old name without the star allowed`: name `کابل شبکه مس 0.52 UTP LEGRAND`
     is saved.
  3. `refuses a classified product with ProductAlreadyClassified, changing nothing`.
  4. `refuses a disallowed value as registration does` (`0.60` under `مس`) and
     `refuses a missing attribute` (no `مارک`).
  5. `refuses a full name another product has with ProductFullNameTaken, making no folder`.
  6. `refuses a product an MI references without applyToRelatedRecords, making no folder`: the probe stub
     returns an MI. Expect `RecordHasDependents`, the folder count unchanged, and the product unchanged.
  7. `applies it with the System Admin's applyToRelatedRecords and passes before/after to the propagator`.
     `before` is `{ name: 'کابل شبکه مس 0.52 UTP LEGRAND *', code: 'TMP-254' }`; `after` is the new full name
     and full code.
- [ ] **Step 4: Run** `make backend/run-unit-tests`. Expected: the new tests FAIL.
- [ ] **Step 5: Implement** the event, the exception, `Product.classify` and `ClassifyProductHandler`, in
  the order of the spec's Technical decision 2. Folders and `assertFullNameFree` go inside the `write`
  callback.
- [ ] **Step 6: Implement the route.**
  - Add `ClassifyProductDto`, reusing `ChosenValueDto` and `whenSent`.
  - Add `ProductController.classify(@Param('id') id, @Body() body, @CurrentUser() user): Promise<ProductReadModel>`.
    Add the controller method last within the class, so the spec order moves least.
  - Add `ProductAlreadyClassifiedSchema`.
  - Document every response listed in Global Constraints.
- [ ] **Step 7: Add the audit.** Add `AuditAction.Classified` and `ProductClassifiedAuditHandler`.
  - It writes `AuditRecordType.Product`, `AuditAction.Classified`, and `changedLines` of `name`, `code` and
    `naming` (with `PRODUCT_NAMING_LABELS`), plus `fullName` and `fullCode`.
  - Spec: `projects ProductClassified as a Product Classified entry with the old and new name`.
- [ ] **Step 8: Run** `make backend/run-unit-tests`, `make backend/lint`, `make backend/format`,
  `make backend/lint-architecture`, `make backend/generate-swagger` and `make backend/lint-swagger`.
  Expected: all green, and the spec regenerated.
- [ ] **Step 9: Run** `make backend/run-integration-tests`. Expected: green.
- [ ] **Step 10: Update** `backend/src/modules/products/CLAUDE.md` (Classification bullet 1) and commit:
  `feat(products): classify a product without a family in place`.

### Task 3: Sync the contract (main session)

- [ ] **Step 1: Run** `make sync-api-contract`. Expected: the frontend's spec copy and its generated client
  gain `ClassifyProductDto` and the classify operation, with no other diff beyond Task 2's.
- [ ] **Step 2: Commit** with the message `chore(frontend): sync API contract`.

### Task 4: Frontend (frontend-engineer)

**Files:**
- Modify: `frontend/src/app/core/products/products-gateway.ts`
  (`classify(id: string, body: ClassifyProductDto): Observable<AppProduct>`).
- Modify: `frontend/src/app/features/products/product-form-dialog.ts` (`mode: 'classify'`), with its spec.
- Modify: `frontend/src/app/features/products/product-actions.ts`
  (`classify(product: AppProduct): Observable<unknown>`).
- Modify: `frontend/src/app/features/products/product-profile-page.ts`, with its spec.
- Modify: `frontend/src/app/features/products/server-errors.ts` (`product-already-classified` in the alert),
  with its spec.
- Modify: in `frontend/src/app/features/audit-log/`:
  - `action-labels.ts` and `audit-log-changes-dialog.ts` (wording `'طبقه‌بندی‌شده'`);
  - `audit-log-page.ts` (icon `'edit'`);
  - the action union in `frontend/src/app/core/audit-log/audit-log-gateway.ts`;
  - their specs.
- Modify: `frontend/src/app/features/products/CLAUDE.md`. Replace "Nothing puts one in a family: that takes
  a similar product." with the classify mode, and state its alert rules.

**Interfaces:**
- Consumes: the generated client's classify operation and `ClassifyProductDto` (Task 3), `CorrectionConfirmation`
  and `withCorrection` (`frontend/src/app/ui/correction-confirmation/`).
- Produces: nothing other tasks use.

- [ ] **Step 1: Read** `frontend/CLAUDE.md`, `frontend/src/app/core/CLAUDE.md`,
  `frontend/src/app/ui/CLAUDE.md` and `frontend/src/app/features/products/CLAUDE.md`. Use the
  `cablan-design-system` skill.
- [ ] **Step 2: Write the failing page tests** in `product-profile-page.spec.ts`:
  - `shows «طبقه‌بندی محصول» for a product writer on a product without a family`;
  - `hides it for a product with a family`;
  - `hides it for a role that can't write products`.
- [ ] **Step 3: Write the failing dialog tests** in `product-form-dialog.spec.ts`, for classify mode:
  - `is titled «طبقه‌بندی «کابل شبکه مس 0.52 UTP LEGRAND *»» and has no «روش ثبت» and no code`;
  - `posts familyId, values and naming 'automatic' to classify`;
  - `posts name only in manual naming`;
  - `puts product-full-name-taken and product-already-classified in the form's alert`;
  - `for the System Admin, re-sends with applyToRelatedRecords: true after confirming a record-has-dependents`;
  - `declining the confirmation sends nothing more and keeps the dialog open`;
  - `for another role, puts record-has-dependents in the alert worded as products with an MI`.
- [ ] **Step 4: Write the failing audit tests.** In `action-labels.spec.ts`: `['Classified', 'طبقه‌بندی']` and
  `['Product', 'Classified', 'طبقه‌بندی محصول']`, plus the changes-dialog wording.
- [ ] **Step 5: Run** `make frontend/run-unit-tests`. Expected: the new tests FAIL.
- [ ] **Step 6: Implement.**
  - The gateway method.
  - The dialog mode: it reuses the family and attribute selects, the outdated-choice refresh, the naming
    radios and the error mapping; it has no temporary way and no code. It saves through
    `this.correction.save((apply) => this.productsGateway.classify(id, withCorrection(body, apply)), …)`.
  - `ProductActions.classify`.
  - The page-header button with icon `edit`, shown when `writable()` and `familyId === null`. On close the
    page re-reads.
  - The labels.
- [ ] **Step 7: Run** `make frontend/run-unit-tests`, `make frontend/lint`, `make frontend/lint-styles` and
  `make frontend/format`. Expected: green.
- [ ] **Step 8: Update** `frontend/src/app/features/products/CLAUDE.md` and commit:
  `feat(products): «طبقه‌بندی محصول» on a starred product's page`.

### Task 5: Docs and done (main session)

- [ ] **Step 1: Edit** `docs/record-dependency-exceptions.md`, "Products and their classification".
  - Add the bullet: "Classify a product without a family (marked ` *`, coded `TMP-<n>`) that is in use: give
    it a family and values, its full name and code following. Confirmed, and carried into every snapshot.
    Management and the Factory Manager may classify one only while it has no MI."
  - In the "Nobody" list, change "changes a registered product's family or values" to "changes a classified
    product's family or values".
- [ ] **Step 2: Run** `make run-guardrails`. Expected: all ten checks green.
- [ ] **Step 3: Run the scoped or full acceptance suite.** Use the floor that `make acceptance-scope`
  prints, and **add** `audit-logging`, because of the new audit action. Expected: green, the new scenarios
  included.
- [ ] **Step 4: Write the run record** and land as root `CLAUDE.md` says.
