import { Identity } from '@framework/domain';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

export class AddProductAttributeValueCommand {
  constructor(
    public readonly attributeId: Identity,
    public readonly name: TreeNodeName,
  ) {}
}
