// What the System Admin's correction of an MI's composition in use changes
// (issues #136, #147), as plain data: `ManufacturingInstruction
// .compositionCorrectionBy()` answers it before anything is written, so that
// every snapshot of the composition can be brought along after the MI is
// saved. Ids are strings, names as the MI stores them, positions 0-based in
// the corrected composition.

/** One material line the correction adds — to a component kept, replaced or added. */
export interface AddedMiLine {
  readonly componentId: string;
  readonly componentName: string;
  readonly materialId: string;
  readonly materialName: string;
  readonly componentPosition: number;
  readonly materialPosition: number;
}

/** A component the correction replaces with another, in place. */
export interface ReplacedMiComponent {
  readonly previousComponentId: string;
  readonly componentId: string;
  readonly name: string;
}

/** A material of one component the correction replaces with another, in place; `componentId` is the component's id after any replacement. */
export interface ReplacedMiMaterial {
  readonly componentId: string;
  readonly previousMaterialId: string;
  readonly materialId: string;
  readonly name: string;
}

/** A component the correction removes, with every material of it (issue #147). */
export interface RemovedMiComponent {
  readonly componentId: string;
}

/** A material the correction removes from a component it keeps or replaces; `componentId` is the component's id after any replacement (issue #147). */
export interface RemovedMiMaterial {
  readonly componentId: string;
  readonly materialId: string;
}

/** One component of the corrected composition, its materials in order. */
export interface CorrectedComponentLayout {
  readonly componentId: string;
  readonly materialIds: readonly string[];
}

export interface MiCompositionCorrection {
  readonly added: readonly AddedMiLine[];
  readonly replacedComponents: readonly ReplacedMiComponent[];
  readonly replacedMaterials: readonly ReplacedMiMaterial[];
  readonly removedComponents: readonly RemovedMiComponent[];
  readonly removedMaterials: readonly RemovedMiMaterial[];
  /** The whole corrected composition, components and materials in order. */
  readonly finalComposition: readonly CorrectedComponentLayout[];
}
