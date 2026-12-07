import { Identity } from '@framework/domain';

/**
 * Whether any record uses a material — an MI's recipe, a standard or a daily
 * BOM (ADR 0011). A product no longer has a composition of its own, so
 * `products` cannot answer this from its tables: the answer comes from the
 * modules that reference materials.
 */
export abstract class MaterialUsage {
  abstract anyInUse(materialIds: readonly Identity[]): Promise<boolean>;
}
