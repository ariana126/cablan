import {
  DependentRecord,
  DependentsProbe,
  RecordReference,
} from '@framework/application';
import { Identity } from '@framework/domain';
import { Injectable } from '@nestjs/common';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';

/**
 * What keeps a family, an attribute or a value from being removed (issue
 * #149): the products of the family, the families using the attribute, the
 * products having the value. A change of one that alters products is another
 * question, `ProductStructureChanges`'.
 */
@Injectable()
export class ProductClassificationDependentsProbe extends DependentsProbe {
  constructor(
    private readonly families: ProductFamilyRepository,
    private readonly products: ProductRepository,
  ) {
    super();
  }

  async dependentsOf({
    type,
    id,
  }: RecordReference): Promise<readonly DependentRecord[]> {
    switch (type) {
      case 'ProductFamily': {
        return this.named(
          await this.products.inFamilies([Identity.fromString(id)]),
        );
      }
      case 'ProductAttributeValue': {
        const families = await this.families.list();
        const products = await this.products.inFamilies(
          families.map((family) => family.id),
        );
        return this.named(
          products.filter((product) =>
            product
              .classification()
              ?.values()
              .some(({ valueId }) => valueId === id),
          ),
        );
      }
      case 'ProductAttribute': {
        const families = await this.families.list();
        return families
          .filter((family) => family.definition().hasAttribute(id))
          .map((family) => ({
            kind: 'product-family',
            name: family.definition().name().asString(),
          }));
      }
      default: {
        return [];
      }
    }
  }

  private named(
    products: Awaited<ReturnType<ProductRepository['inFamilies']>>,
  ): DependentRecord[] {
    return products.map((product) => ({
      kind: 'product',
      name: product.fullName().asString(),
    }));
  }
}
