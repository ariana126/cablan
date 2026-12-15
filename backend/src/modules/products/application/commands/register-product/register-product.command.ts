import { Identity } from '@framework/domain';
import type { ChosenValue } from '@products/domain/value/product-classification.vo';
import { ProductName } from '@products/domain/value/product-name.vo';
import type { ProductNaming } from '@products/domain/value/product-naming.vo';

/** Its folders and its code are the system's to make. */
export class RegisterProductCommand {
  constructor(
    public readonly familyId: Identity,
    public readonly values: readonly ChosenValue[],
    public readonly naming: ProductNaming = 'automatic',
    /** The full name of a manually named product; an automatic one has none. */
    public readonly name?: ProductName,
  ) {}
}
