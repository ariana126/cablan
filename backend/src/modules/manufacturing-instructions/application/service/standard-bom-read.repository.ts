import { StandardBomReadModel } from '@manufacturing-instructions/application/queries/list-standard-boms/standard-bom.read-model';

export interface StandardBomFilter {
  /** Absent: every standard BOM. */
  readonly manufacturingInstructionId?: string;
}

/**
 * The read side of standard BOMs: the read model with its MI's code, length
 * and product read through the MI, its registration instant and whether it
 * is its MI's current one (`StandardBomRegistrationOrder`). Reads outside any
 * write's transaction.
 */
export abstract class StandardBomReadRepository {
  abstract list(filter: StandardBomFilter): Promise<StandardBomReadModel[]>;

  abstract findById(id: string): Promise<StandardBomReadModel | null>;
}
