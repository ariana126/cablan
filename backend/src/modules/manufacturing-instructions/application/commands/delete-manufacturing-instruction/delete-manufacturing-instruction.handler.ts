import { RecordDependencies, UnitOfWork } from '@framework/application';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { DeleteManufacturingInstructionCommand } from './delete-manufacturing-instruction.command';

/**
 * Deletes an MI nothing references — no standard BOM, order or daily BOM
 * (issue #94); never cascades.
 */
@CommandHandler(DeleteManufacturingInstructionCommand)
export class DeleteManufacturingInstructionHandler implements ICommandHandler<DeleteManufacturingInstructionCommand> {
  constructor(
    private readonly repository: ManufacturingInstructionRepository,
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * Held `FOR UPDATE` with the check and the delete in one unit of work, so
   * a standard BOM, order or daily BOM taking the MI meanwhile is either
   * seen and refuses the delete, or waits for it.
   */
  async execute(command: DeleteManufacturingInstructionCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      const mi = await this.repository.getLocked(
        command.manufacturingInstructionId,
      );
      await this.recordDependencies.assertNoDependents({
        type: 'ManufacturingInstruction',
        id: mi.id.asString(),
      });
      mi.delete();
      await this.repository.delete(mi);
    });
  }
}
