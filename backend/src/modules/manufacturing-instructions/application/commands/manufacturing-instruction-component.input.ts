// The raw shapes a controller hands to the MI commands for its composition:
// catalog ids as plain strings, resolved (and checked registered) by
// `MiCompositionFactory`.

/** One component of an MI being registered, with its materials in order. */
export interface RegisterMiComponentInput {
  readonly componentId: string;
  readonly materialIds: readonly string[];
}

/**
 * One material of a component of an edited MI: a material the component
 * holds is kept, one with `replacesMaterialId` replaces that material of it
 * in place, any other is added.
 */
export interface EditMiMaterialInput {
  readonly materialId: string;
  readonly replacesMaterialId?: string;
}

/**
 * One component of an edited MI: a component the MI holds is kept (its
 * materials referring to its own), one with `replacesComponentId` replaces
 * that component in place (its materials referring to the replaced one's),
 * any other is added (its materials all added).
 */
export interface EditMiComponentInput {
  readonly componentId: string;
  readonly replacesComponentId?: string;
  readonly materials: readonly EditMiMaterialInput[];
}

/** A standard weight for one line the System Admin's correction adds, for one standard BOM of the MI. */
export interface StandardWeightInput {
  readonly standardBomId: string;
  readonly componentId: string;
  readonly materialId: string;
  readonly weight: number;
}
