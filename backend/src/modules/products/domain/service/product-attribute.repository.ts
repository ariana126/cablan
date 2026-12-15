import { EntityRepository } from '@framework/domain';

import { ProductAttribute } from '../product-attribute.aggregate';

export abstract class ProductAttributeRepository extends EntityRepository<ProductAttribute> {
  /** Every attribute, in the order they were registered. */
  abstract list(): Promise<ProductAttribute[]>;

  /** The attribute named exactly `name`, if any — names are unique. */
  abstract findByName(name: string): Promise<ProductAttribute | null>;

  /** Hard delete, its values with it; dispatches its released events. */
  abstract delete(attribute: ProductAttribute): Promise<void>;
}
