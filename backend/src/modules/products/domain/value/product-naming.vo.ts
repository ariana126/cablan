import { ValueObject } from '@framework/domain';

import { ProductFullNameEmpty } from '../exceptions/product-full-name-empty.exception';
import { ProductName } from './product-name.vo';
import { TreePath } from './tree-path.vo';

export type ProductNamingValue = 'path' | 'manual';

/**
 * How a product's full name is made (issue #141). **By path** (`'path'`):
 * the names of the folders above it, then its own name — a closing phrase,
 * which may be empty — joined by a space. **By hand** (`'manual'`): its own
 * name, whole, wherever it sits. Its full code is made from the path's codes
 * either way.
 */
export class ProductNaming extends ValueObject {
  private constructor(private readonly value: ProductNamingValue) {
    super();
  }

  static path(): ProductNaming {
    return new ProductNaming('path');
  }

  static manual(): ProductNaming {
    return new ProductNaming('manual');
  }

  /**
   * For already-validated input only — a DTO's `@IsEnum`, a stored row held
   * by `product_naming_check`. Anything else throws a plain `Error`, which no
   * exception mapper matches: a 500, not a 400.
   */
  static fromString(naming: string): ProductNaming {
    if (naming !== 'path' && naming !== 'manual') {
      throw new Error(`Unknown product naming: ${naming}`);
    }
    return new ProductNaming(naming);
  }

  /**
   * The full name of a product named `name` at the end of `location` — or
   * `ProductFullNameEmpty`, when that is empty.
   */
  public fullNameOf(location: TreePath, name: ProductName): string {
    const fullName =
      this.value === 'manual'
        ? name.asString()
        : location.fullNameOf(name.asString());
    if (fullName === '') {
      throw ProductFullNameEmpty.create();
    }
    return fullName;
  }

  public asString(): ProductNamingValue {
    return this.value;
  }

  toString(): string {
    return this.value;
  }
}
