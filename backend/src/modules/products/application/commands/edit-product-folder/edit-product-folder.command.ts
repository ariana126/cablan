import { ApplyToRelatedRecords } from '@framework/application';
import { Identity } from '@framework/domain';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

export class EditProductFolderCommand {
  constructor(
    public readonly folderId: Identity,
    public readonly name: TreeNodeName,
    /** Its own code — left as it is when absent, a `tmp` one too (issue #148). */
    public readonly code: TreeNodeCode | undefined,
    /**
     * The System Admin's correction of a folder in use (the product tree):
     * its name and code, carried into the snapshots of every product below.
     */
    public readonly applyToRelatedRecords: ApplyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
  ) {}
}
