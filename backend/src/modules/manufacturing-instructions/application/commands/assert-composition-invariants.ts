import {
  ManufacturingInstructionComponentMustHaveAtLeastOneMaterial,
  ManufacturingInstructionMustHaveAtLeastOneComponent,
} from '@manufacturing-instructions/application/exceptions';

/**
 * An MI's two composition invariants, as the request's own 400s — checked
 * before anything is read: at least one component, each with at least one
 * material.
 */
export function assertCompositionInvariants(
  components: readonly {
    readonly componentId: string;
    readonly materials?: readonly unknown[];
    readonly materialIds?: readonly unknown[];
  }[],
): void {
  if (components.length === 0) {
    throw ManufacturingInstructionMustHaveAtLeastOneComponent.create();
  }
  for (const component of components) {
    const materials = component.materials ?? component.materialIds ?? [];
    if (materials.length === 0) {
      throw ManufacturingInstructionComponentMustHaveAtLeastOneMaterial.forComponent(
        component.componentId,
      );
    }
  }
}
