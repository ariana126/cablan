import {
  ApplicationException,
  CompositionChange,
  RecordDependencies,
  UnitOfWork,
} from '@framework/application';
import { MiCodeAlreadyExists } from '@manufacturing-instructions/application/exceptions';
import { ManufacturingInstructionReadModel } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { AddedLineWeights } from '@manufacturing-instructions/application/service/added-line-weights';
import { ManufacturingInstructionReadRepository } from '@manufacturing-instructions/application/service/manufacturing-instruction-read.repository';
import { MiCompositionFactory } from '@manufacturing-instructions/application/service/mi-composition.factory';
import { ManufacturingInstruction } from '@manufacturing-instructions/domain/manufacturing-instruction.aggregate';
import { ManufacturingInstructionRepository } from '@manufacturing-instructions/domain/service/manufacturing-instruction.repository';
import { StandardBomRepository } from '@manufacturing-instructions/domain/service/standard-bom.repository';
import { MiCompositionCorrection } from '@manufacturing-instructions/domain/value/mi-composition-correction';
import { MiProduct } from '@manufacturing-instructions/domain/value/mi-product.vo';
import { RevisedComponentLine } from '@manufacturing-instructions/domain/value/revised-component-line.vo';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { assertCompositionInvariants } from '../assert-composition-invariants';
import { StandardWeightInput } from '../manufacturing-instruction-component.input';
import { EditManufacturingInstructionCommand } from './edit-manufacturing-instruction.command';

/**
 * Issue #94's lock and its exceptions, moved from the product to the MI
 * (ADR 0011): an MI a standard BOM, an order or a daily BOM references can
 * be neither edited nor deleted, except — through
 * `RecordDependencies.editRecordInUse()`, in the edit's one transaction —
 * a reordering of its components by any writer (issue #122), and the System
 * Admin's confirmed correction of its standard length (issue #126) or of
 * its composition by additions and replacements (issue #136), each carried
 * into the snapshots by the propagators.
 */
@CommandHandler(EditManufacturingInstructionCommand)
export class EditManufacturingInstructionHandler implements ICommandHandler<
  EditManufacturingInstructionCommand,
  ManufacturingInstructionReadModel
