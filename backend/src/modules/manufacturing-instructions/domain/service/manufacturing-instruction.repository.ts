import { EntityRepository, Identity } from '@framework/domain';

import { ManufacturingInstruction } from '../manufacturing-instruction.aggregate';
import { MiCode } from '../value/mi-code.vo';

export abstract class ManufacturingInstructionRepository extends EntityRepository<ManufacturingInstruction> {
  /** The MI with this code, if any — MI codes are unique. */
  abstract findByMiCode(
    miCode: MiCode,
  ): Promise<ManufacturingInstruction | null>;

  /**
   * The MI, its row held `FOR UPDATE` until the caller's unit of work ends —
   * what registering a standard BOM for it takes first, so that two
   * registrations for one MI, and the late pinning each runs, follow one
   * another (manufacturing information, review focus 1). `EntityNotFound`
   * when there is none.
   */
  abstract getLocked(id: Identity): Promise<ManufacturingInstruction>;

  /**
   * Hard delete: nothing references an MI it is refused for, so the row
   * (and its composition) is removed outright.
   */
  abstract delete(
    manufacturingInstruction: ManufacturingInstruction,
  ): Promise<void>;
}
