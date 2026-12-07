import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { ProductRepository } from '@products/domain/service/product.repository';

import { GetProductQuery } from './get-product.query';

// One of the two queries another module (`manufacturing-instructions`'
// `MiCompositionFactory`) may dispatch through the `QueryBus` — the product
// an MI snapshots, its full name and code — rather than reaching into this
// module's repository (see src/modules/products/CLAUDE.md).
@QueryHandler(GetProductQuery)
export class GetProductHandler implements IQueryHandler<GetProductQuery> {
  constructor(private readonly productRepository: ProductRepository) {}

  async execute(query: GetProductQuery): Promise<ProductReadModel> {
    if (query.forSnapshot) {
      await this.productRepository.lockForSnapshot(query.productId);
    }
    const product = await this.productRepository.get(query.productId);
    return ProductReadModel.fromDomain(product);
  }
}
