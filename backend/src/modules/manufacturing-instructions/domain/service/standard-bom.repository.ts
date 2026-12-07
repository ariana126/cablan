import { EntityRepository, Identity } from '@framework/domain';

import { StandardBom } from '../standard-bom.aggregate';
import { StandardBomRegistrationEntry } from '../value/standard-bom-registration-order';

/**
 * A new standard BOM is stamped with its registration instant (the `Clock`)
 * and the next registration sequence when it is first saved — what decides
 * which standard BOM of an MI is current (`StandardBomRegistrationOrder`).
 */
export abstract class StandardBomRepository extends EntityRepository<StandardBom> {
  /** When each standard BOM of an MI was registered. */
  abstract registrationsOf(
    manufacturingInstructionId: Identity,
  ): Promise<StandardBomRegistrationEntry[]>;

  /** Hard delete. */
  abstract delete(standardBom: StandardBom): Promise<void>;
}
