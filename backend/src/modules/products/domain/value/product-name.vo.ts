import { ValueObject } from '@framework/domain';

import { normaliseTreeNodeName } from './tree-node-name.vo';

/**
 * A product's own name: the name of its node in the product tree, where
 * folders and products share one namespace — normalised the one way every
 * node name is (`normaliseTreeNodeName`: trimmed, Persian/Arabic-Indic
 * digits stored as English ones, case kept and compared exactly).
 *
 * Unlike a folder's `TreeNodeName`, it may be empty (issue #141): a
 * path-named product without a closing phrase is named by its folders alone,
 * and holds no name in the sibling namespace. Whether an empty name is
 * acceptable is its naming's to say (`ProductNaming.fullNameOf`) — never an
 * empty full name.
 */
export class ProductName extends ValueObject {
  private constructor(private readonly value: string) {
    super();
  }

  static fromString(name: string): ProductName {
    return new ProductName(normaliseTreeNodeName(name));
  }

  /** No closing phrase: nothing but white space was typed. */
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
