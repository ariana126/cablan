# System Admin exceptions to "records in use can't be edited or deleted"

The rule is in the root `CLAUDE.md`. This lists every approved way past it. Only the System Admin has
them, unless a line says otherwise. Anything not listed still gets the 409, Technical Manager included.

**"Confirmed"** below means sent with `applyToRelatedRecords`, after the confirmation names the affected
records. What it carries into other records differs per correction, and so does the port that carries it: a
module holding a copy registers the matching propagator (`backend/src/framework/application/dependents/`).

## Any record in use

Design: `docs/superpowers/specs/2026-11-04-system-admin-dependency-exceptions-design.md`.

- Correct its name, and a material's code. Confirmed, and carried into every snapshot of it
  (`CorrectionPropagator`).

## Maintenance

Same design.

- Delete PM executions.
- Delete an inactive PM plan row with its executions.
- Delete retired equipment with everything under it.
- Reactivate retired equipment.
- Complete the missing specialties of maintenance activities, in use or not, **without** confirmation. All of
  them at once, and only ever filling in a missing one (design
  `docs/superpowers/specs/2026-11-03-activity-specialty-and-operating-hours-design.md`).

## Standard BOM

Design: `docs/superpowers/specs/2026-11-19-system-admin-standard-bom-correction-design.md`.

- Correct its weights, description and active flag, **without** confirmation. Never its MI or its set of
  lines. Its daily BOMs keep their review, weights and history.

A standard BOM is in use only once a daily BOM is pinned to it. A daily BOM is pinned to the standard BOM
that was current when it was registered, or late-pinned to the next one.

## MI (manufacturing information, «روش تولید»)

The recipe lives on the MI, not the product (ADR 0011). Designs, in `docs/superpowers/specs/`:
`2026-11-28-system-admin-product-composition-correction-design.md`,
`2026-12-08-system-admin-full-mi-correction-design.md` and, for the order of components,
`2026-11-18-product-component-order-design.md`.

**Reordering components is open to every writer of MIs, without confirmation.** It is carried into the
standard and daily BOMs (`CompositionOrderPropagator`).

The rest is the System Admin's, confirmed after reading `GET /manufacturing-instructions/:id/dependents`:

| Correction | Its standard BOMs | Its daily BOMs | Carried by |
| --- | --- | --- | --- |
| add a component or material | take a standard weight each | show it unmeasured (weight `null`) | `CompositionChangePropagator` |
| replace a component or material | keep every weight | keep every weight, review and history | `CompositionChangePropagator` |
| remove a component or material | lose the line | keep the line and its measured weight | `CompositionChangePropagator` |
| standard length | — | take the new length | `CorrectionPropagator` |
| code or product | — | take it, and order lines too | `CorrectionPropagator` |

## Orders

Design: `docs/superpowers/specs/2026-11-05-order-management-design.md`; details in
`backend/src/modules/boms/CLAUDE.md`.

- **Adding an MI code to an order in use is open to every writer of orders**, without confirmation
  (`POST /orders/:id/mi-codes`): it changes no daily BOM. Editing the order's MIs in any other way is
  refused, for the System Admin too.
- Renumber an order in use. Confirmed, and carried into its daily BOMs.
- Delete an order in use, together with its daily BOMs.

## Products and their classification

Design: `docs/superpowers/specs/2026-12-15-product-classification-design.md`.

- Change the classification of products in use: rename a family or a value, what shows in names and in
  which order, the order of attributes in the tree, add an attribute. The **Factory Manager** may do this
  too, but only while no product it alters has an MI. Every such change lists the products it alters, is
  applied once `confirmed`, and is carried into every snapshot.
- Correct the code of a folder or product in use, and switch a product's naming between automatic (its
  family's name and the values shown) and manual (typed whole). Confirmed.
- Classify a product without a family (marked ` *`, coded `TMP-<n>`) that is in use: give it a family and
  values, its full name and code following (design
  `docs/superpowers/specs/2026-12-31-classify-starred-product-design.md`). Confirmed, and carried into every
  snapshot. Management and the Factory Manager may classify one only while it has no MI.

**Nobody**, the System Admin included:

- makes, renames, moves or deletes a folder: folders follow from the products;
- changes a classified product's family or values: it is deleted and registered again;
- removes a value a product uses, or an attribute from a family with products.

Every tree code is the system's, the smallest free `01`–`99` under its parent, and an edit may only set
another free one.

## Temporary products: no exception of their own

They follow the rule, and the exceptions above, like any product (design
`docs/superpowers/specs/2026-12-16-temporary-product-registration-design.md`). While the System Admin has
the switch on, product writers may register one by its full name alone: no family, marked ` *`, coded
`TMP-<n>`, the one code outside `01`–`99` and never given twice.
