import { ApplyToRelatedRecords } from '@framework/application';
import { Identity, Role } from '@framework/domain';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

import { EditProductComponentInput } from '../product-component.input';

export class EditProductCommand {
  constructor(
    public readonly productId: Identity,
    /**
     * The editor's current role, looked up by the controller through
     * `UserRoleProvider` (`null` for an unknown user) — as `EditBomCommand`
     * takes it. Issue #137: only the System Admin moves a product to another
     * folder.
     */
    public readonly editorRole: Role | null,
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
    /**
     * How its full name is made (issue #141) — left as it is when absent. A
     * change of it is an edit of its name.
     */
    public readonly naming?: ProductNaming,
  ) {}
}
