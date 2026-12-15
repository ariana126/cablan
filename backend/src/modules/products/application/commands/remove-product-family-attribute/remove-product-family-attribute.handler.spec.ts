import { ProductAttributeNotFound } from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';

import { RemoveProductFamilyAttributeCommand } from './remove-product-family-attribute.command';
import { RemoveProductFamilyAttributeHandler } from './remove-product-family-attribute.handler';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new RemoveProductFamilyAttributeHandler(
    world.families,
    world.classifications,
    world.recordDependencies,
    world.lock,
    world.unitOfWork,
  );
  const family = world.familyNamed('کابل شبکه');
  const remove = (attribute: string) =>
    sut.execute(
      new RemoveProductFamilyAttributeCommand(
        family.id,
        world.identity(attribute),
      ),
    );
  return { world, family, remove };
}

describe('RemoveProductFamilyAttributeHandler', () => {
  it('takes an attribute out of a family without products', async () => {
    const { world, family, remove } = makeSut();

    await remove('مارک');

    expect(family.definition().treeOrder()).toEqual(
      world.ids(['جنس هادی', 'مقطع هادی', 'نوع کابل', 'ساختار کابل']),
    );
  });

  it('refuses when the family has products, changing nothing', async () => {
    const { world, family, remove } = makeSut();
    await world.product('کابل شبکه', [
      'مس',
      '0.52',
      'ساده',
      'U/FTP',
      'Legrand',
    ]);

    await expect(remove('مارک')).rejects.toMatchObject({
      reference: { type: 'ProductFamily', id: family.id.asString() },
      dependents: [
        {
          kind: 'product',
          count: 1,
          names: ['کابل شبکه مس 0.52 U/FTP Legrand'],
        },
      ],
    });
    expect(family.definition().hasAttribute(world.idOf('مارک'))).toBe(true);
  });

  it('refuses an attribute the family does not have', async () => {
    const { world, remove } = makeSut();
    world.attribute('نوع بسته بندی');

    await expect(remove('نوع بسته بندی')).rejects.toBeInstanceOf(
      ProductAttributeNotFound,
    );
  });
});
