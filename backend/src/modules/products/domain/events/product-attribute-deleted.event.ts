import { DomainEvent } from '@framework/domain';

/** A product attribute no family used was deleted, with its values. */
export class ProductAttributeDeleted implements DomainEvent {
  constructor(
    public readonly attributeId: string,
    public readonly name: string,
    public readonly valueNames: readonly string[],
  ) {}
}
