import { Product } from '@products/domain/product.aggregate';
import type { ProductNamingValue } from '@products/domain/value/product-naming.vo';

// Shared by `RegisterProductHandler` (built from the just-registered
// aggregate) and `ListProductsHandler` (built from every stored aggregate) —
// one read model for both, since both hand the client the same shape.
// `name` and `code` are the product's own segment of the product tree;
// `fullName`/`fullCode` its whole path, what other modules snapshot. Its
// recipe is its MIs' (ADR 0011), so it carries no composition.
export class ProductReadModel {
  constructor(
    public readonly id: string,
    public readonly name: string,
    /** `null` only for a product not yet carried over (`Product.code()`). */
    public readonly code: string | null,
    /** `null` for a product at the root. */
    public readonly folderId: string | null,
    public readonly fullName: string,
    /** `null` as `code` is. */
    public readonly fullCode: string | null,
    /**
     * Issue #141: how `fullName` is made — `'path'` (its folders' names and
     * `name`, which may be empty) or `'manual'` (`name`, whole).
     */
    public readonly naming: ProductNamingValue,
  ) {}

  static fromDomain(product: Product): ProductReadModel {
    return new ProductReadModel(
      product.id.asString(),
      product.name().asString(),
      product.code()?.asString() ?? null,
      product.folderId()?.asString() ?? null,
      product.fullName(),
      product.fullCode(),
      product.naming().asString(),
    );
  }
}
