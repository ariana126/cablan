# Classify a starred product directly — design

Task: `classify-starred-product`. Plan: [the plan](../plans/2026-12-31-classify-starred-product.md).
Agreed scenarios: [product-classification.feature](../../../acceptance-tests/specs/bom-registration/product-classification.feature)
(tagged `@planned @task-classify-starred-product`).

## Intent and why

A **starred product** has no family. Its manual full name ends in ` *` and its code is `TMP-<n>`. It got that
way in one of two ways: the carry-over migration put it at the root, or it was registered as a temporary
product. Today such a product can reach its proper family only in three separate steps:

1. register a similar, classified product;
2. the System Admin moves every MI from the starred product to the new one;
3. delete the starred product.

That is slow and error-prone. The stakeholder wants to take the starred product itself into the
classification, keeping all its records. In one step, a person:

- picks a family and one allowed value for each of its attributes;
- picks the naming: automatic (the default) or manual.

The product then loses its star and its `TMP-` code, and is filed in the right folder of the tree with its
MIs, standard BOMs and daily BOMs.

## Goals

- **The button.** A starred product's page («پرونده محصول») gets a «طبقه‌بندی محصول» action. It opens a
  form with the same family, attribute and naming choices as registering a product.
- **What changes.** Classifying keeps the product's id, so nothing that references it moves. It changes:
  - its family and values;
  - its full name: automatic by default, or a typed manual name;
  - its folder, made if missing;
  - its own code: the smallest free one in the new folder;
  - its full code.
- **Who.** A starred product **without an MI** may be classified by:
  - Management («مدیر بازرسی»);
  - the Factory Manager («مدیر کارخانه»);
  - the System Admin.
- **A product in use.** A starred product **with an MI** may be classified only by the System Admin, and
  only once they confirm that the change is applied to every related record. The new full name and full code
  are then carried into every snapshot (MIs, daily BOMs and the rest), exactly as an edit's correction is
  carried today. Unconfirmed, nothing is saved.
- **Refusals.**
  - The same 400s as registration refuse a value the branch doesn't allow, or a missing attribute.
  - The usual 409 `product-full-name-taken` refuses a full name that another product already has. The
    starred product then stays as it was.
- **Audit.** Every classification is recorded in «رویدادهای سیستم» by the person who did it.

## Non-goals

- Changing the family or values of a product that already has a family. The existing rule stands: such a
  product is deleted and registered again.
- Merging a starred product into a classified product that already exists. The existing replacement path
  stays: register, move the MIs, delete.
- Classifying from the product list's row menu or the tree. The agreed place is the product's page.
- Bulk classification.
- Any change to the temporary-registration switch. Classification works whether the switch is on or off.

## Anti-goals

- **No duplicate products.** Classifying must never leave two products where there was one, and never lose
  a reference from an MI or a daily BOM.
- **No silent change to history.** Only the System Admin can change what the snapshots of a product in use
  say, after confirming.
- **No unchecked combination.** Classifying must never put a product in a combination that registration
  would refuse.

## Constraints

- **Records in use** (root `CLAUDE.md`, `docs/record-dependency-exceptions.md`).
  - A product an MI references can't be edited.
  - Today's approved exception lets the System Admin correct such a product's name, naming and code, when
    confirmed. Classifying alters exactly the fields that are copied elsewhere: the full name and the full
    code.
  - The stakeholder approved, as a business rule, that the System Admin may classify a product in use, when
    confirmed. The plan adds it to `docs/record-dependency-exceptions.md`.
- **Dependency direction** `boms` → `manufacturing-instructions` → `products`.
  - The products module can't reassign MIs. It can only edit its own product and let the existing
    `CorrectionPropagator`s carry the new full name and full code into the copies.
- **Locks and deferred uniques** (`backend/src/modules/products/CLAUDE.md`).
  - Take the structure lock before reading anything. It is exclusive here, since folders may be made.
  - Lock the product `FOR UPDATE` before asking what references it.
  - `full_name` and `full_code` are deferred uniques.
- **The `.feature` text is agreed**, and nobody changes it.

## Approaches

1. **A new command on the existing product, keeping its id (chosen).**
   - What it is: `POST /products/{id}/classification` → `ClassifyProductCommand` → a new `Product.classify(…)`
     that sets the classification, full name, code and location, and records `ProductClassified`.
   - In-use guard: `RecordDependencies.editRecordInUse()` with `changesOnlyCorrectableFields: true`, as
     `EditProductHandler` does.
   - Trade-offs: one new route and one new event. Every reference stays valid with no work, because the
     product id doesn't change. The copies are corrected by the propagators that already exist.
