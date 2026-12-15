import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';

import { ListProductAttributesQuery } from './list-product-attributes.query';
import { ProductAttributeListReadModel } from './product-attribute.read-model';

@QueryHandler(ListProductAttributesQuery)
export class ListProductAttributesHandler implements IQueryHandler<
  ListProductAttributesQuery,
  ProductAttributeListReadModel[]
> {
  constructor(private readonly attributes: ProductAttributeRepository) {}

  async execute(): Promise<ProductAttributeListReadModel[]> {
    const attributes = await this.attributes.list();
    return attributes.map((attribute) => {
      const { id, name, values } = attribute.asNamed();
      return new ProductAttributeListReadModel(id, name, values);
    });
  }
}
