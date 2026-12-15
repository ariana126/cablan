import { ValueObject } from '@framework/domain';

import { normaliseTreeNodeName } from './tree-node-name.vo';

/**
 * A product's name as a person types it, normalised as every name in the
 * classification is (`normaliseTreeNodeName`: trimmed, Persian/Arabic-Indic
 * digits stored as English ones, case kept and compared exactly). It may be
 * empty: only a manually named product has one (`ProductFullName`).
 */
export class ProductName extends ValueObject {
  private constructor(private readonly value: string) {
    super();
  }

  static fromString(name: string): ProductName {
    return new ProductName(normaliseTreeNodeName(name));
  }

  /** Nothing but white space was typed. */
  public isEmpty(): boolean {
    return this.value === '';
  }

  public asString(): string {
    return this.value;
  }

  toString(): string {
    return this.value;
  }
}
