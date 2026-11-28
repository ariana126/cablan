# System Admin correction of a product's composition in use — design

Issue #136. Feature file: `acceptance-tests/specs/bom-registration/registring-product.feature`
(the stakeholder-approved Gherkin of the issue's `cablan:gherkin-proposal` comment).

## Capability

A new **System Admin exception** to the dependency rule (root `CLAUDE.md`, issues #94/#110): the
System Admin may **add** components or materials to, and **replace** a component or a material of,
a product that standard BOMs use. The change is carried into every standard BOM and daily BOM of
that product, after he confirms «اعمال در اطلاعات و سوابق مرتبط». **Removing** a component or a
material stays refused for everyone (409 `record-has-dependents`). Every other role — Management,
the Factory Manager included — keeps today's refusal.

## Scenarios (new or changed in this feature)

| Rule / scenario | Voice |
| --- | --- |
| Outline «تلاش برای تغییر ترکیب محصولی که آنالیز استاندارد دارد» (now مصطفی **and** کامرانی) | UI attempt (issue #94's door) |
| «افزودن مواد اولیه به جز محصولی که آنالیز استاندارد و آنالیز روزانه دارد» | **UI** |
| «افزودن جز به محصولی که آنالیز استاندارد و آنالیز روزانه دارد» | **UI** |
| «وزن استاندارد مواد اولیه تازه برای هر آنالیز استاندارد جداگانه تعیین می شود» | **UI** |
| «افزودن مواد اولیه بدون تعیین وزن استاندارد برای همه آنالیزهای استاندارد» | **UI** (the weights dialog's field error) |
| «جایگزینی مواد اولیه …» / «جایگزینی جز …» | **UI** |
| Outline «تلاش مدیر سیستم برای حذف از ترکیب …» | UI attempt |
| «تایید نکردن اعمال تغییر ترکیب در سوابق مرتبط» | **UI** |
| «آنالیزهای روزانه قبلی پس از افزودن مواد اولیه اطلاعات ثبت شده خود را حفظ می کنند» | **UI** action, API facts |
| «ثبت رویداد تغییر ترکیب محصول» | **UI** action, API audit facts |

## The slice

### Decisions (expensive to reverse)

1. **No new endpoint.** The change rides on `PATCH /products/:id` with `applyToRelatedRecords: true`
   — the same route and flag as issue #110's name correction. Three new **optional** request fields
   on the existing composition entries:
   - component entry `replacesId?: uuid` — this entry (no `id`) replaces the current component with
     that id; it is resolved by `name` like a new one; its material entries keep their `id`s, which
     refer to the replaced component's materials;
   - material entry `replacesId?: uuid` — this entry (no `id`) replaces the current material with
     that id within the same component; resolved by `name`;
   - material entry `standardWeights?: [{ standardBomId: uuid, weight: number }]` — for an **added**
     material (no `id`, no `replacesId`) of a product in use: one per standard BOM of the product.
   A material of an added component is an added material too and carries `standardWeights`.
2. **Who and when.** On a product a standard BOM references, `EditProductHandler` lets the edit
   through `RecordDependencies.editRecordInUse()` only if the caller is the System Admin, the flag
   is set (`ApplyToRelatedRecordsResolver`, as today), and the edit **removes nothing**: every
   current component is kept (`id`) or replaced (`replacesId`), and every current material of a
   kept component is kept or replaced. Name correction and reordering may ride along. Otherwise the
   ordinary 409 `record-has-dependents`, nothing written. The product's own invariants (≥1
   component, ≥1 material per component, registered names, no component twice in a product, no
   material twice in a component) still hold → their existing 400s (a duplicate made by an add or
   a replacement is refused by the same invariant as at registration; if no such invariant exists
   today, add `product-composition-duplicate-entry` 400).
3. **Missing standard weight** — an added material lacking a positive weight for one of the
   product's standard BOMs (or naming a standard BOM not of this product) → **400
   `standard-weight-required`** with extension `missing: [{ miCode, componentName, materialName }]`,
   checked after the dependents guard has granted the correction, before anything is written. The
   UI prevents it client-side; the API is the backstop.
4. **Propagation, synchronous, in the edit's transaction.** A new framework port
   `CompositionChangePropagator` beside `CompositionOrderPropagator` (`propagate(reference, change)`)
   with the change as data: `added` lines (component id/name, material id/name, position, and
   weights per standard BOM id), `replacedComponents` (`previousComponentId`, `componentId`,
   `name`), `replacedMaterials` (`componentId` — the component's id *after* any replacement,
   `previousMaterialId`, `materialId`, `name`) and the product's final component order.
   `editRecordInUse()` calls it after the write, like the order propagators.
   - `manufacturing-instructions`: every standard BOM of the product gets the added lines with *its*
     weight, the replaced ids and names swapped in place (weights kept), components re-positioned in
     the product's order. `standard_bom.updated_at` not bumped, no event, no audit entry.
   - `boms`: every daily BOM of those standard BOMs gets the added lines **unmeasured** (weight
     `null`), the replaced ids/names swapped (weights kept), positions following the standard BOM.
     No weight, review (`approval_status`, `reviewed_by`, `management_note`,
     `pending_review_changes`), `edit_history`, `registered_by`/`created_at` or `bom.updated_at`
     changes; no event, no audit entry; nothing deleted.
5. **A daily BOM line may be unmeasured.** `bom_material.weight` becomes nullable (migration).
   `GET /boms/:id`, the report rows, the dashboard lines and `GET /boms/:id/weight-differences`
   carry `weight` / `actualWeight` as `number | null` and `difference` `null` for such a line.
   Sums (`weightPerMeter`, export) skip nulls; the dashboard's score ignores unmeasured lines.
   Registration and re-sampling still require every weight. `PATCH /boms/:id` accepts `weight: null`
   only for a line stored unmeasured (it stays so); any other missing weight is the usual 400.
6. **Audit: one entry.** The product's composition change records one event,
   `ProductCompositionCorrected(productId, previous, current)` (`ProductComponentSnapshot[]`),
   projected by audit-logging as the product's `Edited` entry with `component` lines (the existing
   `compositionReplacementChanges()` pairing): e.g. `component` «مغزی: مسی» → «مغزی: آلومینیوم».
   If the same edit corrects the name or reorders, it stays **one** `Edited` entry. No entry for the
   standard or daily BOMs.

### UI (frontend, `features/products/`)

The product edit dialog, for the System Admin, edits a product in use like any other: add rows,
change an existing row's component or material picker (a **replacement** — the row remembers its
original id and sends `replacesId`), remove rows (still refused by the API). On «ثبت»:

1. send without the flag (unchanged); on 409 `record-has-dependents`, if the visitor
   `canCorrectRecordsInUse` and the edit removes nothing, it is correctable;
2. if it adds materials, open **`StandardWeightsDialog`** (stacked): title «وزن استاندارد مواد اولیه
   تازه», one number field per (standard BOM of the product × added material), labelled exactly
   «وزن استاندارد {material} جز {component} آنالیز استاندارد {miCode}», required and positive —
   empty shows the field's `mat-error` «وزن استاندارد را وارد کنید.» on submit (submit stays
   enabled, nothing sent); footer «انصراف» / «ادامه». Standard BOMs from `GET /standard-boms`
   filtered by the product id;
3. then the existing `CorrectionConfirmationDialog` («اعمال در اطلاعات و سوابق مرتبط», «تایید» /
   «انصراف»); «تایید» re-sends with `applyToRelatedRecords: true` and the weights; declining
   anywhere sends nothing and leaves the edit dialog open.

Daily BOM views show an unmeasured line's weight as «ثبت نشده» (report detail, dashboard card,
preview, export cell empty); the daily BOM edit form shows its weight field empty and required.

## Risks

- Nullable daily-BOM weights touch many reads (dashboard score, export sums, preview). The backend
  must sweep every consumer of `bom_material.weight`; the frontend every `AppBom*` weight.
- The removal check must be by id, not by name, or a replacement reads as removal + addition.
- Orders hold MI codes only and need nothing.

## User notes

Every commit message must contain "Refs #136" and none may use closing keywords.
