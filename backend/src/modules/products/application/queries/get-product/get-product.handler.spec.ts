import { EntityNotFound, Identity } from '@framework/domain';
import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';

import { GetProductHandler } from './get-product.handler';
import { GetProductQuery } from './get-product.query';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new GetProductHandler(
    world.products,
    new ProductReadModels(world.classifications),
    world.unitOfWork,
  );
  return { world, sut };
}

describe('GetProductHandler', () => {
  // What `manufacturing-instructions` snapshots its product from.
  it('gets a product with its full name and code', async () => {
    const { world, sut } = makeSut();
    const product = await world.product('کابل شبکه', [
      'CCA',
      '0.50',
      'ترکیبی',
      'U/UTP',
      'Legrand',
    ]);

    expect(await sut.execute(new GetProductQuery(product.id))).toMatchObject({
      id: product.id.asString(),
      fullName: 'کابل شبکه ترکیبی CCA 0.50 U/UTP Legrand',
      fullCode: '01/01/01/01/01/01/01',
    });
  });

  it('refuses a product that does not exist', async () => {
    const { sut } = makeSut();

    await expect(
      sut.execute(new GetProductQuery(Identity.new())),
    ).rejects.toBeInstanceOf(EntityNotFound);
  });

  // An MI copies what it reads: no edit may slip in before the copy commits.
  it('locks the product against edits, reading it as it is then, only when read for a snapshot', async () => {
    const { world, sut } = makeSut();
    const product = world.unclassified('کابل NYY *', 'TMP-1');

    await sut.execute(new GetProductQuery(product.id));
    expect(world.products.lockedForSnapshot).toEqual([]);
    expect(world.unitOfWork.snapshotsRead()).toBe(1);

    await sut.execute(new GetProductQuery(product.id, true));
    expect(world.products.lockedForSnapshot).toEqual([product.id]);
    expect(world.unitOfWork.snapshotsRead()).toBe(1);
  });
});
