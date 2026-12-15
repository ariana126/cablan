import { RecordHasDependents } from '@framework/application';
import { Role } from '@framework/domain';
import {
  ProductAttributeNotFound,
  ProductClassificationChangeUnconfirmed,
} from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { ProductFullNamesClash } from '@products/domain/exceptions/product-full-names-clash.exception';

import { SetAllowedValuesCommand } from './set-allowed-values.command';
import { SetAllowedValuesHandler } from './set-allowed-values.handler';

function makeSut() {
  const world = ProductClassificationWorld.withNetworkCable();
  const sut = new SetAllowedValuesHandler(
    world.families,
    world.products,
    world.classifications,
    world.structure,
    world.lock,
    world.unitOfWork,
  );
  const set = (
    attribute: string,
    branch: string[] | null,
    values: string[] | null,
    { hidden = [] as string[], confirmed = false } = {},
  ) =>
    sut.execute(
      new SetAllowedValuesCommand(
        world.familyNamed('کابل شبکه').id,
        world.identity(attribute),
        branch === null ? null : world.identities(branch),
        values === null ? null : world.allowed(values, hidden),
        Role.FactoryManager,
        confirmed,
      ),
    );
  const allowedIn = (...branch: string[]) =>
    world
      .familyNamed('کابل شبکه')
      .definition()
      .allowedValues()
      .allowedIn(world.ids(branch));
  return { world, set, allowedIn };
}

describe('SetAllowedValuesHandler', () => {
  it('replaces a branch’s list at once when no product changes with it', async () => {
    const { world, set, allowedIn } = makeSut();
    await world.product('کابل شبکه', [
      'مس',
      '0.52',
      'ساده',
      'U/FTP',
      'Legrand',
    ]);

    await set('مقطع هادی', ['مس'], ['0.52', '0.60']);

    expect(allowedIn('مس')).toEqual(world.allowed(['0.52', '0.60']));
  });

  it('refuses dropping a value products have there, naming them', async () => {
    const { world, set } = makeSut();
    await world.product('کابل شبکه', [
      'مس',
      '0.45',
      'ساده',
      'U/UTP',
      'Legrand',
    ]);

    const refused = set('مقطع هادی', ['مس'], ['0.40', '0.50', '0.52'], {
      confirmed: true,
    });

    await expect(refused).rejects.toBeInstanceOf(RecordHasDependents);
    await expect(refused).rejects.toMatchObject({
      reference: { type: 'ProductAttributeValue', id: world.idOf('0.45') },
      dependents: [
        {
          kind: 'product',
          count: 1,
          names: ['کابل شبکه مس 0.45 U/UTP Legrand'],
        },
      ],
    });
  });

  it('drops it from a branch where no product has it, though one does elsewhere', async () => {
    const { world, set, allowedIn } = makeSut();
    await world.product('کابل شبکه', [
      'CCA',
      '0.50',
      'ساده',
      'U/UTP',
      'Legrand',
    ]);

    await set('مقطع هادی', ['مس'], ['0.52']);

    expect(allowedIn('مس')).toEqual(world.allowed(['0.52']));
  });

  it('refuses dropping a branch’s own list where the default lacks a product’s value', async () => {
    const { world, set } = makeSut();
    await world.product('کابل شبکه', [
      'مس',
      '0.52',
      'ساده',
      'U/FTP',
      'Legrand',
    ]);

    await expect(set('مقطع هادی', ['مس'], null)).rejects.toMatchObject({
      reference: { id: world.idOf('0.52') },
    });
  });

  it('asks to confirm showing a value in names, then renames the products having it', async () => {
    const { world, set } = makeSut();
    const product = await world.product('کابل شبکه', [
      'مس',
      '0.52',
      'ساده',
      'U/FTP',
      'Legrand',
    ]);

    await expect(
      set('نوع کابل', null, ['ساده', 'ترکیبی']),
    ).rejects.toBeInstanceOf(ProductClassificationChangeUnconfirmed);
    await set('نوع کابل', null, ['ساده', 'ترکیبی'], { confirmed: true });

    expect(product.fullName().asString()).toBe(
      'کابل شبکه ساده مس 0.52 U/FTP Legrand',
    );
  });

  it('refuses hiding the one value telling two products apart', async () => {
    const { world, set } = makeSut();
    for (const type of ['ساده', 'ترکیبی']) {
      await world.product('کابل شبکه', [
        'مس',
        '0.52',
        type,
        'U/FTP',
        'Legrand',
      ]);
    }

    await expect(
      set('نوع کابل', null, ['ساده', 'ترکیبی'], {
        hidden: ['ساده', 'ترکیبی'],
        confirmed: true,
      }),
    ).rejects.toEqual(
      ProductFullNamesClash.of([
        'کابل شبکه مس 0.52 U/FTP Legrand',
        'کابل شبکه ترکیبی مس 0.52 U/FTP Legrand',
      ]),
    );
  });

  it('refuses an attribute the family does not have', async () => {
    const { world, set } = makeSut();
    world.attribute('نوع بسته بندی', 'حلقه');

    await expect(set('نوع بسته بندی', null, ['حلقه'])).rejects.toBeInstanceOf(
      ProductAttributeNotFound,
    );
  });
});
