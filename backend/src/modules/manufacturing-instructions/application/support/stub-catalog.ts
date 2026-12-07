import { EntityNotFound, Identity } from '@framework/domain';

import { StubQueryBus } from './stub-query-bus';

// The queries `MiCompositionFactory` dispatches, by name, and their answers
// as plain objects of the read models' shape: this support file may not
// import `products` (only the factory's carve-out may).
interface CatalogQuery {
  readonly componentIds: readonly string[];
  readonly materialIds: readonly string[];
}
interface ProductQuery {
  readonly productId: Identity;
}

/**
 * `products`' side of the `QueryBus` as `MiCompositionFactory` reads it: a
 * catalog of components and materials and the products an MI may be of,
 * answering `GetCompositionCatalogQuery` and `GetProductQuery` from what it
 * was given.
 */
export class StubCatalog {
  private readonly components = new Map<string, string>();
  private readonly materials = new Map<string, string>();
  private readonly products = new Map<
    string,
    { fullName: string; fullCode: string | null }
  >();
  private readonly queryBus = new StubQueryBus();

  constructor() {
    this.queryBus.answerWith('GetCompositionCatalogQuery', (query) => {
      const { componentIds, materialIds } = query as CatalogQuery;
      return {
        components: componentIds.flatMap((id) =>
          this.components.has(id)
            ? [{ id, name: this.components.get(id) as string }]
            : [],
        ),
        materials: materialIds.flatMap((id) =>
          this.materials.has(id)
            ? [{ id, name: this.materials.get(id) as string }]
            : [],
        ),
      };
    });
    this.queryBus.answerWith('GetProductQuery', (query) => {
      const { productId } = query as ProductQuery;
      const product = this.products.get(productId.asString());
      if (product === undefined) {
        throw EntityNotFound.withId(productId);
      }
      return { id: productId.asString(), ...product };
    });
  }

  withComponent(id: string, name: string): this {
    this.components.set(id, name);
    return this;
  }

  withMaterial(id: string, name: string): this {
    this.materials.set(id, name);
    return this;
  }

  withProduct(id: string, fullName: string, fullCode: string | null): this {
    this.products.set(id, { fullName, fullCode });
    return this;
  }

  /** A product of the catalog, registered under a fresh id. */
  product(fullName: string, fullCode: string | null = null): Identity {
    const id = Identity.new();
    this.withProduct(id.asString(), fullName, fullCode);
    return id;
  }

  bus(): StubQueryBus {
    return this.queryBus;
  }
}
