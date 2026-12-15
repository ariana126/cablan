import { DomainEvent } from '@framework/domain';

/** A product attribute was defined, with no values yet. */
export class ProductAttributeRegistered implements DomainEvent {
  constructor(
    public readonly attributeId: string,
    public readonly name: string,
  ) {}
}
