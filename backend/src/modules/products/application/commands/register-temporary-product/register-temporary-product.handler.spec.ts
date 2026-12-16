import { ProductReadModels } from '@products/application/service/product-read-models';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { TemporaryProductRegistered } from '@products/domain/events/temporary-product-registered.event';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { TemporaryProductRegistrationOff } from '@products/domain/exceptions/temporary-product-registration-off.exception';
import { TemporaryProductName } from '@products/domain/value/temporary-product-name.vo';

import { RegisterTemporaryProductCommand } from './register-temporary-product.command';
import { RegisterTemporaryProductHandler } from './register-temporary-product.handler';

function makeSut(world = new ProductClassificationWorld()) {
  const sut = new RegisterTemporaryProductHandler(
    world.temporaryRegistrations,
    world.products,
    world.tree,
    new ProductReadModels(world.classifications),
    world.lock,
    world.unitOfWork,
  );
  const register = (name: string) =>
    sut.execute(
      new RegisterTemporaryProductCommand(
        TemporaryProductName.fromString(name),
      ),
    );
  return { world, register };
}

describe('RegisterTemporaryProductHandler', () => {
  it('registers it at the root without a family, after the highest temporary code', async () => {
    const { world, register } = makeSut();
    world.temporaryRegistrations.seedEnabled();
    world.unclassified('کابل NYY *', 'TMP-253');

    const product = await register('کابل شبکه مس');

    expect(product).toEqual({
      id: product.id,
      name: 'کابل شبکه مس *',
      naming: 'manual',
      code: 'TMP-254',
      folderId: null,
      fullName: 'کابل شبکه مس *',
      fullCode: 'TMP-254',
      familyId: null,
      familyName: null,
      attributes: [],
    });
    expect(world.products.savedEvents).toEqual([
      new TemporaryProductRegistered(
        product.id,
        'کابل شبکه مس *',
        'TMP-254',
        null,
        'کابل شبکه مس *',
        'TMP-254',
      ),
    ]);
    expect(await world.folderNames()).toEqual([]);
  });

  it('never gives the number of a deleted product again', async () => {
    const { world, register } = makeSut();
    world.temporaryRegistrations.seedEnabled();
    const first = await register('کابل NYY');
    const [stored] = await world.products.list();
    await world.products.delete(stored);

    const second = await register('کابل NYY');

    expect(first.code).toBe('TMP-1');
    expect(second.code).toBe('TMP-2');
  });

  it('is refused while it is switched off, even under a taken name', async () => {
    const { world, register } = makeSut();
    world.unclassified('کابل NYY *', 'TMP-1');

    await expect(register('کابل NYY')).rejects.toBeInstanceOf(
      TemporaryProductRegistrationOff,
    );
    expect(world.products.saved).toEqual([]);
  });

  it('is refused a name another product has, its star included, using no number', async () => {
    const { world, register } = makeSut();
    world.temporaryRegistrations.seedEnabled();
    world.unclassified('کابل NYY *', 'TMP-1');

    await expect(register('کابل NYY')).rejects.toThrow(
      ProductFullNameTaken.of('کابل NYY *'),
    );
    expect(world.products.saved).toEqual([]);

    await expect(register('کابل NYM')).resolves.toMatchObject({
      code: 'TMP-2',
    });
  });

  it('may have the name of another product but for the star', async () => {
    const { world, register } = makeSut();
    world.temporaryRegistrations.seedEnabled();
    world.unclassified('شبکه UTP مس', '01');

    await expect(register('شبکه UTP مس')).resolves.toMatchObject({
      fullName: 'شبکه UTP مس *',
    });
  });

  it('takes the structure lock exclusive before reading the switch', async () => {
    const { world, register } = makeSut();
    world.temporaryRegistrations.seedEnabled();
    await register('کابل NYY');
    expect(world.lock.taken).toEqual(['structure:exclusive']);

    const off = makeSut();
    off.world.lock.refuseStructure();

    await expect(off.register('کابل NYY')).rejects.toThrow(
      RecordingProductTreeLock.REFUSED,
    );
  });
});
