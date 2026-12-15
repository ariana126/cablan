import { UnitOfWork } from '@framework/application';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductRepository } from '@products/domain/service/product.repository';

import { GetProductQuery } from './get-product.query';

// One of the two queries another module (`manufacturing-instructions`'
// `MiCompositionFactory`) may dispatch through the `QueryBus` — the product
// an MI snapshots, its full name and code — rather than reaching into this
// module's repository (see src/modules/products/CLAUDE.md).
@QueryHandler(GetProductQuery)
export class GetProductHandler implements IQueryHandler<GetProductQuery> {
  constructor(
    private readonly productRepository: ProductRepository,
    private readonly readModels: ProductReadModels,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(query: GetProductQuery): Promise<ProductReadModel> {
    if (query.forSnapshot) {
      // Read after the lock, and as it is then: not on an earlier snapshot.
      await this.productRepository.lockForSnapshot(query.productId);
      return this.read(query);
    }
    return this.unitOfWork.readOnSnapshot(() => this.read(query));
  }

  private async read(query: GetProductQuery): Promise<ProductReadModel> {
    const product = await this.productRepository.get(query.productId);
    return this.readModels.of(product);
  }
}
