import { DomainEvent } from '@framework/domain';

/** A family took another attribute, last in its name order. */
export class ProductFamilyAttributeAdded implements DomainEvent {
  constructor(
    public readonly familyId: string,
    public readonly attributeName: string,
    public readonly previousTreeOrder: readonly string[],
    public readonly newTreeOrder: readonly string[],
  ) {}
}
