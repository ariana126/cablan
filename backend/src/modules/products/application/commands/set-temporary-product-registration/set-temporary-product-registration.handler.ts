import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { TemporaryProductRegistrationReadModel } from '@products/application/queries/get-temporary-product-registration/temporary-product-registration.read-model';
import { ProductTreeLock } from '@products/application/service/product-tree-lock';
import { TemporaryProductRegistrationRepository } from '@products/domain/service/temporary-product-registration.repository';

import { SetTemporaryProductRegistrationCommand } from './set-temporary-product-registration.command';

/**
 * Switches the registration of temporary products on or off for the whole
 * system; setting what it already is changes and records nothing.
 */
@CommandHandler(SetTemporaryProductRegistrationCommand)
export class SetTemporaryProductRegistrationHandler implements ICommandHandler<
  SetTemporaryProductRegistrationCommand,
  TemporaryProductRegistrationReadModel
> {
  constructor(
    private readonly registrations: TemporaryProductRegistrationRepository,
    private readonly lock: ProductTreeLock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(
    command: SetTemporaryProductRegistrationCommand,
  ): Promise<TemporaryProductRegistrationReadModel> {
    return this.unitOfWork.run(async () => {
      // The lock a registration takes: one under way commits first, and none
      // commits after the switch went off.
      await this.lock.lockStructureExclusive();
      const registration = await this.registrations.current();
      if (command.enabled) {
        registration.enable();
      } else {
        registration.disable();
      }
      await this.registrations.save(registration);

      return new TemporaryProductRegistrationReadModel(
        registration.isEnabled(),
      );
    });
  }
}
