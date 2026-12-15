import { DomainEvent } from '@framework/domain';

/** A value no product uses was removed, from every family allowing it too. */
export class ProductAttributeValueRemoved implements DomainEvent {
  constructor(
    public readonly attributeId: string,
    public readonly attributeName: string,
    public readonly valueName: string,
  ) {}
}
