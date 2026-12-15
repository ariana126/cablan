import { UnitOfWork } from '@framework/application';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductRepository } from '@products/domain/service/product.repository';

import { ListProductsQuery } from './list-products.query';
import { ProductReadModel } from './product.read-model';

@QueryHandler(ListProductsQuery)
export class ListProductsHandler implements IQueryHandler<ListProductsQuery> {
  constructor(
    private readonly productRepository: ProductRepository,
    private readonly readModels: ProductReadModels,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(): Promise<ProductReadModel[]> {
    return this.unitOfWork.readOnSnapshot(async () =>
      this.readModels.ofAll(await this.productRepository.list()),
    );
  }
}
