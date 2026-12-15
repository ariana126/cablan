import { Identity } from '@framework/domain';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

export class RegisterProductFamilyCommand {
  constructor(
    public readonly name: TreeNodeName,
    /** In tree order. */
    public readonly attributeIds: readonly Identity[],
    /** The same ones — the tree order when absent. */
    public readonly nameOrder?: readonly Identity[],
  ) {}
}
