import { EntityRepository } from '@framework/domain';

import { ProductFamily } from '../product-family.aggregate';

export abstract class ProductFamilyRepository extends EntityRepository<ProductFamily> {
  /** Every family, in the order they were registered. */
  abstract list(): Promise<ProductFamily[]>;

  /** The family named exactly `name`, if any — names are unique. */
  abstract findByName(name: string): Promise<ProductFamily | null>;

  /** Hard delete of a family without products; dispatches its released events. */
  abstract delete(family: ProductFamily): Promise<void>;
}
