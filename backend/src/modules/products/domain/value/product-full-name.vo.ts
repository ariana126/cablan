import { ValueObject } from '@framework/domain';

import { ClassificationInputInvalid } from '../exceptions/classification-input-invalid.exception';
import { ProductFullNameEmpty } from '../exceptions/product-full-name-empty.exception';
import { ProductName } from './product-name.vo';
import type { ProductNaming } from './product-naming.vo';

/**
 * A product's full name, and how it was made. An **automatic** one is the
 * family's to compute (`ProductFamilyDefinition.automaticNameOf`) and changes
 * with it; a **manual** one is the name typed, whole, and only an edit of the
 * product changes it.
 */
export class ProductFullName extends ValueObject {
  private constructor(
    private readonly value: string,
    private readonly how: ProductNaming,
  ) {
    super();
  }

  static automatic(fullName: string): ProductFullName {
    return new ProductFullName(fullName, 'automatic');
  }

  /** `ProductFullNameEmpty` when nothing was typed. */
  static manual(name: ProductName): ProductFullName {
    if (name.isEmpty()) {
      throw ProductFullNameEmpty.create();
    }
    return new ProductFullName(name.asString(), 'manual');
  }

  /**
   * The full name a product named as `naming` says takes: the one `typed`, or
   * the one its family makes — when a name typed too is refused
   * (`ClassificationInputInvalid`), as it would be lost.
   */
  static chosen(
    naming: ProductNaming,
    typed: ProductName | undefined,
    automaticName: () => string,
  ): ProductFullName {
    if (naming === 'manual') {
      return ProductFullName.manual(typed ?? ProductName.fromString(''));
    }
    if (typed !== undefined && !typed.isEmpty()) {
      throw ClassificationInputInvalid.on(
        'name',
        'An automatically named product takes no name',
      );
    }
    return ProductFullName.automatic(automaticName());
  }

  /** As it is stored, for rehydration only. */
  static fromStored(fullName: string, naming: ProductNaming): ProductFullName {
    return new ProductFullName(fullName, naming);
  }

  public naming(): ProductNaming {
    return this.how;
  }

  public isAutomatic(): boolean {
    return this.how === 'automatic';
  }

  /** What was typed: the full name when manual, nothing when automatic. */
  public typedName(): string {
    return this.isAutomatic() ? '' : this.value;
  }

  public asString(): string {
    return this.value;
  }

  toString(): string {
    return this.value;
  }
}
