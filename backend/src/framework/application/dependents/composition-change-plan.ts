import {
  AddedCompositionLine,
  CompositionChange,
} from './composition-change-propagator';
import { orderedByComponentIds } from './composition-order';

/** One stored material row of a snapshot of a composition, as a propagator reads it. */
export interface StoredSnapshotMaterial {
  readonly id: string;
  readonly materialId: string;
  readonly position: number;
}

/** One stored component row of a snapshot (a standard BOM, a daily BOM), with its material rows. */
export interface StoredSnapshotComponent {
  readonly id: string;
  readonly componentId: string;
  readonly position: number;
  readonly materials: readonly StoredSnapshotMaterial[];
}

/** A material row to insert: the added line, at its position within its component. */
export interface PlannedMaterial {
  readonly position: number;
  readonly line: AddedCompositionLine;
}

/**
 * What one snapshot must do to follow a composition change (issue #136) —
 * rows swapped in place, rows inserted, rows moved — computed from its
 * stored rows alone, so every snapshot holder applies the same plan:
 *
 * - a replaced component's row takes the new id and name; a replaced
 *   material's row likewise, matched by its component after replacement;
 * - an added line goes into the snapshot's row of its component, or into a
 *   new component row when the snapshot lacks that component; a line the
 *   snapshot already holds is not added again;
 * - components are laid out in the changed composition's order and each
 *   component's materials in its order, rows the change does not name kept
 *   after the named ones in their stored order; only rows that move are
 *   listed;
 * - the rows of the lines the change removes (issue #147) are named — a
 *   removed component's row alone, its material rows going with it. They
 *   are laid out after every row kept, so a holder that deletes them (a
 *   standard BOM) leaves the rest numbered without gaps, and one that keeps
 *   them (a daily BOM) has them after the lines its record still has;
 * - a line removed and added again in the same change is the record's
 *   still: its row is kept — neither inserted again nor removed — and named
 *   re-added with the added line, for a holder that takes the new line's
 *   particulars (a standard BOM, its new weight). A component removed and
 *   added again keeps its row likewise; its materials not added again are
 *   removed.
 *
 * Pure.
 */
export interface CompositionChangePlan {
  readonly replacedComponents: readonly {
    id: string;
    componentId: string;
    name: string;
  }[];
  readonly replacedMaterials: readonly {
    id: string;
    materialId: string;
    name: string;
  }[];
  readonly addedComponents: readonly {
    componentId: string;
    name: string;
    position: number;
    materials: readonly PlannedMaterial[];
  }[];
  readonly addedMaterials: readonly {
    componentRowId: string;
    position: number;
    line: AddedCompositionLine;
  }[];
  readonly movedComponents: readonly { id: string; position: number }[];
  readonly movedMaterials: readonly { id: string; position: number }[];
  readonly removedComponents: readonly { id: string }[];
  readonly removedMaterials: readonly { id: string }[];
  readonly readdedMaterials: readonly {
    id: string;
    line: AddedCompositionLine;
  }[];
}

/** A row as the plan lays it out: stored (with an id) or about to be inserted. */
interface LaidOutMaterial {
  readonly materialId: string;
  readonly stored: StoredSnapshotMaterial | null;
  readonly line: AddedCompositionLine | null;
}

interface LaidOutComponent {
  readonly componentId: string;
  readonly stored: StoredSnapshotComponent | null;
  readonly name: string;
  readonly materials: LaidOutMaterial[];
}

export function planCompositionChange(
  snapshot: readonly StoredSnapshotComponent[],
  change: CompositionChange,
): CompositionChangePlan {
  const replacedComponents: CompositionChangePlan['replacedComponents'][number][] =
    [];
  const replacedMaterials: CompositionChangePlan['replacedMaterials'][number][] =
    [];
  const components = withAddedLines(
    replacementsApplied(
      snapshot,
      change,
      replacedComponents,
      replacedMaterials,
    ),
    change,
  );
  return {
    replacedComponents,
    replacedMaterials,
    ...laidOut(components, change),
    ...removedRows(components, change),
  };
}

/**
 * The rows of the lines `change` removes, among `components` as replaced —
 * and of those it adds again, which stay.
 */
function removedRows(
  components: readonly LaidOutComponent[],
  change: CompositionChange,
): Pick<
  CompositionChangePlan,
  'removedComponents' | 'removedMaterials' | 'readdedMaterials'
> {
  const removedComponents: { id: string }[] = [];
  const removedMaterials: { id: string }[] = [];
  const readdedMaterials: { id: string; line: AddedCompositionLine }[] = [];
  for (const component of components) {
    if (component.stored === null) {
      continue;
    }
    const componentRemoved = change.removedComponents.some(
      (removed) => removed.componentId === component.componentId,
    );
    const addedHere = change.added.filter(
      (line) => line.componentId === component.componentId,
    );
    if (componentRemoved && addedHere.length === 0) {
      removedComponents.push({ id: component.stored.id });
      continue;
    }
    for (const { id, materialId } of storedMaterialsRemoved(
      component,
      componentRemoved,
      change,
    )) {
      const readded = addedHere.find((line) => line.materialId === materialId);
      if (readded === undefined) {
        removedMaterials.push({ id });
      } else {
        readdedMaterials.push({ id, line: readded });
      }
    }
  }
  return { removedComponents, removedMaterials, readdedMaterials };
}

