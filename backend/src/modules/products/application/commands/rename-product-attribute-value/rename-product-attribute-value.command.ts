import { Identity, Role } from '@framework/domain';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

export class RenameProductAttributeValueCommand {
  constructor(
    public readonly attributeId: Identity,
    public readonly valueId: Identity,
    public readonly name: TreeNodeName,
    /** The caller's current role (`null` for an unknown user). */
    public readonly editorRole: Role | null,
    /** Whether a person has seen what it does to the products, and agreed. */
    public readonly confirmed: boolean = false,
  ) {}
}
