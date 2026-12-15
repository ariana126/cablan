import { ApplicationException } from '@framework/application';

/** One product a change of the classification affects, before and after it. */
export interface AffectedProduct {
  readonly id: string;
  readonly fullName: string;
  readonly newFullName: string;
  readonly fullCode: string;
  readonly newFullCode: string;
  /** Its folders' names, from the family's down. */
  readonly path: readonly string[];
  readonly newPath: readonly string[];
  /** Whether a record references it, and so is corrected with it. */
  readonly inUse: boolean;
}

// The change is allowed but alters products, and wasn't confirmed: nothing is
// changed, and a 409 `product-classification-change-unconfirmed` lists every
// product it would alter, for a person to confirm.
export class ProductClassificationChangeUnconfirmed extends ApplicationException {
  private constructor(public readonly products: readonly AffectedProduct[]) {
    super(`The change alters ${products.length} products: confirm it`);
  }

  static of(
    products: readonly AffectedProduct[],
  ): ProductClassificationChangeUnconfirmed {
    return new ProductClassificationChangeUnconfirmed(products);
  }
}
