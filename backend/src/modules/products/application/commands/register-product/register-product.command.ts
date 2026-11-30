import { Identity } from '@framework/domain';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

import { RegisterProductComponentInput } from '../product-component.input';

export class RegisterProductCommand {
  constructor(
    public readonly name: ProductName,
    public readonly code: TreeNodeCode,
    /** The folder of the product tree to register it in — `null` for the root. */
    public readonly folderId: Identity | null,
    public readonly components: RegisterProductComponentInput[],
    /** How its full name is made (issue #141). */
    public readonly naming: ProductNaming,
  ) {}
}
