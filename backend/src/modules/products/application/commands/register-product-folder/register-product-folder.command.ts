import { Identity } from '@framework/domain';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

export class RegisterProductFolderCommand {
  constructor(
    /** The folder to register it in — `null` for the root. */
    public readonly parentId: Identity | null,
    public readonly name: TreeNodeName,
    public readonly code: TreeNodeCode,
  ) {}
}
