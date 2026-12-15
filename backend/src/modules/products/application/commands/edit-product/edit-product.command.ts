import { ApplyToRelatedRecords } from '@framework/application';
import { Identity } from '@framework/domain';
import { ProductName } from '@products/domain/value/product-name.vo';
import type { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';

/** What is absent stays. Its family, values and folder never change by hand. */
export class EditProductCommand {
  constructor(
    public readonly productId: Identity,
    public readonly changes: {
      /** The full name of a manually named product. */
      readonly name?: ProductName;
      readonly naming?: ProductNaming;
      readonly code?: TreeNodeCode;
    },
    /** The System Admin's correction of a product in use (issue #110). */
    public readonly applyToRelatedRecords: ApplyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
  ) {}
}
