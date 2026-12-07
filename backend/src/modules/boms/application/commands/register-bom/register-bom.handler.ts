import { assertCompositionInvariants } from '@boms/application/commands/assert-composition-invariants';
import {
  BomComponentInput,
  sampleToClone,
} from '@boms/application/commands/bom-component.input';
import { BomOrderNotDefined } from '@boms/application/exceptions';
import { BomReadModel } from '@boms/application/queries/list-boms/bom.read-model';
import { BomCompositionFactory } from '@boms/application/service/bom-composition.factory';
import { Bom } from '@boms/domain/bom.aggregate';
import { BomRepository } from '@boms/domain/service/bom.repository';
import { OrderRepository } from '@boms/domain/service/order.repository';
import { UnitOfWork } from '@framework/application';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { RegisterBomCommand } from './register-bom.command';

/**
 * Registers a daily BOM — only for a defined order, with one of that order's
 * MI codes (issue #101): no MI code chosen takes the order's only one, and
 * must be chosen among several. The composition is cloned from that MI with
 * the sample's weights, which the daily BOM turns into its weights per metre
 * (issue #143), and the daily BOM is pinned to the MI's current standard BOM
 * — or waits for one, while the MI has none (ADR 0011).
 */
@CommandHandler(RegisterBomCommand)
export class RegisterBomHandler implements ICommandHandler<
  RegisterBomCommand,
  BomReadModel
> {
  constructor(
    private readonly bomRepository: BomRepository,
    private readonly orderRepository: OrderRepository,
    private readonly compositionFactory: BomCompositionFactory,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * One unit of work: the MI read `FOR SHARE` for its current standard BOM
   * (`BomCompositionFactory`) and the daily BOM saved pinned to it — so a
   * standard BOM registered meanwhile is either read as current or waits
   * and then late-pins it (ADR 0011).
   */
  async execute(command: RegisterBomCommand): Promise<BomReadModel> {
    const sample = sampleToClone(command.sample);
    assertCompositionInvariants(sample);
    return this.unitOfWork.run(() => this.register(command, sample));
  }

  private async register(
    command: RegisterBomCommand,
    sample: BomComponentInput[],
  ): Promise<BomReadModel> {
    const order = await this.orderRepository.findByOrderNumber(
      command.orderNumber,
    );
    if (order === null) {
      throw BomOrderNotDefined.withOrderNumber(command.orderNumber);
    }
    const miCode = order.miCodeForDailyBom(command.miCode);

    const { mi, currentStandardBomId, componentLines } =
      await this.compositionFactory.buildComposition(miCode.miCode(), sample);

    const bom = Bom.register(
      mi,
      currentStandardBomId,
      command.orderNumber,
      command.trackingNumber,
      command.description,
      command.registeredBy,
      command.sampleLength,
      componentLines,
    );
    await this.bomRepository.save(bom);

    return BomReadModel.fromDomain(bom);
  }
}
