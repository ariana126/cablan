# 0011. The MI owns the recipe; standard BOMs are successive measuring standards under it

- **Status:** Accepted
- **Date:** 2026-12-07

## Context

A product's name is unique, but a product is made in several variations, each from its own
components and raw materials. Until now the composition lived on the **product**, and the MI
(Manufacturing Information, «روش تولید») — the recipe of one variation — existed only implicitly,
as three fields of a standard BOM: its product, MI code and standard length. The model could not
say "this product has two recipes", and it tied QC's measuring standard to basic production
information that other teams will read.

[0009](0009-module-structure.md) created the `manufacturing-instructions` module on the assumption
that an MI *is* what a standard BOM holds, renamed the standard BOM aggregate
`ManufacturingInstruction` inside the backend, and left "how MI revisions work" open. The domain
says otherwise: the MI is the recipe, and a standard BOM says how to measure what that recipe
makes. They are two records with two lifecycles.

Alternatives considered:

- **MI inside `products`**, next to the components and materials its composition references, with
  only standard BOMs in `manufacturing-instructions`. It keeps that coupling local, but makes
  `products` the dumping ground 0009 warned of and leaves the MI outside the module named for it,
  although other teams' modules will read MIs.
- **Revising an MI in place** (versioned recipes). Rejected: a different recipe is a different
  product variation, so it is a different MI with its own code. What changes over time is the
  measuring standard.
- **Comparing every daily BOM against the MI's current standard.** Rejected: registering a new
  standard would change past QC judgements, and old standard BOMs would be pointless.

## Decision

We will model the MI as its own aggregate, `ManufacturingInstruction`, in the
`manufacturing-instructions` module. It holds one product (by id, with snapshots of its full name
and full code), a unique MI code, a standard length, and the ordered composition: components and
their materials, cloned by id and name from `products`' catalog. **Products no longer have a
composition.**

We will rename what the module calls `ManufacturingInstruction` today back to **`StandardBom`**, an
aggregate of the same module that references its MI by id (a real foreign key, since both live in
the module). A standard BOM holds a standard weight for every material line of its MI, a
description and the sales flag «فعال». An MI has any number of standard BOMs. The most recently
registered one still in existence is the MI's **current** standard BOM. «فعال» is a separate
concept, used by sales, and is not affected.

We will not revise MIs. Recipes do not change; measuring standards do, as successive standard
BOMs.

Orders list MIs. A daily BOM is registered for an order and one of its MIs, clones the MI's
composition, and is **pinned** to the standard BOM that was current at registration. If the MI
has no standard BOM yet, the daily BOM is pinned to the next one registered for that MI. A pin
never moves to a later standard BOM.

Dependencies still point one way: `boms` → `manufacturing-instructions` → `products`.

## Consequences

- **The model says what the domain says.** One product can have several recipes, and QC's
  standards can change without rewriting history.
- **The composition crosses a module boundary.** An MI's composition references `products`'
  components and materials. The MI module registers a `DependentsProbe` for them, as standard
  BOMs already did. 0009's argument that product composition should stay local to `products`
  no longer applies, because products have no composition. The coupling is now MI → catalog, a
  narrow read through the `QueryBus`.
- **The System Admin exceptions follow the data.** The composition correction (#136) and
  component reordering (#122) move from the product to the MI. The standard-length correction
  (#126) moves from the standard BOM to the MI. The product name and code corrections now also
  carry into MIs. See the design.
- **History is kept by reference, not copied.** Pinning keeps old standard BOMs alive, and
  issue #94's rule locks them while any daily BOM is pinned to them.
- **A one-time migration** turns every existing standard BOM into an MI. Composition that no
  standard BOM measured is dropped.
- **0009's open question on MI revisions is settled** by this record.

## Compliance

- `.dependency-cruiser.cjs` keeps `boms` → `manufacturing-instructions` → `products` as narrow
  carve-outs. `products` imports nothing from `manufacturing-instructions`.
- The backend's integration suite pins that a newer standard BOM never changes an existing daily
  BOM's pin, and that late pinning runs in the standard BOM's registration transaction.
- The acceptance suite's standard-BOM, MI, daily-BOM and dashboard features describe current
  standards, pinning and comparison against the pinned standard.

## Notes

- Design: `docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`.
- Decided with the product owner on 2026-12-07. That includes choosing the module, pinning
  daily BOMs, allowing daily BOMs without a standard and late pinning them, the System Admin
  exceptions, and the migration's edge cases.
- Amends [0009](0009-module-structure.md). That ADR's decision (six modules, their direction)
  stands, but its picture of the MI as "what today's standard analysis holds" does not.
