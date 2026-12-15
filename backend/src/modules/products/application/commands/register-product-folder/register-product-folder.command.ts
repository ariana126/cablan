import { Identity } from '@framework/domain';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

/** Its code is the system's to give (issue #148). */
export class RegisterProductFolderCommand {
  constructor(
    /** The folder to register it in — `null` for the root. */
    public readonly parentId: Identity | null,
    public readonly name: TreeNodeName,
  ) {}
}