2. **Server-side orchestration of today's three steps** (register the new product, move each MI, delete the
   old one).
   - Trade-offs: moving MIs belongs to `manufacturing-instructions`, which is downstream of `products`. Doing
     it from here reverses the dependency arrow, or needs a new cross-module port.
   - Rejected: it also creates a second product id, so every daily BOM's reference would have to be rewritten
     too, and the audit trail would show a delete and a register instead of a classification.
3. **Widen `PATCH /products/{id}` with `familyId` and `values`.**
   - Trade-offs: no new route. But the edit's contract and its documentation say that a product's family,
     values and folder never change. Widening it would blur that rule for every classified product, and the
     audit entry would be a plain "Edited".
   - Rejected in favour of a dedicated command with its own refusal for already classified products.

## Technical decisions

1. **Contract** (all **new**):
   - **Route:** `POST /products/{id}/classification`, operation id from `ProductController.classify`.
   - **Roles:** `@Roles(Role.SystemAdmin, Role.Management, Role.FactoryManager)`, the product writers. Any
     other role gets 403.
   - **Body:** `ClassifyProductDto`:
     - `familyId: string` (uuid, required);
     - `values: ChosenValueDto[]` (required, one per attribute, the `RegisterProductDto` shape);
     - `naming?: 'automatic' | 'manual'` (default `'automatic'`);
     - `name?: string` (the full name, manual naming only);
     - `applyToRelatedRecords?: boolean` (the System Admin's confirmation, ignored for other roles, resolved
       by `ApplyToRelatedRecordsResolver` as in `ProductController.update`).
   - **200 response:** the classified product as `ProductSchema` (`ProductReadModel`), with no new fields.
   - **Errors:**
     - 400: `validation-error`, `product-attribute-value-missing`, `product-attribute-value-not-allowed`;
     - 401, 403;
     - 404: `entity-not-found` (the product) and `product-family-not-found`;
     - 409: `product-full-name-taken`, `product-tree-parent-full`, `record-has-dependents`, and **new**
       `product-already-classified`. Its schema is `ProductAlreadyClassifiedSchema`, title "Product Already
       Classified", with a `productId: string` extension.
2. **Handler order** (`ClassifyProductHandler`, inside `UnitOfWork.run()`):
   1. `lock.lockStructureExclusive()`;
   2. `products.lockForEdit([id])`;
   3. load the product, so that an unknown id is a 404;
   4. a product whose `classification()` isn't `null` → `ProductAlreadyClassified`;
   5. load the family and names, build the `ProductClassification`, and `definition.assertAllows(…)`;
   6. `ProductFullName.chosen(naming, name, automatic)`;
   7. `tree.placeFor([...path names])` → `location`, `code` and `missingFolders`;
   8. `recordDependencies.editRecordInUse({ type: 'Product', id }, { applyToRelatedRecords,
      changesOnlyCorrectableFields: true, before: { name, code: fullCode }, after: { name: new full name, code:
      location.fullCodeOf(code) } }, write)`.

   Inside `write`:
   1. `tree.assertFullNameFree(fullName, product.id)`;
   2. save the missing folders;
   3. `product.classify(classification, fullName, code, location)`;
   4. save the product.

   Why this order: the folders and the uniqueness check sit inside `write`, so a refusal makes no folder and
   carries nothing into the copies (`framework/application/dependents/CLAUDE.md`).
3. **Who passes the in-use lock** follows from `editRecordInUse`. Only the System Admin's
   `applyToRelatedRecords` passes it. Management and the Factory Manager get 409 `record-has-dependents`,
   which lists the MIs and is shown in Persian as «… در 1 روش تولید "MI-100" استفاده شده است». This is today's
   exception for correcting a product in use, extended to its classification. The extension is approved by
   the stakeholder and recorded in `docs/record-dependency-exceptions.md`.
4. **`Product.classify(classification, fullName, code, location)`:**
   - It throws a plain `Error` if the product already has a classification. The handler refuses first.
   - It sets every field and records `ProductClassified(productId, previousName, fullName, previousCode,
     code, previousFullCode, fullCode, folderId, previousNaming, naming)`.
   - The old `TMP-` number is never reissued, because the last issued number is stored separately.
5. **Audit:**
   - `audit-logging` gets a `ProductClassifiedAuditHandler`, writing a Product entry with a **new**
     `AuditAction.Classified`.
   - Its lines come from `changedLines` for `name`, `code` and `naming`, as `ProductRenamedAuditHandler`
     does, plus `fullName` and `fullCode`.
   - The frontend action labels gain `Classified: 'طبقه‌بندی'` and `Product: { Classified: 'طبقه‌بندی محصول' }`.
     They also need the changes-dialog wording and the page's icon, as `RegisteredTemporarily` has
     (`frontend/src/app/features/audit-log/`).
   - The agreed event label «طبقه بندی محصول "X" به "Y"» is how the acceptance step names it. The step compares
     the record type, the action and the old and new full names over the API.
