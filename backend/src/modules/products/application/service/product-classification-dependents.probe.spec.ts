import { ProductClassificationWorld } from '@products/application/support/product-classification-world';

import { ProductClassificationDependentsProbe } from './product-classification-dependents.probe';

async function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  world.family(
    'کابل کواکسیال',
    ['جنس هادی'],
    [{ of: 'جنس هادی', values: ['مس', 'CCA'] }],
  );
  await world.product('کابل شبکه', ['مس', '0.52', 'ساده', 'U/FTP', 'Legrand']);
  await world.product('کابل کواکسیال', ['CCA']);
  const sut = new ProductClassificationDependentsProbe(
    world.families,
    world.products,
  );
  return { world, sut };
}

describe('ProductClassificationDependentsProbe', () => {
  it('names the products of a family', async () => {
    const { world, sut } = await makeSut();
    const { id } = world.familyNamed('کابل کواکسیال');

    expect(
      await sut.dependentsOf({ type: 'ProductFamily', id: id.asString() }),
    ).toEqual([{ kind: 'product', name: 'کابل کواکسیال CCA' }]);
  });

  it('names the products having a value, whichever their family', async () => {
    const { world, sut } = await makeSut();
    const having = (value: string) =>
      sut.dependentsOf({
        type: 'ProductAttributeValue',
        id: world.idOf(value),
      });

    expect(await having('مس')).toEqual([
      { kind: 'product', name: 'کابل شبکه مس 0.52 U/FTP Legrand' },
    ]);
    expect(await having('CCA')).toEqual([
      { kind: 'product', name: 'کابل کواکسیال CCA' },
    ]);
    expect(await having('0.40')).toEqual([]);
  });

  it('names the families using an attribute', async () => {
    const { world, sut } = await makeSut();
    const using = (attribute: string) =>
      sut.dependentsOf({ type: 'ProductAttribute', id: world.idOf(attribute) });

    expect(await using('جنس هادی')).toEqual([
      { kind: 'product-family', name: 'کابل شبکه' },
      { kind: 'product-family', name: 'کابل کواکسیال' },
    ]);
    expect(await using('مارک')).toEqual([
      { kind: 'product-family', name: 'کابل شبکه' },
    ]);
  });

  it('says nothing of another kind of record', async () => {
    const { world, sut } = await makeSut();

    expect(
      await sut.dependentsOf({ type: 'Product', id: world.idOf('مس') }),
    ).toEqual([]);
  });
});
