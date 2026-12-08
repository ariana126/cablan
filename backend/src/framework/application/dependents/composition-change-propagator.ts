import { RecordReference } from './record-reference';

/** A standard weight given for one standard BOM of the record, for one added line. */
export interface StandardWeight {
  readonly standardBomId: string;
  readonly weight: number;
}

/**
 * One material line the composition change adds — to a component kept,
 * replaced or added — with the standard weight the editor gave it for each
 * standard BOM of the record (as given: the holder of those snapshots checks
 * them). Positions are 0-based in the changed composition.
 */
export interface AddedCompositionLine {
  readonly componentId: string;
  readonly componentName: string;
  readonly materialId: string;
  readonly materialName: string;
  readonly componentPosition: number;
  readonly materialPosition: number;
  readonly standardWeights: readonly StandardWeight[];
}

/** A component replaced in place by another. */
export interface ReplacedCompositionComponent {
  readonly previousComponentId: string;
  readonly componentId: string;
  readonly name: string;
}

/** A material of one component replaced in place; `componentId` is the component's id after any replacement. */
export interface ReplacedCompositionMaterial {
  readonly componentId: string;
  readonly previousMaterialId: string;
  readonly materialId: string;
  readonly name: string;
}

/** A component the change removes, with every material of it (issue #147). */
export interface RemovedCompositionComponent {
  readonly componentId: string;
}

/** A material removed from one component it keeps or replaces; `componentId` is the component's id after any replacement (issue #147). */
export interface RemovedCompositionMaterial {
  readonly componentId: string;
  readonly materialId: string;
}

/** One component of the changed composition, its materials in order. */
export interface CompositionComponentLayout {
  readonly componentId: string;
  readonly materialIds: readonly string[];
}

/**
 * What the System Admin's correction of a record's composition changed:
 * lines added and lines replaced (issue #136), lines removed (issue #147) —
 * a removed component taking its materials with it, so they are not listed
 * again — and the whole composition as it now stands, in order.
 */
export interface CompositionChange {
  readonly added: readonly AddedCompositionLine[];
  readonly replacedComponents: readonly ReplacedCompositionComponent[];
  readonly replacedMaterials: readonly ReplacedCompositionMaterial[];
  readonly removedComponents: readonly RemovedCompositionComponent[];
  readonly removedMaterials: readonly RemovedCompositionMaterial[];
  readonly finalComposition: readonly CompositionComponentLayout[];
}

/**
 * The port through which a module holding snapshots of a record's composition
 * carries the System Admin's correction of that composition into them (issue
 * #136) — the `CompositionOrderPropagator`'s counterpart for additions and
 * replacements, for the same reason: the corrected record (a product) lives
 * upstream of whoever copied its composition.
 *
 * Each module holding such snapshots provides one implementation, for the
 * record types it holds — doing nothing for any other type: it adds the added
 * lines, swaps the replaced ids and names in place (keeping everything else
 * of the line, weights included) and lays its lines out in the changed order.
 * A removed line (issue #147) is the holder's to decide: a snapshot that
 * mirrors the record (a standard BOM) deletes it; one that is history (a
 * daily BOM, which keeps its measured weight) keeps it, after the lines the
 * record still has. It writes in the caller's transaction, directly, never
 * through an aggregate: no domain event, no audit entry, nothing else of the
 * snapshot changes. It may refuse the change by throwing (a
 * standard weight missing, say), which rolls the whole edit back.
 * Registering it in the module's `providers` is the whole registration, as
 * for a probe.
 */
export abstract class CompositionChangePropagator {
  abstract propagate(
    reference: RecordReference,
    change: CompositionChange,
  ): Promise<void>;
}
