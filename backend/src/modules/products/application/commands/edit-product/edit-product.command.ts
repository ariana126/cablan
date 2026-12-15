import { ApplyToRelatedRecords } from '@framework/application';
import { Identity, Role } from '@framework/domain';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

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
    /**
     * Issue #110: the System Admin's correction of a product in use — its
     * name and, since the product tree, its code, its folder and its naming.
     */
    public readonly applyToRelatedRecords: ApplyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
    /**
     * Its own code — left as it is when absent, and ignored by a move, whose
     * destination gives it one (issue #148).
     */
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
