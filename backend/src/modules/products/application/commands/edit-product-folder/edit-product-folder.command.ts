import { ApplyToRelatedRecords } from '@framework/application';
import { Identity } from '@framework/domain';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

/** A folder's code is all a person changes of it. */
export class EditProductFolderCommand {
  constructor(
    public readonly folderId: Identity,
    public readonly code: TreeNodeCode,
    /**
     * The System Admin's correction of a folder in use, carried into the
     * snapshots of every product below.
     */
    public readonly applyToRelatedRecords: ApplyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
  ) {}
}
