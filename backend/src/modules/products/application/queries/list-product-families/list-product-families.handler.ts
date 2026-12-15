import { UnitOfWork } from '@framework/application';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ProductClassifications } from '@products/application/service/product-classifications';
import { ProductRepository } from '@products/domain/service/product.repository';
import { ProductFamilyRepository } from '@products/domain/service/product-family.repository';

import { ListProductFamiliesQuery } from './list-product-families.query';
import { ProductFamilyReadModel } from './product-family.read-model';

@QueryHandler(ListProductFamiliesQuery)
export class ListProductFamiliesHandler implements IQueryHandler<
  ListProductFamiliesQuery,
  ProductFamilyReadModel[]
> {
  constructor(
    private readonly families: ProductFamilyRepository,
    private readonly products: ProductRepository,
    private readonly classifications: ProductClassifications,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(): Promise<ProductFamilyReadModel[]> {
    return this.unitOfWork.readOnSnapshot(() => this.read());
  }

  private async read(): Promise<ProductFamilyReadModel[]> {
    const families = await this.families.list();
    const names = await this.classifications.names();
    const counts = await this.products.countByFamily();
    return families.map((family) => {
      const id = family.id.asString();
      const definition = family.definition();
      return new ProductFamilyReadModel(
        id,
        definition.name().asString(),
        counts.get(id) ?? 0,
        definition.treeOrder().map((attributeId) => ({
          id: attributeId,
          name: names.attribute(attributeId),
        })),
        definition.nameOrder(),
        definition
          .allowedValues()
          .lists()
          .map(({ attributeId, branch, values }) => ({
            attributeId,
            branch,
            values: values.map(({ valueId, showInName }) => ({
              valueId,
              name: names.value(valueId),
              showInName,
            })),
          })),
      );
    });
  }
}
