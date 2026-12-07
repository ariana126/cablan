import { OrderNumberTaken } from '@boms/application/exceptions';
import { ManufacturingInstructionLookup } from '@boms/application/service/manufacturing-instruction-lookup';
import { Order } from '@boms/domain/order.aggregate';
import { OrderRepository } from '@boms/domain/service/order.repository';
import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { DefineOrderCommand } from './define-order.command';

/**
 * Defines an order («تعریف سفارش»); answers its id. Its MIs are read held
 * `FOR SHARE` in the unit of work that saves it (`ManufacturingInstructionLookup`).
 */
@CommandHandler(DefineOrderCommand)
export class DefineOrderHandler implements ICommandHandler<
  DefineOrderCommand,
  string
> {
  constructor(
    private readonly orderRepository: OrderRepository,
    private readonly manufacturingInstructionLookup: ManufacturingInstructionLookup,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: DefineOrderCommand): Promise<string> {
    // The unique index on `order_number` is the backstop for this check.
    if (await this.orderRepository.findByOrderNumber(command.orderNumber)) {
      throw OrderNumberTaken.withOrderNumber(command.orderNumber);
    }
    return this.unitOfWork.run(async () => {
      const miCodes = await this.manufacturingInstructionLookup.assignable(
        command.miCodes,
      );
      const order = Order.define(command.orderNumber, miCodes);
      await this.orderRepository.save(order);
      return order.id.asString();
    });
  }
}
