import { DomainEvent } from '@framework/domain';

/** An attribute was taken out of a family without products. */
export class ProductFamilyAttributeRemoved implements DomainEvent {
  constructor(
    public readonly familyId: string,
    public readonly attributeName: string,
    public readonly previousTreeOrder: readonly string[],
    public readonly newTreeOrder: readonly string[],
  ) {}
}
