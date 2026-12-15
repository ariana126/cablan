import type { ProductNaming } from '@products/domain/value/product-naming.vo';

/** The value a product has for one attribute of its family. */
export interface ProductAttributeReadModel {
  readonly attributeId: string;
  readonly attributeName: string;
  readonly valueId: string;
  readonly valueName: string;
}

// One read model for every read of a product and for its registration, built
// by `ProductReadModels`. `code` is the product's own segment of the product
// tree; `fullName`/`fullCode` are what other modules snapshot. Its recipe is
// its MIs' (ADR 0011), so it carries no composition.
export class ProductReadModel {
  constructor(
    public readonly id: string,
    /** What was typed: the full name when `manual`, empty when `automatic`. */
    public readonly name: string,
    /** `null` only for a product not yet carried over (`Product.code()`). */
    public readonly code: string | null,
    /** `null` for a product at the root. */
    public readonly folderId: string | null,
    public readonly fullName: string,
    /** `null` as `code` is. */
    public readonly fullCode: string | null,
    public readonly naming: ProductNaming,
    /** `null`, as `familyName`, for a product carried over without a family. */
    public readonly familyId: string | null,
    public readonly familyName: string | null,
    /** In the family's tree order. */
    public readonly attributes: readonly ProductAttributeReadModel[],
  ) {}
}
