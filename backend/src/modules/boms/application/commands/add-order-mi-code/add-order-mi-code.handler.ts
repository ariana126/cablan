import { ManufacturingInstructionLookup } from '@boms/application/service/manufacturing-instruction-lookup';
import { OrderRepository } from '@boms/domain/service/order.repository';
import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { AddOrderMiCodeCommand } from './add-order-mi-code.command';

/**
 * Assigns one more MI code to an order («افزودن کد MI»). Deliberately not
 * guarded by the order's daily BOMs (issue #94's rule does not apply): adding
 * a code changes none of them, and the approved Gherkin allows it on an order
 * in use. Through `modify()`, so two concurrent additions both land; its MI
 * read held `FOR SHARE` in the same unit of work (`ManufacturingInstructionLookup`).
 */
@CommandHandler(AddOrderMiCodeCommand)
export class AddOrderMiCodeHandler implements ICommandHandler<AddOrderMiCodeCommand> {
  constructor(
    private readonly orderRepository: OrderRepository,
    private readonly manufacturingInstructionLookup: ManufacturingInstructionLookup,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: AddOrderMiCodeCommand): Promise<void> {
    // An unknown order is the 404 before the MI code is looked up.
    await this.orderRepository.get(command.orderId);
    await this.unitOfWork.run(async () => {
      const [miCode] = await this.manufacturingInstructionLookup.assignable([
        command.miCode,
      ]);
      await this.orderRepository.modify(command.orderId, (order) => {
        order.addMiCode(miCode);
        return Promise.resolve();
      });
    });
  }
}
