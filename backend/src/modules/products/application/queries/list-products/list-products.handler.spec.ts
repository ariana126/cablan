import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';

import { ListProductsHandler } from './list-products.handler';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new ListProductsHandler(
    world.products,
    new ProductReadModels(world.classifications),
    world.unitOfWork,
  );
  return { world, sut };
}

describe('ListProductsHandler', () => {
  it('lists a product with its family and its values in tree order', async () => {
    const { world, sut } = makeSut();
    const product = await world.product('کابل شبکه', [
      'مس',
      '0.52',
      'ساده',
      'U/FTP',
      'Legrand',
    ]);

    const [read] = await sut.execute();

    expect(read).toMatchObject({
      id: product.id.asString(),
      name: '',
      naming: 'automatic',
      fullName: 'کابل شبکه مس 0.52 U/FTP Legrand',
      familyName: 'کابل شبکه',
    });
    expect(
      read.attributes.map((each) => [each.attributeName, each.valueName]),
    ).toEqual([
      ['جنس هادی', 'مس'],
      ['مقطع هادی', '0.52'],
      ['نوع کابل', 'ساده'],
      ['ساختار کابل', 'U/FTP'],
      ['مارک', 'Legrand'],
    ]);
  });

  it('lists a product without a family at the root, its name its full name', async () => {
    const { world, sut } = makeSut();
    const product = world.unclassified('کابل NYY *', 'TMP-1');

    expect(await sut.execute()).toEqual([
      {
        id: product.id.asString(),
        name: 'کابل NYY *',
        code: 'TMP-1',
        folderId: null,
        fullName: 'کابل NYY *',
        fullCode: 'TMP-1',
        naming: 'manual',
        familyId: null,
        familyName: null,
        attributes: [],
      },
    ]);
  });

  // A value deleted between reading the products and the names would be
  // missing; what a snapshot is, the integration suite proves.
  it('reads products and names on one snapshot', async () => {
    const { world, sut } = makeSut();

    await sut.execute();

    expect(world.unitOfWork.snapshotsRead()).toBe(1);
  });
});
