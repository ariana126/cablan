import { ApplyToRelatedRecords } from '@framework/application';
import { Identity } from '@framework/domain';
import type { ChosenValue } from '@products/domain/value/product-classification.vo';
import { ProductName } from '@products/domain/value/product-name.vo';
import type { ProductNaming } from '@products/domain/value/product-naming.vo';

/** Gives a product without a family one, in place. */
export class ClassifyProductCommand {
  constructor(
    public readonly productId: Identity,
    public readonly familyId: Identity,
    public readonly values: readonly ChosenValue[],
    public readonly naming: ProductNaming = 'automatic',
    /** The full name of a manually named product; an automatic one has none. */
    public readonly name?: ProductName,
    /** The System Admin's confirmation for a product in use. */
    public readonly applyToRelatedRecords: ApplyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
  ) {}
}
