import { Identity, Role } from '@framework/domain';
import {
  ProductAttributeNotFound,
  ProductClassificationChangeUnconfirmed,
} from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { ClassificationInputInvalid } from '@products/domain/exceptions/classification-input-invalid.exception';
import { ProductAttributeValueNotAllowed } from '@products/domain/exceptions/product-attribute-value-not-allowed.exception';
import { ProductFamilyAttributeValuesMissing } from '@products/domain/exceptions/product-family-attribute-values-missing.exception';
import { Product } from '@products/domain/product.aggregate';

import { AddProductFamilyAttributeCommand } from './add-product-family-attribute.command';
import { AddProductFamilyAttributeHandler } from './add-product-family-attribute.handler';

async function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  world.attribute('نوع بسته بندی', 'حلقه', 'قرقره');
  const copper = await world.product('کابل شبکه', [
    'مس',
    '0.52',
    'ساده',
    'U/FTP',
    'Legrand',
  ]);
  const cca = await world.product('کابل شبکه', [
    'CCA',
    '0.50',
    'ساده',
    'U/UTP',
    'Legrand',
  ]);
  const sut = new AddProductFamilyAttributeHandler(
    world.families,
    world.products,
    world.classifications,
    world.structure,
    world.lock,
    world.unitOfWork,
  );
  const add = (
    given: [Product, string][],
    { position = undefined as number | undefined, confirmed = false } = {},
  ) =>
    sut.execute(
      new AddProductFamilyAttributeCommand(
        world.familyNamed('کابل شبکه').id,
        world.identity('نوع بسته بندی'),
        position,
        world.allowed(['حلقه'], ['حلقه']),
        given.map(([product, value]) => ({
          productId: product.id,
          valueId: world.identity(value),
        })),
        Role.FactoryManager,
        confirmed,
      ),
    );
  return { world, sut, add, copper, cca };
}

describe('AddProductFamilyAttributeHandler', () => {
  it('asks to confirm, then puts every product in a folder of its value', async () => {
    const { world, add, copper, cca } = await makeSut();
    const given: [Product, string][] = [
      [copper, 'حلقه'],
      [cca, 'حلقه'],
    ];

    await expect(add(given)).rejects.toBeInstanceOf(
      ProductClassificationChangeUnconfirmed,
    );
    await add(given, { confirmed: true });

    expect(await world.pathOf(copper)).toBe(
      'کابل شبکه › مس › 0.52 › ساده › U/FTP › Legrand › حلقه',
    );
    expect(copper.fullName().asString()).toBe(
      'کابل شبکه مس 0.52 U/FTP Legrand',
    );
    expect(copper.classification()?.valueOf(world.idOf('نوع بسته بندی'))).toBe(
      world.idOf('حلقه'),
    );
    expect(cca.fullCode()).toBe('01/02/01/01/01/01/01/01');
  });

  it('puts it where it is asked to', async () => {
    const { world, add, copper, cca } = await makeSut();

    await add(
      [
        [copper, 'حلقه'],
        [cca, 'حلقه'],
      ],
      { position: 0, confirmed: true },
    );

    expect(await world.pathOf(cca)).toBe(
      'کابل شبکه › حلقه › CCA › 0.50 › ساده › U/UTP › Legrand',
    );
  });

  it('refuses leaving a product without a value, naming it', async () => {
    const { add, copper } = await makeSut();

    await expect(add([[copper, 'حلقه']], { confirmed: true })).rejects.toEqual(
      ProductFamilyAttributeValuesMissing.of('نوع بسته بندی', [
        'کابل شبکه CCA 0.50 U/UTP Legrand',
      ]),
    );
    await expect(add([[copper, 'حلقه']])).rejects.toMatchObject({
      attributeName: 'نوع بسته بندی',
      products: ['کابل شبکه CCA 0.50 U/UTP Legrand'],
    });
  });

  it('refuses a product a value not among those allowed', async () => {
    const { add, copper, cca } = await makeSut();

    await expect(
      add([
        [copper, 'حلقه'],
        [cca, 'قرقره'],
      ]),
    ).rejects.toEqual(
      ProductAttributeValueNotAllowed.of('نوع بسته بندی', 'قرقره'),
    );
  });

  it('refuses a value for a product of no such family', async () => {
    const { world, add, copper, cca } = await makeSut();

    await expect(
      add([
        [copper, 'حلقه'],
        [cca, 'حلقه'],
        [world.unclassified('کابل NYY *', 'TMP-1'), 'حلقه'],
      ]),
    ).rejects.toBeInstanceOf(ClassificationInputInvalid);
  });

  it('refuses an unknown attribute', async () => {
    const { world, sut } = await makeSut();

    await expect(
      sut.execute(
        new AddProductFamilyAttributeCommand(
          world.familyNamed('کابل شبکه').id,
          Identity.new(),
          undefined,
          [],
          [],
          Role.SystemAdmin,
        ),
      ),
    ).rejects.toBeInstanceOf(ProductAttributeNotFound);
  });
});
