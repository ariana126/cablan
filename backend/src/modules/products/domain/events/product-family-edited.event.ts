import { DomainEvent } from '@framework/domain';

/** A family's name and its attributes, by name, in both orders. */
export interface ProductFamilyOutline {
  readonly name: string;
  readonly treeOrder: readonly string[];
  readonly nameOrder: readonly string[];
}

/** A family's name, tree order and/or name order changed: at least one differs. */
export class ProductFamilyEdited implements DomainEvent {
  constructor(
    public readonly familyId: string,
    public readonly previous: ProductFamilyOutline,
    public readonly next: ProductFamilyOutline,
  ) {}
}
