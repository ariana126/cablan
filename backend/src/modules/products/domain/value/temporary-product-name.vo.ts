import { ValueObject } from '@framework/domain';

import { ProductFullName } from './product-full-name.vo';
import { ProductName } from './product-name.vo';

/**
 * The full name of a product registered without a family: what was typed,
 * marked with ` *` at its end, as the carried-over products' names are. A
 * star typed there already is that mark, not part of the name, so «X», «X*»
 * and «X *» are one name.
 */
export class TemporaryProductName extends ValueObject {
  private static readonly MARK = '*';

  private constructor(private readonly value: string) {
    super();
  }

  /** `ProductFullNameEmpty` when nothing but the mark was typed. */
  static fromString(typed: string): TemporaryProductName {
    const name = ProductName.fromString(typed).asString();
    const unmarked = ProductFullName.manual(
      ProductName.fromString(
        name.endsWith(TemporaryProductName.MARK)
          ? name.slice(0, -TemporaryProductName.MARK.length)
          : name,
      ),
    );
    return new TemporaryProductName(
      `${unmarked.asString()} ${TemporaryProductName.MARK}`,
    );
  }

  public asFullName(): ProductFullName {
    return ProductFullName.manual(ProductName.fromString(this.value));
  }

  toString(): string {
    return this.value;
  }
}
