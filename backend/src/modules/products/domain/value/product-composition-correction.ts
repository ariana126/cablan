// What the System Admin's correction of a product's composition in use changes
// (issue #136), as plain data: `Product.compositionCorrectionBy()` answers it
// before anything is written, so that every snapshot of the composition can
// be brought along after the product is saved. Ids are strings, names as the
// product stores them, positions 0-based in the corrected composition.

/** One material line the correction adds — to a component kept, replaced or added. */
export interface AddedProductLine {
  readonly componentId: string;
  readonly componentName: string;
  readonly materialId: string;
  readonly materialName: string;
  readonly componentPosition: number;
  readonly materialPosition: number;
}

/** A component the correction replaces with another, in place. */
export interface ReplacedProductComponent {
  readonly previousComponentId: string;
  readonly componentId: string;
  readonly name: string;
}

/** A material of one component the correction replaces with another, in place; `componentId` is the component's id after any replacement. */
export interface ReplacedProductMaterial {
  readonly componentId: string;
  readonly previousMaterialId: string;
  readonly materialId: string;
  readonly name: string;
}

/** One component of the corrected composition, its materials in order. */
export interface CorrectedComponentLayout {
  readonly componentId: string;
  readonly materialIds: readonly string[];
}

export interface ProductCompositionCorrection {
  readonly added: readonly AddedProductLine[];
  readonly replacedComponents: readonly ReplacedProductComponent[];
  readonly replacedMaterials: readonly ReplacedProductMaterial[];
  /** The whole corrected composition, components and materials in order. */
  readonly finalComposition: readonly CorrectedComponentLayout[];
}
