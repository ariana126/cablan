import { DomainEvent } from '@framework/domain';

/** An attribute took a new value. */
export class ProductAttributeValueAdded implements DomainEvent {
  constructor(
    public readonly attributeId: string,
    public readonly attributeName: string,
    public readonly valueName: string,
  ) {}
}
