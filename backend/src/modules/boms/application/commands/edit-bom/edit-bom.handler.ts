import { assertCompositionInvariants } from '@boms/application/commands/assert-composition-invariants';
import {
  BomMustHaveAtLeastOneComponent,
  BomOrderNotDefined,
} from '@boms/application/exceptions';
import {
  BomComposition,
  BomCompositionFactory,
} from '@boms/application/service/bom-composition.factory';
import { Bom } from '@boms/domain/bom.aggregate';
import { Order } from '@boms/domain/order.aggregate';
import { BomRepository } from '@boms/domain/service/bom.repository';
import { OrderRepository } from '@boms/domain/service/order.repository';
import { BomEditContext } from '@boms/domain/value/bom-edit-context.vo';
import { BomEditor } from '@boms/domain/value/bom-editor.vo';
import { BomRepointing } from '@boms/domain/value/mi-clone';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { RecordDependencies, UnitOfWork } from '@framework/application';
import { Clock, toAsciiDigits } from '@framework/domain';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { EditBomCommand } from './edit-bom.command';

@CommandHandler(EditBomCommand)
export class EditBomHandler implements ICommandHandler<EditBomCommand> {
  constructor(
    private readonly bomRepository: BomRepository,
    private readonly orderRepository: OrderRepository,
    private readonly compositionFactory: BomCompositionFactory,
    private readonly clock: Clock,
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /**
   * One unit of work: a re-pointing reads the new MI `FOR SHARE` for its
   * current standard BOM (`BomCompositionFactory`), held until the daily BOM
   * is saved pinned to it, as registering does (ADR 0011).
   */
  execute(command: EditBomCommand): Promise<void> {
    return this.unitOfWork.run(() => this.edit(command));
  }

  private async edit(command: EditBomCommand): Promise<void> {
    // An unknown BOM is a 404, and a re-sampled one a 409, before anything
    // about the composition is looked up: a record another record
    // references can be neither edited nor deleted (issue #94).
    const stored = await this.bomRepository.get(command.bomId);
    await this.recordDependencies.assertNoDependents({
      type: 'Bom',
      id: stored.id.asString(),
    });

    let composition: BomComposition | undefined;
    if (command.components !== undefined) {
      assertCompositionInvariants(command.components);
      // Known to be wrong purely from the command's own shape — a
      // programmer/DTO-boundary mistake, not a domain rule — so a plain
      // `Error` rather than an `ApplicationException`. The HTTP DTO's own
      // `@ValidateIf` guard is what actually prevents this in practice (see
      // `UpdateBomDto` and src/modules/boms/CLAUDE.md).
      if (command.miCode === undefined) {
        throw new Error('miCode is required when components is provided');
      }
      // A line the daily BOM holds that its MI no longer has (the System
      // Admin removed it, issue #147) stays editable while it keeps its MI.
      composition = await this.compositionFactory.buildEditedComposition(
        command.miCode,
        command.components,
        {
          manufacturingInstructionId: stored.manufacturingInstructionId(),
          components: stored.components(),
        },
      );
    } else if (
      command.miCode !== undefined &&
      toAsciiDigits(command.miCode) !== stored.miCode()
    ) {
      // Another MI code means another MI's composition, which only
      // `components` can give.
      throw BomMustHaveAtLeastOneComponent.create();
    }

    const repointing = EditBomHandler.repointingOf(stored, composition);
    await this.assertOrderPermits(stored, command.orderNumber, repointing);

    // The edit itself runs against the BOM as `modify()` loads it, after any
    // concurrent review or edit has committed — so the fields left unchanged
    // are resolved from that state, not from the read above.
    await this.bomRepository.modify(command.bomId, (bom) => {
      const orderNumber = command.orderNumber ?? bom.orderNumber();
      const trackingNumber = command.trackingNumber ?? bom.trackingNumber();
      const description =
        command.description === undefined
          ? bom.description()
          : command.description;
      const context = BomEditContext.of(
        command.editedBy,
        BomEditor.withRole(command.editorRole),
        command.editSource,
        command.editReason,
        this.clock.now(),
      );
      if (repointing === null) {
        bom.edit(
          orderNumber,
          trackingNumber,
          description,
          composition?.componentLines,
          context,
          command.sampleLength,
        );
      } else {
        bom.editRepointed(
          orderNumber,
          trackingNumber,
          description,
          repointing,
          context,
          command.sampleLength,
        );
      }
    });
  }

  /**
   * The MI the edit re-points the daily BOM at (issue #101), with its current
   * standard BOM — the new pin (ADR 0011) — and the composition cloned from
   * it, or null when it keeps its own MI, and so its pin. The composition's
   * MI code only locates what to clone from, so the same MI under a renamed
   * code, or another MI found under the stored code (one the digit
   * normalisation left behind), is not a change of MI code: only another
   * code naming another MI is.
   */
  private static repointingOf(
    stored: Bom,
    composition: BomComposition | undefined,
  ): BomRepointing | null {
    if (
      composition === undefined ||
      composition.mi
        .manufacturingInstructionId()
        .equals(stored.manufacturingInstructionId()) ||
      composition.mi.miCode() === stored.miCode()
    ) {
      return null;
    }
    return {
      mi: composition.mi,
      currentStandardBomId: composition.currentStandardBomId,
      components: composition.componentLines,
    };
  }

  /**
   * A daily BOM moved to another order, or to another MI code, must end up
   * on a defined order that allows it — the `Order`'s rules. Left alone,
   * neither is checked: a legacy daily BOM keeps whatever it had.
   */
  private async assertOrderPermits(
    stored: Bom,
    newOrderNumber: OrderNumber | undefined,
    repointedTo: BomRepointing | null,
  ): Promise<void> {
    const orderNumber = newOrderNumber ?? stored.orderNumber();
    if (orderNumber.equals(stored.orderNumber()) && repointedTo === null) {
      return;
    }
    const order: Order | null =
      await this.orderRepository.findByOrderNumber(orderNumber);
    if (order === null) {
      throw BomOrderNotDefined.withOrderNumber(orderNumber);
    }
    if (repointedTo === null) {
      order.assertHoldsMi(stored.manufacturingInstructionId(), stored.miCode());
    } else {
      order.assertPermitsRepointing(
        stored.manufacturingInstructionId(),
        repointedTo.mi.manufacturingInstructionId(),
        repointedTo.mi.miCode(),
      );
    }
  }
}