/** The stored material rows of `component` the change removes — all of them when it removes the component. */
function storedMaterialsRemoved(
  component: LaidOutComponent,
  componentRemoved: boolean,
  change: CompositionChange,
): StoredSnapshotMaterial[] {
  return component.materials
    .map((material) => material.stored)
    .filter(
      (stored): stored is StoredSnapshotMaterial =>
        stored !== null &&
        (componentRemoved ||
          change.removedMaterials.some(
            (line) =>
              line.componentId === component.componentId &&
              line.materialId === stored.materialId,
          )),
    );
}

/**
 * The snapshot's rows in their stored order, as the replacements leave them —
 * each swap noted in `replacedComponents`/`replacedMaterials`.
 */
function replacementsApplied(
  snapshot: readonly StoredSnapshotComponent[],
  change: CompositionChange,
  replacedComponents: CompositionChangePlan['replacedComponents'][number][],
  replacedMaterials: CompositionChangePlan['replacedMaterials'][number][],
): LaidOutComponent[] {
  return snapshot
    .toSorted((a, b) => a.position - b.position)
    .map((row) => {
      const replacement = change.replacedComponents.find(
        (replaced) => replaced.previousComponentId === row.componentId,
      );
      if (replacement !== undefined) {
        replacedComponents.push({
          id: row.id,
          componentId: replacement.componentId,
          name: replacement.name,
        });
      }
      const componentId = replacement?.componentId ?? row.componentId;
      return {
        componentId,
        stored: row,
        name: replacement?.name ?? '',
        materials: row.materials
          .toSorted((a, b) => a.position - b.position)
          .map((material) =>
            materialReplaced(material, componentId, change, replacedMaterials),
          ),
      };
    });
}

function materialReplaced(
  material: StoredSnapshotMaterial,
  componentId: string,
  change: CompositionChange,
  replacedMaterials: CompositionChangePlan['replacedMaterials'][number][],
): LaidOutMaterial {
  const swap = change.replacedMaterials.find(
    (replaced) =>
      replaced.componentId === componentId &&
      replaced.previousMaterialId === material.materialId,
  );
  if (swap !== undefined) {
    replacedMaterials.push({
      id: material.id,
      materialId: swap.materialId,
      name: swap.name,
    });
  }
  return {
    materialId: swap?.materialId ?? material.materialId,
    stored: material,
    line: null,
  };
}

/** `components` with every added line in the component it belongs to (a new one if need be). */
function withAddedLines(
  components: LaidOutComponent[],
  change: CompositionChange,
): LaidOutComponent[] {
  for (const line of change.added) {
    let component = components.find(
      (candidate) => candidate.componentId === line.componentId,
    );
    if (component === undefined) {
      component = {
        componentId: line.componentId,
        stored: null,
        name: line.componentName,
        materials: [],
      };
      components.push(component);
    }
    const held = component.materials.some(
      (material) => material.materialId === line.materialId,
    );
    if (!held) {
      component.materials.push({
        materialId: line.materialId,
        stored: null,
        line,
      });
    }
  }
  return components;
}

/** Inserts and moves that lay `components` out in the corrected order. */
function laidOut(
  components: readonly LaidOutComponent[],
  change: CompositionChange,
): Pick<
  CompositionChangePlan,
  'addedComponents' | 'addedMaterials' | 'movedComponents' | 'movedMaterials'
> {
  const addedComponents: CompositionChangePlan['addedComponents'][number][] =
    [];
  const addedMaterials: CompositionChangePlan['addedMaterials'][number][] = [];
  const movedComponents: { id: string; position: number }[] = [];
  const movedMaterials: { id: string; position: number }[] = [];
  const ordered = orderedByComponentIds(
    components,
    change.finalComposition.map((layout) => layout.componentId),
  );
  for (const [position, component] of ordered.entries()) {
    const materials = materialsInOrder(component, change);
    const row = component.stored;
    if (row === null) {
      addedComponents.push({
        componentId: component.componentId,
        name: component.name,
        position,
        materials: materials.flatMap((material, materialPosition) =>
          material.line === null
            ? []
            : [{ position: materialPosition, line: material.line }],
        ),
      });
      continue;
    }
    if (row.position !== position) {
      movedComponents.push({ id: row.id, position });
    }
    for (const [materialPosition, material] of materials.entries()) {
      if (material.stored !== null) {
        if (material.stored.position !== materialPosition) {
          movedMaterials.push({
            id: material.stored.id,
            position: materialPosition,
          });
        }
      } else if (material.line !== null) {
        addedMaterials.push({
          componentRowId: row.id,
          position: materialPosition,
          line: material.line,
        });
      }
    }
  }
  return { addedComponents, addedMaterials, movedComponents, movedMaterials };
}

/** A component's materials in the corrected order, those the change does not name after. */
function materialsInOrder(
  component: LaidOutComponent,
  change: CompositionChange,
): LaidOutMaterial[] {
  const materialOrder =
    change.finalComposition.find(
      (layout) => layout.componentId === component.componentId,
    )?.materialIds ?? [];
  return orderedByComponentIds(
    component.materials.map((material) => ({
      ...material,
      componentId: material.materialId,
    })),
    materialOrder,
  );
}