> {
  constructor(
    private readonly repository: ManufacturingInstructionRepository,
    private readonly standardBomRepository: StandardBomRepository,
    private readonly compositionFactory: MiCompositionFactory,
    private readonly recordDependencies: RecordDependencies,
    private readonly reads: ManufacturingInstructionReadRepository,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(
    command: EditManufacturingInstructionCommand,
  ): Promise<ManufacturingInstructionReadModel> {
    if (command.components !== undefined) {
      assertCompositionInvariants(command.components);
    }
    await this.unitOfWork.run(() => this.edit(command));
    const edited = await this.reads.findById(
      command.manufacturingInstructionId.asString(),
    );
    if (edited === null) {
      throw new Error(
        `MI ${command.manufacturingInstructionId.asString()} cannot be read back`,
      );
    }
    return edited;
  }

  /**
   * The MI is held `FOR UPDATE` for the whole edit — as registering a
   * standard BOM holds it — so the standard BOMs the weights check reads
   * are the ones the correction then reaches. What the edit is, the MI
   * itself tells (`classifyRevision()`); this only resolves the request and
   * orchestrates.
   */
  private async edit(command: EditManufacturingInstructionCommand) {
    const mi = await this.repository.getLocked(
      command.manufacturingInstructionId,
    );
    const correctionGranted = command.applyToRelatedRecords.isGranted();
    // The System Admin's confirmed edit resolves the composition strictly —
    // its 400s come before any 409; anyone else's edit of an MI in use is
    // refused before its composition's own 400 (`null`: not resolvable).
    let components: RevisedComponentLine[] | null | undefined;
    if (command.components !== undefined) {
      components = correctionGranted
        ? await this.revisedLinesOf(command, mi)
        : await this.resolvableLinesOf(command, mi);
    }
    const revision = mi.classifyRevision(
      {
        miCode: command.miCode ?? mi.miCode(),
        standardLength: command.standardLength ?? mi.standardLength(),
        productId: command.productId ?? mi.product().productId(),
        components,
      },
      correctionGranted,
    );
    const { miCode, standardLength } = revision.request();
    const correction = revision.correction();

    await this.recordDependencies.editRecordInUse(
      { type: 'ManufacturingInstruction', id: mi.id.asString() },
      {
        applyToRelatedRecords: command.applyToRelatedRecords,
        changesOnlyCorrectableFields: revision.changesOnlyCorrectableFields(),
        // Daily BOMs snapshot the MI's code and standard length.
        before: {
          name: mi.miCode().asString(),
          standardLength: mi.standardLength().asNumber(),
        },
        after: {
          name: miCode.asString(),
          standardLength: standardLength.asNumber(),
        },
        reorderedComposition: revision.reorderedComponentIds(),
        compositionChange:
          correction === null
            ? undefined
            : EditManufacturingInstructionHandler.compositionChangeOf(
                correction,
                command.standardWeights ?? [],
              ),
      },
      async () => {
        if (!miCode.equals(mi.miCode())) {
          const holder = await this.repository.findByMiCode(miCode);
          if (holder !== null && !holder.id.equals(mi.id)) {
            throw MiCodeAlreadyExists.withMiCode(miCode);
          }
        }
        if (revision.request().components === null) {
          // Unresolvable on an MI nothing references: its own 400 now.
          await this.revisedLinesOf(command, mi);
        }
        const productId = revision.request().productId;
        const product: MiProduct = productId.equals(mi.product().productId())
          ? mi.product()
          : await this.compositionFactory.productOf(productId);
        if (correction !== null) {
          await this.assertStandardWeightsGiven(mi, correction, command);
        }
        mi.revise(revision, product);
        await this.repository.save(mi);
      },
    );
  }

  /**
   * Every line the correction adds weighed for every standard BOM of the MI
   * — checked before anything is written; the composition-change
   * propagator then writes the lines into the standard BOMs.
   */
  private async assertStandardWeightsGiven(
    mi: ManufacturingInstruction,
    correction: MiCompositionCorrection,
    command: EditManufacturingInstructionCommand,
  ): Promise<void> {
    const registrations = await this.standardBomRepository.registrationsOf(
      mi.id,
    );
    AddedLineWeights.of(
      EditManufacturingInstructionHandler.compositionChangeOf(
        correction,
        command.standardWeights ?? [],
      ),
      registrations.map((registration) => ({
        id: registration.standardBomId,
        registeredAt: registration.registeredAt,
      })),
    );
  }

  /**
   * The request's composition resolved — or `null` when it cannot be, so
   * that the edit of an MI in use is still refused (409) before its
   * composition's own 400; resolving it again inside the edit then throws.
   */
  private async resolvableLinesOf(
    command: EditManufacturingInstructionCommand,
    mi: ManufacturingInstruction,
  ): Promise<RevisedComponentLine[] | null> {
    try {
      return await this.revisedLinesOf(command, mi);
    } catch (error) {
      if (error instanceof ApplicationException) {
        return null;
      }
      throw error;
    }
  }

  private revisedLinesOf(
    command: EditManufacturingInstructionCommand,
    mi: ManufacturingInstruction,
  ): Promise<RevisedComponentLine[]> {
    return this.compositionFactory.reviseComponentLines(
      mi.components(),
      command.components ?? [],
    );
  }

  /** The correction as the propagators take it: each added line with the standard weights given for it. */
  private static compositionChangeOf(
    correction: MiCompositionCorrection,
    standardWeights: readonly StandardWeightInput[],
  ): CompositionChange {
    return {
      ...correction,
      added: correction.added.map((line) => ({
        ...line,
        standardWeights: standardWeights
          .filter(
            (given) =>
              given.componentId === line.componentId &&
              given.materialId === line.materialId,
          )
          .map(({ standardBomId, weight }) => ({ standardBomId, weight })),
      })),
    };
  }
}