6. **Frontend:**
   - `ProductProfilePage` shows a «طبقه‌بندی محصول» button among the page-header actions. It appears only
     when the user may write products (`writable()`) and `product.familyId === null`.
   - The button opens `ProductFormDialog` in a new `mode: 'classify'`. That mode reuses the dialog's family
     and attribute selects, outdated-choice refresh, naming radios and error mapping. It has no «روش ثبت»
     (temporary) choice and no code field. Its title is «طبقه‌بندی «<fullName>»».
   - Saving goes through `CorrectionConfirmation.save(…)`, as an edit does. The first send goes without the
     flag. For the System Admin, a 409 `record-has-dependents` opens the existing confirmation, and «تایید»
     re-sends with `applyToRelatedRecords: true`. Declining saves nothing. For everyone else that 409 goes in
     the form's alert.
   - `product-already-classified` and `product-full-name-taken` go in the form's alert.
   - On success the page re-reads, so the header shows the new name and code, and the button disappears.
   - A new `ProductsGateway.classify(id, body)` wraps the generated client call.
7. **Not architecturally significant** (ADR 0001's test): one command inside one module, on existing
   mechanisms. No ADR.
8. **The docs to update:**
   - `docs/record-dependency-exceptions.md`: the new exception, and "a registered product's family" made
     precise as "a classified product's family".
   - `backend/src/modules/products/CLAUDE.md`: "no route gives one a family" becomes untrue.
   - `frontend/src/app/features/products/CLAUDE.md`: "Nothing puts one in a family: that takes a similar
     product" becomes untrue.

## Decided by the technical person

None.

## Left to the builder

- The exact wording of the confirmation dialog's lines, provided that it names the product's old and new full
  name, as the existing correction confirmation does.
- Whether `ProductClassified` carries the family's id. Audit doesn't need it.
- The internal factoring of `ProductFormDialog`'s new mode, provided that the markup contract in
  `frontend/src/app/features/products/CLAUDE.md` holds: the selects are labelled by the attribute names, and
  «نحوه نام‌گذاری» keeps its options.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/bom-registration/product-classification.feature | rule | "محصول ستاره دار با انتخاب خانواده و یک مقدار مجاز برای همه ویژگی های آن طبقه بندی می شود و با همه سوابقش، بدون ستاره و کد موقت، در مسیر درست درخت قرار می گیرد" | new | - | - |
| acceptance-tests/specs/bom-registration/product-classification.feature | rule | "محصول ستاره دار بدون روش تولید را مدیر بازرسی، مدیر کارخانه و مدیر سیستم طبقه بندی می کنند و محصول ستاره دار دارای روش تولید را فقط مدیر سیستم و با تایید اعمال در همه اطلاعات و سوابق مرتبط" | new | - | - |
| acceptance-tests/specs/bom-registration/product-classification.feature | scenario | "طبقه بندی محصول ستاره دار با نامی که محصول دیگری دارد" | new | "نام کامل هر محصول در کل نرم افزار یکتا است، حتی اگر خانواده، ویژگی ها یا مسیر دو محصول متفاوت باشد" | - |

### Notes for automating them

- **New step definitions, pending today** in
  `acceptance-tests/step-definitions/bom-registration/classify-starred-product.planned.steps.ts`:
  - the classify sentences, by each actor, with and without a manual name and with the confirmation;
  - «محصولی با کد "TMP-254" در ریشه درخت نباشد»;
  - «محصول "…" با کد "TMP-254" همچنان در ریشه درخت باشد».

  Replace them with one definition per sentence shape, not per row.
- **«رویداد "…" توسط … در رویدادهای سیستم ثبت شده باشد»** already matches the regular expression in
  `registring-temporary-product.steps.ts`. Its task `EnsureTheTemporaryProductEventWasRecorded`
  (`screenplay/audit-logging/temporary-product-audit.ts`) throws on a label it doesn't know, so it needs a
  branch for `طبقه بندی محصول "(.+)" به "(.+)"`.
- **«اما اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند»** is `product-tree.steps.ts`'s existing step. The
  When before it must leave the System Admin's unconfirmed attempt where that step expects it.
- **«محصول "…" در پوشه "…" ثبت شده باشد»** is `product-tree.steps.ts`'s dual step. After a `Then` it checks.
- These Givens already exist and set the scenarios up:
  - «محصول "…" با کد "TMP-254" در ریشه درخت باشد»;
  - «روش تولید "MI-100" برای آن محصول ثبت شده باشد»;
  - «آنالیز روزانه "ORD-5001" با کد MI "MI-100" ثبت شده باشد».
