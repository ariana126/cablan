import { Injectable } from '@nestjs/common';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { Product } from '@products/domain/product.aggregate';

import { ProductClassifications } from './product-classifications';

/** Products as clients read them, their family and values by name. */
@Injectable()
export class ProductReadModels {
  constructor(private readonly classifications: ProductClassifications) {}

  async of(product: Product): Promise<ProductReadModel> {
    const [readModel] = await this.ofAll([product]);
    return readModel;
  }

  async ofAll(products: readonly Product[]): Promise<ProductReadModel[]> {
    const names = await this.classifications.names();
    const allFamilies = await this.classifications.allFamilies();
    const families = new Map(
      allFamilies.map((family) => [family.id.asString(), family.definition()]),
    );
    return products.map((product) => {
      const classification = product.classification();
      const familyId = classification?.familyId().asString() ?? null;
      const family = familyId === null ? undefined : families.get(familyId);
      return new ProductReadModel(
        product.id.asString(),
        product.fullName().typedName(),
        product.code()?.asString() ?? null,
        product.folderId()?.asString() ?? null,
        product.fullName().asString(),
        product.fullCode(),
        product.fullName().naming(),
        familyId,
        family?.name().asString() ?? null,
        (family?.treeOrder() ?? []).flatMap((attributeId) => {
          const valueId = classification?.valueOf(attributeId);
          return valueId === undefined
            ? []
            : [
                {
                  attributeId,
                  attributeName: names.attribute(attributeId),
                  valueId,
                  valueName: names.value(valueId),
                },
              ];
        }),
      );
    });
  }
}
