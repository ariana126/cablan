import {
  RecordDependencies,
  RecordHasDependents,
} from '@framework/application';
import { ImmediateUnitOfWork } from '@framework/application/support/immediate-unit-of-work';
import { StubDependentsProbe } from '@framework/application/support/stub-dependents-probe';
import { EntityNotFound, Identity } from '@framework/domain';
import { InMemoryProductRepository } from '@products/application/support/in-memory-product-repository';
import { LockObservingProbe } from '@products/application/support/lock-observing-probe';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { Product } from '@products/domain/product.aggregate';
import { ProductComponentLine } from '@products/domain/value/product-component-line.vo';
import { ProductMaterialLine } from '@products/domain/value/product-material-line.vo';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreePath } from '@products/domain/value/tree-path.vo';

import { DeleteProductCommand } from './delete-product.command';
import { DeleteProductHandler } from './delete-product.handler';

function seedWidget(productRepository: InMemoryProductRepository): Product {
  return productRepository.seed(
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
}

describe('DeleteProductHandler', () => {
  it('hard-deletes a product', async () => {
    const productRepository = new InMemoryProductRepository();
    const sut = new DeleteProductHandler(
      productRepository,
      new RecordDependencies([]),
      new RecordingProductTreeLock(),
      new ImmediateUnitOfWork(),
    );
    const product = seedWidget(productRepository);

    await sut.execute(new DeleteProductCommand(product.id));

    await expect(productRepository.get(product.id)).rejects.toBeInstanceOf(
      EntityNotFound,
    );
  });

  it('refuses deleting a product a standard BOM references, keeping it', async () => {
    const productRepository = new InMemoryProductRepository();
    const product = seedWidget(productRepository);
    const probe = new StubDependentsProbe().given(
      { type: 'Product', id: product.id.asString() },
      [{ kind: 'standard-bom', name: 'MI-100' }],
    );
    const sut = new DeleteProductHandler(
      productRepository,
      new RecordDependencies([probe]),
      new RecordingProductTreeLock(),
      new ImmediateUnitOfWork(),
    );

    await expect(
      sut.execute(new DeleteProductCommand(product.id)),
    ).rejects.toBeInstanceOf(RecordHasDependents);
    expect(await productRepository.find(product.id)).not.toBeNull();
  });

  it('rejects deleting a product that does not exist', async () => {
    const productRepository = new InMemoryProductRepository();
    const sut = new DeleteProductHandler(
      productRepository,
      new RecordDependencies([]),
      new RecordingProductTreeLock(),
      new ImmediateUnitOfWork(),
    );

    await expect(
      sut.execute(new DeleteProductCommand(Identity.new())),
    ).rejects.toBeInstanceOf(EntityNotFound);
  });

  // A folder edit loads the products below and saves them; a delete in
  // between would be undone by that save. Deleting takes the structure lock
  // shared, before it reads, so the two never interleave.
  it('takes the tree-wide structure lock shared before reading anything', async () => {
    const productRepository = new InMemoryProductRepository();
    const lock = new RecordingProductTreeLock();
    const sut = new DeleteProductHandler(
      productRepository,
      new RecordDependencies([]),
      lock,
      new ImmediateUnitOfWork(),
    );
    const product = seedWidget(productRepository);

    await sut.execute(new DeleteProductCommand(product.id));
    lock.refuseStructure();

    expect(lock.taken).toEqual(['structure:shared']);
    await expect(
      sut.execute(new DeleteProductCommand(Identity.new())),
    ).rejects.toThrow(RecordingProductTreeLock.REFUSED);
  });

  it('locks the product against snapshots before it asks what references it', async () => {
    const productRepository = new InMemoryProductRepository();
    const lockObserver = new LockObservingProbe(productRepository);
    const sut = new DeleteProductHandler(
      productRepository,
      new RecordDependencies([lockObserver]),
      new RecordingProductTreeLock(),
      new ImmediateUnitOfWork(),
    );
    const product = seedWidget(productRepository);

    await sut.execute(new DeleteProductCommand(product.id));

    expect(lockObserver.lockedWhenFirstAsked).toEqual([product.id]);
  });
});
