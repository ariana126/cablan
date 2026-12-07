import { assertCompositionInvariants } from '@boms/application/commands/assert-composition-invariants';
import { sampleToClone } from '@boms/application/commands/bom-component.input';
import { BomCompositionFactory } from '@boms/application/service/bom-composition.factory';
import { BomRepository } from '@boms/domain/service/bom.repository';
import { UnitOfWork } from '@framework/application';
import { Identity } from '@framework/domain';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { ResampleBomCommand } from './resample-bom.command';

// Load the rejected daily BOM, ask the repository whether it is the latest of
// its tracking number, clone the composition from its MI with the new weights,
// and let `Bom.resample()` decide and register the new one (refusing with
// `BomNotResamplable`), pinned to the MI's standard BOM current now (ADR
// 0011) — not the one the rejected daily BOM was pinned to. Only the new BOM is saved; the
// source is never written. Two concurrent re-samples of one BOM can both pass
// (no lock) — accepted in the design, since the duplicate is an ordinary,
// deletable daily BOM.
@CommandHandler(ResampleBomCommand)
export class ResampleBomHandler implements ICommandHandler<
  ResampleBomCommand,
  Identity
> {
  constructor(
    private readonly bomRepository: BomRepository,
    private readonly compositionFactory: BomCompositionFactory,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * One unit of work, as registering: the MI read `FOR SHARE` for its
   * current standard BOM, and the re-sample saved pinned to it.
   */
  execute(command: ResampleBomCommand): Promise<Identity> {
    return this.unitOfWork.run(() => this.resample(command));
  }

  private async resample(command: ResampleBomCommand): Promise<Identity> {
    const source = await this.bomRepository.get(command.sourceBomId);
    const isLatestOfTrackingNumber =
      await this.bomRepository.isLatestOfItsTrackingNumber(source.id);
    const sample = sampleToClone(command.sample);
    assertCompositionInvariants(sample);
    const { mi, currentStandardBomId, componentLines } =
      await this.compositionFactory.buildComposition(source.miCode(), sample);

    const resampled = source.resample(
      isLatestOfTrackingNumber,
      { mi, currentStandardBomId },
      command.sampleLength,
      componentLines,
      command.description,
      command.registeredBy,
    );
    await this.bomRepository.save(resampled);

    return resampled.id;
  }
}
