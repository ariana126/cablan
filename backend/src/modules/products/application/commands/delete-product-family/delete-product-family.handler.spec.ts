import { ProductClassificationWorld } from '@products/application/support/product-classification-world';

import { DeleteProductFamilyCommand } from './delete-product-family.command';
import { DeleteProductFamilyHandler } from './delete-product-family.handler';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new DeleteProductFamilyHandler(
    world.families,
    world.classifications,
    world.recordDependencies,
    world.lock,
    world.unitOfWork,
  );
  const family = world.familyNamed('کابل شبکه');
  const remove = () => sut.execute(new DeleteProductFamilyCommand(family.id));
  return { world, family, remove };
}

describe('DeleteProductFamilyHandler', () => {
  it('deletes a family without products', async () => {
    const { world, family, remove } = makeSut();

    await remove();

    expect(await world.families.find(family.id)).toBeNull();
    expect(world.families.savedEvents).toHaveLength(1);
  });

  it('refuses one with products, naming them', async () => {
    const { world, family, remove } = makeSut();
    await world.product(
      'کابل شبکه',
      ['مس', '0.52', 'ساده', 'U/FTP', 'Legrand'],
      'کابل لگراند ویژه',
    );

    await expect(remove()).rejects.toMatchObject({
      reference: { type: 'ProductFamily', id: family.id.asString() },
      dependents: [{ kind: 'product', count: 1, names: ['کابل لگراند ویژه'] }],
    });
  });
});
