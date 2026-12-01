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

// What a registration or a re-sample sends for each line (issue #143): the
// weight of the *sample*, weighed on the command's sample length — never a
// weight per metre, which the daily BOM computes from it. An edit's
// `BomMaterialInput.weight`, by contrast, is the weight per metre itself.
export interface SampledMaterialInput {
  readonly materialId: string;
  readonly sampleWeight: number;
}

export interface SampledComponentInput {
  readonly componentId: string;
  readonly materials: SampledMaterialInput[];
}

/**
 * A sample in the shape `BomCompositionFactory` clones: each line carrying
 * its sample weight, for the daily BOM to turn into its weight per metre.
 */
export function sampleToClone(
  sample: SampledComponentInput[],
): BomComponentInput[] {
  return sample.map((component) => ({
    componentId: component.componentId,
    materials: component.materials.map((material) => ({
      materialId: material.materialId,
      weight: material.sampleWeight,
    })),
  }));
}
