import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { ProductAttributeDeleted } from '@products/domain/events/product-attribute-deleted.event';

import { DeleteProductAttributeCommand } from './delete-product-attribute.command';
import { DeleteProductAttributeHandler } from './delete-product-attribute.handler';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new DeleteProductAttributeHandler(
    world.attributes,
    world.classifications,
    world.recordDependencies,
    world.lock,
    world.unitOfWork,
  );
  const remove = (name: string) =>
    sut.execute(new DeleteProductAttributeCommand(world.identity(name)));
  return { world, remove };
}

describe('DeleteProductAttributeHandler', () => {
  it('deletes an attribute no family uses, with its values', async () => {
    const { world, remove } = makeSut();
    const { id } = world.attribute('نوع بسته بندی', 'حلقه');

    await remove('نوع بسته بندی');

    expect(await world.attributes.find(id)).toBeNull();
    expect(world.attributes.savedEvents).toEqual([
      new ProductAttributeDeleted(id.asString(), 'نوع بسته بندی', ['حلقه']),
    ]);
  });

  it('refuses one a family uses, naming the family, products or not', async () => {
    const { world, remove } = makeSut();

    await expect(remove('مارک')).rejects.toMatchObject({
      reference: { type: 'ProductAttribute', id: world.idOf('مارک') },
      dependents: [{ kind: 'product-family', count: 1, names: ['کابل شبکه'] }],
    });
  });
});
