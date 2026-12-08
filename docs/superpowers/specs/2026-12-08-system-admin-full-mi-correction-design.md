# System Admin's full correction of an MI in use — design (issue #147)

## Capability

The System Admin (یاشار) may correct **everything** of an MI («روش تولید») that a standard BOM, an
order or a daily BOM uses: besides what issues #122/#126/#136 already allowed (reorder, standard
length, add, replace), now also its **MI code**, its **product**, and **removing** a component or a
material. Every such correction is confirmed with `applyToRelatedRecords`; before the confirmation
he is told which records it touches (count of standard BOMs; count and order numbers of orders and
daily BOMs). Every other role keeps today's 409 `record-has-dependents`.

## Scenarios (registring-mi.feature)

New or changed by the approved proposal (UI-voiced ones marked **UI**):

- «تلاش برای ویرایش روش تولیدی که استفاده شده» (changed: more examples for مصطفی/کامرانی) — **UI** (form refusal; QA's existing door).
- «تغییر کد MI روش تولیدی که سفارش، آنالیز استاندارد و آنالیز روزانه دارد» — **UI**.
- «تغییر کد MI روش تولید استفاده شده به کد تکراری» — **UI** (form error).
- «تغییر محصول روش تولیدی که آنالیز استاندارد و آنالیز روزانه دارد» — **UI**; its last `Then` reads the dashboard, the daily BOM report and its export.
- «حذف مواد اولیه از روش تولیدی که آنالیز استاندارد و آنالیز روزانه تایید شده دارد» — **UI**.
- «حذف جز از روش تولیدی که آنالیز استاندارد و آنالیز روزانه دارد» — **UI**.
- «آنالیز روزانه ای که پس از حذف ثبت می شود» — **UI** registration of the daily BOM; the removal is a passive precondition (API).
- «تلاش مدیر سیستم برای حذف آخرین جز یا آخرین مواد اولیه یک جز» — **UI** (form/field or alert error).
- «گفتن سوابق اثرپذیر پیش از تایید» — **UI** (the confirmation dialog's text).
- «تایید نکردن اعمال اصلاح در سوابق مرتبط» (outline) — **UI** (declines the confirmation).
- «ثبت رویداد اصلاح چند مورد روش تولید با هم», «ثبت رویداد تغییر محصول روش تولید» — **UI** action, audit read over the API.

Removed: the two «مدیر سیستم هم … تغییر نمی دهد / حذف نمی کند» rules.

## The slice

### Backend (`manufacturing-instructions`, `boms`, `audit-logging`, framework ports)

- `ManufacturingInstruction.classifyRevision()` stops refusing MI code, product and line removal
  for the System Admin with `applyToRelatedRecords: true`; they become part of the one correction,
  alongside reorder / standard length / add / replace. Without the flag, or for any other role, an
  MI in use still answers 409 `record-has-dependents`. Nothing new in the request:
  `PATCH /manufacturing-instructions/:id` already carries `miCode`, `productId`, `standardLength`,
  `components` (a line the MI has and the body omits = removed) and `applyToRelatedRecords`.
- Invariants still hold for the admin: at least one component, at least one material per
  component (400 `manufacturing-instruction-must-have-at-least-one-component` /
  `manufacturing-instruction-component-must-have-at-least-one-material`), MI code unique
  (409 `mi-code-already-exists`). These 400s/409 come before the dependents' handling, so a refused
  correction is never saved.
- **Propagation, in the edit's transaction, with no event/audit entry of the dependents:**
  - MI code → every daily BOM's `bom.mi_code` and every order line's `bom_order_mi_code.mi_code`
    of that MI (`boms`, through a framework propagator port — the existing `CorrectionPropagator`
    for record type `ManufacturingInstruction` is the natural fit). Standard BOMs read it through
    the MI already.
  - Product → the MI re-snapshots the product through `MiCompositionFactory`
    (`GetProductQuery(forSnapshot)`); `boms` rewrites `bom.product_name`/`product_code` and
    `bom_order_mi_code.product_id`/`product_name`/`product_code` of that MI. Dashboard, daily BOM
    report and export read those, so the old daily BOMs show under the new product.
  - Removal → `standard_bom_material` rows of the removed lines (and the `standard_bom_component`
    of a removed component) are deleted from every standard BOM of the MI (the
    `CompositionChangePropagator` path learns "removed"). **Daily BOMs are not touched**: a removed
    line stays there with its measured weight, review untouched (no history is deleted). A daily
    BOM line with no standard weight in its pinned standard BOM is compared as "no standard
    weight", like any other such line.
- **Impact preview:** `GET /manufacturing-instructions/:id/dependents`, guarded like the MI writes
  (`SystemAdmin, Management, FactoryManager`), answers 200
  `{ dependents: [{ kind, count, names }] }` — the same entries the 409 `record-has-dependents`
  carries (kinds `standard-bom`, `order`, `daily-bom`; `names` are MI codes for standard BOMs and
  order numbers for orders and daily BOMs, in a stable order: order number ascending). Empty
  `dependents` when nothing uses the MI. 404 for an unknown MI.
- **Audit:** still one `ManufacturingInstruction` `Edited` entry per correction, with `miCode`,
  `productName` and composition lines (`مغزی: مسی، قلع` → `مغزی: مسی`; a removed component its line
  → `''`) — the existing change keys.

### Frontend (`/manufacturing-instructions` MI form)

- For the System Admin, the edit dialog of an MI in use lets him change MI code and product and
  remove components/materials (whatever is disabled today for in-use MIs is enabled for him only).
- The correction confirmation dialog (issue #110's, stacked over the form) opens on every MI
  correction that needs `applyToRelatedRecords`, and before it shows its buttons it loads
  `GET …/dependents` and shows one sentence:
  «این اصلاح روی ۱ آنالیز استاندارد، ۱ سفارش «ORD-5001» و ۲ آنالیز روزانه «ORD-5002»، «ORD-5003» اثر می‌گذارد.»
  (Persian digits; kinds with count 0 left out; parts joined by «، » and the last by « و »;
  standard BOMs by count only.) «تایید» saves with `applyToRelatedRecords: true`, «انصراف» saves
  nothing.
- Duplicate MI code and the at-least-one invariants show as the form already shows them.

### QA

Automates the scenarios above in the doors marked, reusing `mi-form.ts`,
`mi-composition-correction.ts`, `mi-correction-effects.ts`, the shared correction confirmation and
the dashboard / report / export questions.

## Decisions expensive to reverse

- No new command fields: corrections stay one `PATCH` with `applyToRelatedRecords`.
- One read endpoint for the preview, returning the dependents envelope's shape so frontend and
  backend reuse one vocabulary.
- Removed lines stay in daily BOMs (stakeholder's answer «الف»); only standard BOMs lose them.
- Snapshots (daily BOM and order line MI code / product) are rewritten, not left historical
  (stakeholder's answers 2 and 3).

## Risks

- Removing a line from standard BOMs while a daily BOM keeps it: the comparison code must cope with
  a daily BOM line missing from its pinned standard BOM (dashboard, preview, export, score).
- Product change moves the MI's dependency between products; the old product becomes deletable
  if nothing else uses it — intended.
- Race between the preview and the save: the preview is advisory; the save itself re-checks under
  the MI's `FOR UPDATE` lock.
