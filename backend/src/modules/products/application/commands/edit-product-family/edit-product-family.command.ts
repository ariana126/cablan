import { Identity, Role } from '@framework/domain';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

export class EditProductFamilyCommand {
  constructor(
    public readonly familyId: Identity,
    /** What it changes; what is absent stays. */
    public readonly changes: {
      readonly name?: TreeNodeName;
      readonly treeOrder?: readonly Identity[];
      readonly nameOrder?: readonly Identity[];
    },
    /** The caller's current role (`null` for an unknown user). */
    public readonly editorRole: Role | null,
    /** Whether a person has seen what it does to the products, and agreed. */
    public readonly confirmed: boolean = false,
  ) {}
}
