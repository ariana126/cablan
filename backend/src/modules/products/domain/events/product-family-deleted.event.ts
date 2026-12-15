import { DomainEvent } from '@framework/domain';

/** A product family without products was deleted. */
export class ProductFamilyDeleted implements DomainEvent {
  constructor(
    public readonly familyId: string,
    public readonly name: string,
    public readonly treeOrder: readonly string[],
  ) {}
}
