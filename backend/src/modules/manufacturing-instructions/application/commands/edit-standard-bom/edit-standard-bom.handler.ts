import { RecordDependencies, UnitOfWork } from '@framework/application';
import { Identity } from '@framework/domain';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { StandardBomRepository } from '@manufacturing-instructions/domain/service/standard-bom.repository';
import { Weight } from '@manufacturing-instructions/domain/value/weight.vo';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { EditStandardBomCommand } from './edit-standard-bom.command';

/**
 * Edits a standard BOM's weights, description and active flag. One a daily
 * BOM is pinned to is locked (issue #94) — except for the System Admin's
 * correction (issue #126), which needs no confirmation: everything an edit
 * can send is correctable, and nothing of it is snapshotted elsewhere (the
 * comparisons read the standard BOM's current weights) —
 * `RecordDependencies.correctWithoutConfirmation()`. Its event names its MI
 * as the MI stands. Its MI is held locked throughout, as deleting a
 * standard BOM holds it (ADR 0011).
 */
@CommandHandler(EditStandardBomCommand)
export class EditStandardBomHandler implements ICommandHandler<EditStandardBomCommand> {
  constructor(
    private readonly manufacturingInstructionRepository: ManufacturingInstructionRepository,
    private readonly standardBomRepository: StandardBomRepository,
    private readonly recordDependencies: RecordDependencies,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: EditStandardBomCommand): Promise<void> {
    await this.unitOfWork.run(async () => {
      const standardBom = await this.standardBomRepository.get(
        command.standardBomId,
      );
      // Its MI is held `FOR UPDATE` first, in one unit of work with the
      // check and the save — as deleting a standard BOM holds it, and as
      // pinning a daily BOM reads it `FOR SHARE` — so a daily BOM pinned
      // meanwhile is either seen and locks the edit (issue #94), or waits
      // and is pinned to the weights the edit leaves.
      const mi = await this.manufacturingInstructionRepository.getLocked(
        standardBom.manufacturingInstructionId(),
      );
      const reference = {
        type: 'StandardBom',
        id: standardBom.id.asString(),
      } as const;
      const weights = command.weights?.map((given) => ({
        componentId: Identity.fromString(given.componentId),
        materialId: Identity.fromString(given.materialId),
        weight: Weight.ofGrams(given.weight),
      }));
      // Moving to another MI, or weighing another set of lines, is never a
      // correction: a standard BOM in use refuses it as any edit of a record
      // in use, whoever asks — before its lines are checked; one not in use
      // refuses (or takes) it itself.
      const movesMi =
        command.manufacturingInstructionId !== undefined &&
        !standardBom.isOf(command.manufacturingInstructionId);
      if (
        movesMi ||
        (weights !== undefined && standardBom.changesLines(weights))
      ) {
        await this.recordDependencies.assertNoDependents(reference);
      }
      // Nothing of a standard BOM is snapshotted elsewhere: its MI code
      // stands for it unchanged.
      const unchanged = { name: mi.miCode().asString() };
      await this.recordDependencies.correctWithoutConfirmation(
        reference,
        { editorRole: command.editorRole, before: unchanged, after: unchanged },
        async () => {
          standardBom.edit(
            {
              manufacturingInstructionId: command.manufacturingInstructionId,
              description: command.description,
              active: command.active,
              weights,
            },
            mi.reference(),
          );
          await this.standardBomRepository.save(standardBom);
        },
      );
    });
  }
}
