import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

export class RegisterProductAttributeCommand {
  constructor(public readonly name: TreeNodeName) {}
}
