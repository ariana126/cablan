import { Identity } from '@framework/domain';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';

/** Its code is the system's to give (issue #148). */
export class RegisterProductCommand {
  constructor(
    public readonly name: ProductName,
    /** The folder of the product tree to register it in — `null` for the root. */
    public readonly folderId: Identity | null,
    /** How its full name is made (issue #141). */
    public readonly naming: ProductNaming,
  ) {}
}
