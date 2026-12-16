import { EntityRepository } from '@framework/domain';

import { TemporaryProductRegistration } from '../temporary-product-registration.aggregate';

export abstract class TemporaryProductRegistrationRepository extends EntityRepository<TemporaryProductRegistration> {
  /**
   * The one there is. Never stored yet, it is
   * `TemporaryProductRegistration.initial()`: off, no number issued.
   */
  abstract current(): Promise<TemporaryProductRegistration>;
}
