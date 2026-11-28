// The raw, not-yet-validated shape a controller hands to
// `RegisterBomCommand`/`EditBomCommand` for each component (and, within it,
// each material) to clone into the BOM's composition. Mirrors
// `manufacturing-instructions`' own `RegisterManufacturingInstructionComponentInput`: these never
// create a new master row — `componentId`/`materialId` must already exist in
// the referenced standard BOM's current composition (see
// `BomCompositionFactory`), so there is no id-optional "new vs reused"
// distinction, and registering and editing a BOM's composition validate and
// clone the same way.
// `weight` is `null` for a line left unmeasured (issue #136) — which only an
// edit may send, for a line stored unmeasured; the `Bom` refuses the rest.
export interface BomMaterialInput {
  readonly materialId: string;
  readonly weight: number | null;
}

export interface BomComponentInput {
  readonly componentId: string;
  readonly materials: BomMaterialInput[];
}
