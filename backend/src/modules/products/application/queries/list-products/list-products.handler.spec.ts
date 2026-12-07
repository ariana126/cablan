import { InMemoryProductRepository } from '@products/application/support/in-memory-product-repository';
import { Product } from '@products/domain/product.aggregate';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreePath } from '@products/domain/value/tree-path.vo';

import { ListProductsHandler } from './list-products.handler';

describe('ListProductsHandler', () => {
  it('lists every registered product as a read model', async () => {
    const productRepository = new InMemoryProductRepository();
    const sut = new ListProductsHandler(productRepository);
    productRepository.seed(
      Product.register(
        ProductName.fromString('Widget'),
        TreeNodeCode.fromString('P-1'),
        TreePath.root(),
        ProductNaming.path(),
      ),
    );

    const result = await sut.execute();

    expect(result).toEqual([
      expect.objectContaining({
        name: 'Widget',
        code: 'P-1',
        folderId: null,
        fullName: 'Widget',
        fullCode: 'P-1',
      }),
    ]);
  });

  it('lists no products when none are registered', async () => {
    const productRepository = new InMemoryProductRepository();
    const sut = new ListProductsHandler(productRepository);

    const result = await sut.execute();

    expect(result).toEqual([]);
  });
});
