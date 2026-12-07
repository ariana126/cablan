import { OrderNumberTaken } from '@boms/application/exceptions';
import { ManufacturingInstructionLookup } from '@boms/application/service/manufacturing-instruction-lookup';
import { OrderRepository } from '@boms/domain/service/order.repository';
import { RecordDependencies, UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { EditOrderCommand } from './edit-order.command';

/**
 * Edits an order: its number, and its MI codes replaced wholesale. An order
 * its daily BOMs reference can be neither (issue #94) — unless it is the
 * System Admin's correction of its number alone, confirmed with
 * `applyToRelatedRecords` (issue #110), which every daily BOM holding the old
 * number follows. The MI codes are resolved first, so the order compares the
 * standard BOMs themselves, in one place (`Order.changesOnlyCorrectableFields`
 * and `Order.edit`): resending its codes in another order changes nothing,
 * while any other change of them on an order in use is never a correction.
 * One unit of work, its MIs read held `FOR SHARE` (`ManufacturingInstructionLookup`)
 * and then under the order's lock (`modify()`): the save, the daily BOMs'
 * rewrite and the audit entry commit or roll back together.
 */
@CommandHandler(EditOrderCommand)
export class EditOrderHandler implements ICommandHandler<EditOrderCommand> {
  constructor(
    private readonly orderRepository: OrderRepository,
    private readonly manufacturingInstructionLookup: ManufacturingInstructionLookup,
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: EditOrderCommand): Promise<void> {
    // An unknown order is the 404 before its MI codes are looked up.
    await this.orderRepository.get(command.orderId);

    await this.unitOfWork.run(async () => {
      const miCodes =
        command.miCodes === undefined
          ? undefined
          : await this.manufacturingInstructionLookup.assignable(
              command.miCodes,
            );
      await this.orderRepository.modify(command.orderId, async (order) => {
        const orderNumber = command.orderNumber ?? order.orderNumber();
        await this.recordDependencies.editRecordInUse(
          { type: 'order', id: order.id.asString() },
          {
            applyToRelatedRecords: command.applyToRelatedRecords,
            changesOnlyCorrectableFields:
              order.changesOnlyCorrectableFields(miCodes),
            before: { name: order.orderNumber().asString() },
            after: { name: orderNumber.asString() },
          },
          async () => {
            const holder =
              await this.orderRepository.findByOrderNumber(orderNumber);
            if (holder && !holder.id.equals(order.id)) {
              throw OrderNumberTaken.withOrderNumber(orderNumber);
            }
            // Saved by `modify()` once this returns.
            order.edit(orderNumber, miCodes ?? order.miCodes());
          },
        );
      });
    });
  }
}
