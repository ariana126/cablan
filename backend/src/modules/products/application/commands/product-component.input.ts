// The raw, not-yet-validated shape a controller hands to `RegisterProductCommand`
// / `EditProductCommand` for each component (and, within it, each material) to
// register. Deliberately plain strings, not `ComponentName`/`MaterialName`
// value objects: they are constructed only inside `ProductCompositionFactory`,
// which validates each name and resolves it to an already-registered
// `Component`/`Material` (see src/modules/products/CLAUDE.md).
export interface RegisterProductMaterialInput {
  readonly name: string;
}

export interface RegisterProductComponentInput {
  readonly name: string;
  readonly materials: RegisterProductMaterialInput[];
}

// Edit-only shapes: a composition entry carrying an `id` refers to a
// component/material that is already part of *this* product's current
// composition and should be kept as-is, rather than registered as a new
// master row (see `ProductCompositionFactory.reconcileComponentLines`).
// `RegisterProduct*Input` above stay id-less on purpose: registration
// (`POST /products`) always creates every entry from scratch, so there is
// never an existing composition to reconcile against.
//
// Issue #136 adds `replacesId`, never given with `id`: the entry is resolved
// by name like a new one and replaces, in place, the current line with that
// id (a material: within the same component). And `standardWeights`, on an
// added material (neither `id` nor `replacesId`) of a product in use: its
// standard weight for each standard BOM of the product, which only the
// System Admin's correction carries into them.
export interface StandardWeightInput {
  readonly standardBomId: string;
  readonly weight: number;
}

export interface EditProductMaterialInput extends RegisterProductMaterialInput {
  readonly id?: string;
  readonly replacesId?: string;
  readonly standardWeights?: readonly StandardWeightInput[];
}

export interface EditProductComponentInput extends RegisterProductComponentInput {
  readonly id?: string;
  readonly replacesId?: string;
  readonly materials: EditProductMaterialInput[];
}
