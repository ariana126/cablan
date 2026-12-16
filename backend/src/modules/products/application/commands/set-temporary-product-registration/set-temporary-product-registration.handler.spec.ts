import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { RecordingProductTreeLock } from '@products/application/support/recording-product-tree-lock';
import { TemporaryProductRegistrationDisabled } from '@products/domain/events/temporary-product-registration-disabled.event';
import { TemporaryProductRegistrationEnabled } from '@products/domain/events/temporary-product-registration-enabled.event';
import { TemporaryProductRegistration } from '@products/domain/temporary-product-registration.aggregate';

import { SetTemporaryProductRegistrationCommand } from './set-temporary-product-registration.command';
import { SetTemporaryProductRegistrationHandler } from './set-temporary-product-registration.handler';

function makeSut() {
  const world = new ProductClassificationWorld();
  const sut = new SetTemporaryProductRegistrationHandler(
    world.temporaryRegistrations,
    world.lock,
    world.unitOfWork,
  );
  const set = (enabled: boolean) =>
    sut.execute(new SetTemporaryProductRegistrationCommand(enabled));
  const isEnabled = async () => {
    const stored = await world.temporaryRegistrations.current();
    return stored.isEnabled();
  };
  return { world, set, isEnabled };
}

describe('SetTemporaryProductRegistrationHandler', () => {
  it('switches it on', async () => {
    const { world, set, isEnabled } = makeSut();

    expect(await set(true)).toEqual({ enabled: true });

    expect(await isEnabled()).toBe(true);
    expect(world.temporaryRegistrations.savedEvents).toEqual([
      new TemporaryProductRegistrationEnabled(TemporaryProductRegistration.ID),
    ]);
  });

  it('switches it off', async () => {
    const { world, set, isEnabled } = makeSut();
    world.temporaryRegistrations.seedEnabled();

    expect(await set(false)).toEqual({ enabled: false });

    expect(await isEnabled()).toBe(false);
    expect(world.temporaryRegistrations.savedEvents).toEqual([
      new TemporaryProductRegistrationDisabled(TemporaryProductRegistration.ID),
    ]);
  });

  it('set to what it already is, succeeds and records nothing', async () => {
    const { world, set } = makeSut();
    world.temporaryRegistrations.seedEnabled();

    expect(await set(true)).toEqual({ enabled: true });

    expect(world.temporaryRegistrations.savedEvents).toEqual([]);
  });

  it('takes the structure lock exclusive, changing nothing without it', async () => {
    const { world, set, isEnabled } = makeSut();
    await set(true);
    expect(world.lock.taken).toEqual(['structure:exclusive']);

    world.lock.refuseStructure();

    await expect(set(false)).rejects.toThrow(RecordingProductTreeLock.REFUSED);
    expect(await isEnabled()).toBe(true);
  });
});
