import { assertCompositionInvariants } from '@boms/application/commands/assert-composition-invariants';
import { BomCompositionFactory } from '@boms/application/service/bom-composition.factory';
import { Bom } from '@boms/domain/bom.aggregate';
import { BomRepository } from '@boms/domain/service/bom.repository';
import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { RegisterLegacyBomCommand } from './register-legacy-bom.command';

/**
 * `RegisterBomHandler` without the order rule: what registering was before
 * issue #101. Answers the new daily BOM's id. Provided only by
 * `BomsTestingModule` (test stack), not by `BomsModule`.
 */
@CommandHandler(RegisterLegacyBomCommand)
export class RegisterLegacyBomHandler implements ICommandHandler<
  RegisterLegacyBomCommand,
  string
> {
  constructor(
    private readonly bomRepository: BomRepository,
    private readonly compositionFactory: BomCompositionFactory,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  execute(command: RegisterLegacyBomCommand): Promise<string> {
    assertCompositionInvariants(command.components);
    return this.unitOfWork.run(() => this.register(command));
  }

  /** As `RegisterBomHandler`: the pin read and the save in one unit of work. */
  private async register(command: RegisterLegacyBomCommand): Promise<string> {
    const composition = await this.compositionFactory.buildComposition(
      command.miCode,
      command.components,
    );
    const bom = Bom.registerUnsampled(
      composition.mi,
      composition.currentStandardBomId,
      command.orderNumber,
      command.trackingNumber,
      command.description,
      command.registeredBy,
      // As before issue #143: no sample length, the weights stored as given.
      composition.componentLines,
    );
    await this.bomRepository.save(bom);
    return bom.id.asString();
  }
}
