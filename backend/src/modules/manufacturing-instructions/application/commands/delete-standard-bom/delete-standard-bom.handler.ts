import { RecordDependencies, UnitOfWork } from '@framework/application';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { StandardBomRepository } from '@manufacturing-instructions/domain/service/standard-bom.repository';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { DeleteStandardBomCommand } from './delete-standard-bom.command';

/**
 * Deletes a standard BOM nothing references (issue #94). Its MI is held
 * `FOR UPDATE` first, in one unit of work with the check and the delete —
 * as registering a standard BOM holds it, and as pinning a daily BOM reads
 * it `FOR SHARE` — so a daily BOM pinned meanwhile is either seen and
 * refuses the delete, or waits and reads the MI's current standard BOM
 * without it: never a pin to a deleted standard BOM (ADR 0011).
 */
@CommandHandler(DeleteStandardBomCommand)
export class DeleteStandardBomHandler implements ICommandHandler<DeleteStandardBomCommand> {
  constructor(
    private readonly manufacturingInstructionRepository: ManufacturingInstructionRepository,
    private readonly standardBomRepository: StandardBomRepository,
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: DeleteStandardBomCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      const standardBom = await this.standardBomRepository.get(
        command.standardBomId,
      );
      const mi = await this.manufacturingInstructionRepository.getLocked(
        standardBom.manufacturingInstructionId(),
      );
      // A record another record references can be neither edited nor
      // deleted (issue #94) — checked under the MI's lock, before anything
      // changes.
      await this.recordDependencies.assertNoDependents({
        type: 'StandardBom',
        id: standardBom.id.asString(),
      });
      standardBom.delete(mi.reference());
      // Hard delete: nothing references it, so the row is removed outright.
      // Its MI is not deleted with it.
      await this.standardBomRepository.delete(standardBom);
    });
  }
}
