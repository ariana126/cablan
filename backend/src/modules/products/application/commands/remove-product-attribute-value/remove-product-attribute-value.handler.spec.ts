import { EntityNotFound } from '@framework/domain';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';

import { RemoveProductAttributeValueCommand } from './remove-product-attribute-value.command';
import { RemoveProductAttributeValueHandler } from './remove-product-attribute-value.handler';

async function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  await world.product('کابل شبکه', ['مس', '0.52', 'ساده', 'U/FTP', 'Legrand']);
  const sut = new RemoveProductAttributeValueHandler(
    world.attributes,
    world.families,
    world.classifications,
    world.recordDependencies,
    world.lock,
    world.unitOfWork,
  );
  const remove = (attribute: string, value: string) =>
    sut.execute(
      new RemoveProductAttributeValueCommand(
        world.identity(attribute),
        world.identity(value),
      ),
    );
  return { world, remove };
}

describe('RemoveProductAttributeValueHandler', () => {
  it('removes a value no product has, from the families allowing it too', async () => {
    const { world, remove } = await makeSut();

    await remove('جنس هادی', 'CCA');

    expect(() => world.idOf('CCA')).toThrow();
    expect(
      world.familyNamed('کابل شبکه').definition().allowedValues().allowedIn([]),
    ).toEqual(world.allowed(['مس']));
  });

  it('refuses one a product has, naming the product', async () => {
    const { world, remove } = await makeSut();

    await expect(remove('جنس هادی', 'مس')).rejects.toMatchObject({
      reference: { type: 'ProductAttributeValue', id: world.idOf('مس') },
      dependents: [
        {
          kind: 'product',
          count: 1,
          names: ['کابل شبکه مس 0.52 U/FTP Legrand'],
        },
      ],
    });
  });

  it('refuses a value of another attribute', async () => {
    const { remove } = await makeSut();

    await expect(remove('مارک', 'CCA')).rejects.toBeInstanceOf(EntityNotFound);
  });
});
