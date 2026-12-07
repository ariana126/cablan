import { UnitOfWork } from '@framework/application';
import { MiCodeAlreadyExists } from '@manufacturing-instructions/application/exceptions';
import { ManufacturingInstructionReadModel } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { ManufacturingInstructionReadRepository } from '@manufacturing-instructions/application/service/manufacturing-instruction-read.repository';
import { MiCompositionFactory } from '@manufacturing-instructions/application/service/mi-composition.factory';
import { ManufacturingInstruction } from '@manufacturing-instructions/domain/manufacturing-instruction.aggregate';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { assertCompositionInvariants } from '../assert-composition-invariants';
import { RegisterManufacturingInstructionCommand } from './register-manufacturing-instruction.command';

@CommandHandler(RegisterManufacturingInstructionCommand)
export class RegisterManufacturingInstructionHandler implements ICommandHandler<
  RegisterManufacturingInstructionCommand,
  ManufacturingInstructionReadModel
> {
  constructor(
    private readonly repository: ManufacturingInstructionRepository,
    private readonly compositionFactory: MiCompositionFactory,
    private readonly reads: ManufacturingInstructionReadRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(
    command: RegisterManufacturingInstructionCommand,
  ): Promise<ManufacturingInstructionReadModel> {
    assertCompositionInvariants(command.components);
    // One transaction from reading the product to saving its snapshot: the
    // product's row is held against an edit throughout (the product tree).
    const id = await this.unitOfWork.run(async () => {
      if (await this.repository.findByMiCode(command.miCode)) {
        throw MiCodeAlreadyExists.withMiCode(command.miCode);
      }
      const product = await this.compositionFactory.productOf(
        command.productId,
      );
      const components = await this.compositionFactory.componentLines(
        command.components,
      );
      const mi = ManufacturingInstruction.register({
        miCode: command.miCode,
        standardLength: command.standardLength,
        product,
        components,
      });
      await this.repository.save(mi);
      return mi.id;
    });
    const registered = await this.reads.findById(id.asString());
    if (registered === null) {
      throw new Error(`MI ${id.asString()} cannot be read back`);
    }
    return registered;
  }
}
