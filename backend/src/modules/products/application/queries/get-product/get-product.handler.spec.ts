import { EntityNotFound, Identity } from '@framework/domain';
import { InMemoryProductRepository } from '@products/application/support/in-memory-product-repository';
import { productAt } from '@products/application/support/product-tree-fixtures';
import { Product } from '@products/domain/product.aggregate';
import { ProductComponentLine } from '@products/domain/value/product-component-line.vo';
import { ProductMaterialLine } from '@products/domain/value/product-material-line.vo';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreePath } from '@products/domain/value/tree-path.vo';

import { GetProductHandler } from './get-product.handler';
import { GetProductQuery } from './get-product.query';

describe('GetProductHandler', () => {
  it('gets a registered product as a read model', async () => {
    const productRepository = new InMemoryProductRepository();
    const sut = new GetProductHandler(productRepository);
    const product = productRepository.seed(
      Product.register(
        ProductName.fromString('Widget'),
        TreeNodeCode.fromString('P-1'),
        TreePath.root(),
        [
          ProductComponentLine.of(Identity.new(), 'Bolt', [
            ProductMaterialLine.of(Identity.new(), 'Steel Rod'),
          ]),
        ],
        ProductNaming.path(),
      ),
    );

    const result = await sut.execute(new GetProductQuery(product.id));

    expect(result).toEqual(
      expect.objectContaining({
        id: product.id.asString(),
        name: 'Widget',
        components: [
          expect.objectContaining({
            name: 'Bolt',
            materials: [expect.objectContaining({ name: 'Steel Rod' })],
          }),
        ],
      }),
    );
  });

  // The product tree: the read `manufacturing-instructions` snapshots its
  // product's full name and code from.
  it('reads its place in the product tree: its own code, its folder and its full name and code', async () => {
    const productRepository = new InMemoryProductRepository();
    const sut = new GetProductHandler(productRepository);
    const network = { id: Identity.new().asString(), name: 'شبکه', code: '02' };
    const product = productRepository.seed(
      Product.register(
        ProductName.fromString('LEGRAND'),
        TreeNodeCode.fromString('7'),
        TreePath.of([network]),
        [
          ProductComponentLine.of(Identity.new(), 'Bolt', [
            ProductMaterialLine.of(Identity.new(), 'Steel Rod'),
          ]),
        ],
        ProductNaming.path(),
      ),
    );

    const result = await sut.execute(new GetProductQuery(product.id));

    expect(result).toEqual(
      expect.objectContaining({
        name: 'LEGRAND',
        code: '7',
        folderId: network.id,
        fullName: 'شبکه LEGRAND',
        fullCode: '02/7',
      }),
    );
  });

  it('rejects getting a product that does not exist', async () => {
    const productRepository = new InMemoryProductRepository();
    const sut = new GetProductHandler(productRepository);

    await expect(
      sut.execute(new GetProductQuery(Identity.new())),
    ).rejects.toBeInstanceOf(EntityNotFound);
  });

  // A standard BOM copies the product's full name, code and composition: the
  // read it copies them from holds the product's row against an edit until
  // the copy commits, so no edit can slip in between.
  it('locks the product against edits when read for a snapshot', async () => {
    const productRepository = new InMemoryProductRepository();
    const sut = new GetProductHandler(productRepository);
    const product = productRepository.seed(
      productAt(TreePath.root(), 'Widget', 'P-1'),
    );

    await sut.execute(new GetProductQuery(product.id, true));

    expect(productRepository.lockedForSnapshot).toEqual([product.id]);
  });

  it('locks nothing for a plain read', async () => {
    const productRepository = new InMemoryProductRepository();
    const sut = new GetProductHandler(productRepository);
    const product = productRepository.seed(
      productAt(TreePath.root(), 'Widget', 'P-1'),
    );

    await sut.execute(new GetProductQuery(product.id));

    expect(productRepository.lockedForSnapshot).toEqual([]);
  });
});
