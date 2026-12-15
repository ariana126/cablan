import { DomainEvent } from '@framework/domain';

/** A value was renamed, in every family using it. */
export class ProductAttributeValueRenamed implements DomainEvent {
  constructor(
    public readonly attributeId: string,
    public readonly attributeName: string,
    public readonly previousName: string,
    public readonly newName: string,
  ) {}
}
