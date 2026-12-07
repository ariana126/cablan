import { StandardBomPinPropagator, UnitOfWork } from '@framework/application';
import { EntityNotFound, Identity } from '@framework/domain';
import { StandardBomManufacturingInstructionNotFound } from '@manufacturing-instructions/application/exceptions';
import { StandardBomReadModel } from '@manufacturing-instructions/application/queries/list-standard-boms/standard-bom.read-model';
import { StandardBomReadRepository } from '@manufacturing-instructions/application/service/standard-bom-read.repository';
import { ManufacturingInstruction } from '@manufacturing-instructions/domain/manufacturing-instruction.aggregate';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { StandardBomRepository } from '@manufacturing-instructions/domain/service/standard-bom.repository';
import { StandardBom } from '@manufacturing-instructions/domain/standard-bom.aggregate';
import { Weight } from '@manufacturing-instructions/domain/value/weight.vo';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { RegisterStandardBomCommand } from './register-standard-bom.command';

/**
 * Registers a standard BOM weighing an MI's recipe (ADR 0011), then — in the
 * same transaction — pins to it the MI's daily BOMs still waiting for a
 * standard BOM (late pinning, `StandardBomPinPropagator`). The MI's row is
 * held first (`getLocked`), so two registrations for one MI follow one
 * another: exactly one ends up current and the waiting daily BOMs are
 * pinned to the first committed.
 */
@CommandHandler(RegisterStandardBomCommand)
export class RegisterStandardBomHandler implements ICommandHandler<
  RegisterStandardBomCommand,
  StandardBomReadModel
> {
  constructor(
    private readonly manufacturingInstructionRepository: ManufacturingInstructionRepository,
    private readonly standardBomRepository: StandardBomRepository,
    private readonly pinPropagator: StandardBomPinPropagator,
    private readonly reads: StandardBomReadRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(
    command: RegisterStandardBomCommand,
  ): Promise<StandardBomReadModel> {
    const id = await this.unitOfWork.run(async () => {
      const mi = await this.lockedMiOf(command.manufacturingInstructionId);
      const standardBom = StandardBom.register(
        {
          recipe: mi.recipe(),
          weights: command.weights.map((given) => ({
            componentId: Identity.fromString(given.componentId),
            materialId: Identity.fromString(given.materialId),
            weight: Weight.ofGrams(given.weight),
          })),
          active: command.active,
          description: command.description,
        },
        mi.reference(),
      );
      await this.standardBomRepository.save(standardBom);
      await this.pinPropagator.pinWaitingDailyBoms({
        manufacturingInstructionId: mi.id.asString(),
        standardBomId: standardBom.id.asString(),
      });
      return standardBom.id;
    });
    const registered = await this.reads.findById(id.asString());
    if (registered === null) {
      throw new Error(`Standard BOM ${id.asString()} cannot be read back`);
    }
    return registered;
  }

  private async lockedMiOf(id: Identity): Promise<ManufacturingInstruction> {
    try {
      return await this.manufacturingInstructionRepository.getLocked(id);
    } catch (error) {
      if (error instanceof EntityNotFound) {
        throw StandardBomManufacturingInstructionNotFound.withId(id.asString());
      }
      throw error;
    }
  }
}
