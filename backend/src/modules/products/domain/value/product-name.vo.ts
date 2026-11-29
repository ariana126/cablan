import { ValueObject } from '@framework/domain';

import { TreeNodeName } from './tree-node-name.vo';

/**
 * A product's own name: the name of its node in the product tree, where
 * folders and products share one namespace — so it is a `TreeNodeName`,
 * normalised the one way every node name is (trimmed, Persian/Arabic-Indic
 * digits stored as English ones, case kept and compared exactly).
 */
export class ProductName extends ValueObject {
  private constructor(private readonly value: TreeNodeName) {
    super();
  }

  static fromString(name: string): ProductName {
    return new ProductName(TreeNodeName.fromString(name));
  }

  public asTreeNodeName(): TreeNodeName {
    return this.value;
  }

  public asString(): string {
    return this.value.asString();
  }

  toString(): string {
    return this.value.asString();
  }
}
