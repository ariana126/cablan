import { ProductClassificationWorld } from '@products/application/support/product-classification-world';

import { ListProductFamiliesHandler } from './list-product-families.handler';

describe('ListProductFamiliesHandler', () => {
  it('lists every family with both orders, its allowed values by name and how many products it has', async () => {
    const world = new ProductClassificationWorld();
    world.attribute('جنس هادی', 'مس', 'CCA');
    world.attribute('نوع کابل', 'ساده');
    const network = world.family(
      'کابل شبکه',
      ['جنس هادی', 'نوع کابل'],
      [
        { of: 'جنس هادی', values: ['مس', 'CCA'] },
        { of: 'نوع کابل', values: ['ساده'], hidden: ['ساده'] },
        { of: 'نوع کابل', in: ['CCA'], values: [] },
      ],
      ['نوع کابل', 'جنس هادی'],
    );
    const empty = world.family('کواکسیال', [], []);
    await world.product('کابل شبکه', ['مس', 'ساده']);
    await world.product('کابل شبکه', ['مس', 'ساده'], 'ویژه');
    const sut = new ListProductFamiliesHandler(
      world.families,
      world.products,
      world.classifications,
      world.unitOfWork,
    );
    const [conductor, type] = world.ids(['جنس هادی', 'نوع کابل']);

    expect(await sut.execute()).toEqual([
      {
        id: network.id.asString(),
        name: 'کابل شبکه',
        productCount: 2,
        attributes: [
          { id: conductor, name: 'جنس هادی' },
          { id: type, name: 'نوع کابل' },
        ],
        nameOrder: [type, conductor],
        allowedValues: [
          {
            attributeId: conductor,
            branch: null,
            values: [
              { valueId: world.idOf('مس'), name: 'مس', showInName: true },
              { valueId: world.idOf('CCA'), name: 'CCA', showInName: true },
            ],
          },
          {
            attributeId: type,
            branch: null,
            values: [
              { valueId: world.idOf('ساده'), name: 'ساده', showInName: false },
            ],
          },
          { attributeId: type, branch: [world.idOf('CCA')], values: [] },
        ],
      },
      {
        id: empty.id.asString(),
        name: 'کواکسیال',
        productCount: 0,
        attributes: [],
        nameOrder: [],
        allowedValues: [],
      },
    ]);
  });

  it('reads families and names on one snapshot', async () => {
    const world = new ProductClassificationWorld();
    const sut = new ListProductFamiliesHandler(
      world.families,
      world.products,
      world.classifications,
      world.unitOfWork,
    );

    await sut.execute();

    expect(world.unitOfWork.snapshotsRead()).toBe(1);
  });
});
