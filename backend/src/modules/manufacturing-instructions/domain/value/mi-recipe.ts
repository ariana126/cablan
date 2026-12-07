import { Identity } from '@framework/domain';

import { MiComponentLine } from './mi-component-line.vo';

/**
 * What a standard BOM is registered against (ADR 0011): its MI, and the MI's
 * composition — the `(component, material)` pairs every standard BOM of it
 * weighs, in the MI's order.
 */
export interface MiRecipe {
  readonly manufacturingInstructionId: Identity;
  readonly components: readonly MiComponentLine[];
}
