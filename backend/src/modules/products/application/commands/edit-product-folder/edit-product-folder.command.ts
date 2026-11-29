import { ApplyToRelatedRecords } from '@framework/application';
import { Identity } from '@framework/domain';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

export class EditProductFolderCommand {
  constructor(
    public readonly folderId: Identity,
    public readonly name: TreeNodeName,
    public readonly code: TreeNodeCode,
    /**
     * The System Admin's correction of a folder in use (the product tree):
     * its name and code, carried into the snapshots of every product below.
     */
    public readonly applyToRelatedRecords: ApplyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
  ) {}
}
