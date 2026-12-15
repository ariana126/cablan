import { Identity } from '@framework/domain';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

export class RenameProductAttributeCommand {
  constructor(
    public readonly attributeId: Identity,
    public readonly name: TreeNodeName,
  ) {}
}
