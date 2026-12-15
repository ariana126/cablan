import { DomainEvent } from '@framework/domain';

/** A product attribute took another name. No product changes with it. */
export class ProductAttributeRenamed implements DomainEvent {
  constructor(
    public readonly attributeId: string,
    public readonly previousName: string,
    public readonly newName: string,
  ) {}
}
