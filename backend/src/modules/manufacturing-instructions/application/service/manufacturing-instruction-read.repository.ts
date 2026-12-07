import { ManufacturingInstructionReadModel } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';

export interface ManufacturingInstructionFilter {
  /** Absent: every MI. */
  readonly productId?: string;
}

/**
 * The read side of MIs: the read model straight from storage, with how many
 * standard BOMs each has and which is current — a projection no aggregate
 * holds. Reads outside any write's transaction.
 */
export abstract class ManufacturingInstructionReadRepository {
  abstract list(
    filter: ManufacturingInstructionFilter,
  ): Promise<ManufacturingInstructionReadModel[]>;

  abstract findById(
    id: string,
  ): Promise<ManufacturingInstructionReadModel | null>;

  /**
   * `forShare`: its row held `FOR SHARE` until the caller's unit of work
   * ends, read on that unit of work's transaction — what registering,
   * re-sampling and re-pointing a daily BOM read the MI's current standard
   * BOM under, so that a standard BOM registered (its MI held `FOR UPDATE`)
   * or deleted meanwhile is either seen or waits.
   */
  abstract findByMiCode(
    miCode: MiCode,
    forShare?: boolean,
  ): Promise<ManufacturingInstructionReadModel | null>;
}
