import { ApplyToRelatedRecords } from '@framework/application';
import { Identity } from '@framework/domain';
import { ProductName } from '@products/domain/value/product-name.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

import { EditProductComponentInput } from '../product-component.input';

export class EditProductCommand {
  constructor(
    public readonly productId: Identity,
    public readonly name?: ProductName,
    public readonly components?: EditProductComponentInput[],
    /**
     * Issue #110: the System Admin's correction of a product in use — its
     * name, its composition (issue #136) and, since the product tree, its
     * code and its folder.
     */
    public readonly applyToRelatedRecords: ApplyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
    /** Its own code — left as it is when absent. */
    public readonly code?: TreeNodeCode,
    /**
     * The folder of the product tree it goes to: absent leaves it where it
     * is, `null` is the root, another folder is a move.
     */
    public readonly folderId?: Identity | null,
  ) {}
}
