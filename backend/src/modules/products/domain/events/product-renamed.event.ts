import { DomainEvent } from '@framework/domain';

/**
 * A product's own name and/or code changed (the product tree added the code):
 * at least one of the two pairs differs. Its full name and code follow, but
 * they are not the product's own segment and are not recorded here.
 */
export class ProductRenamed implements DomainEvent {
  constructor(
    public readonly productId: string,
    public readonly previousName: string,
    public readonly newName: string,
    public readonly previousCode: string,
    public readonly newCode: string,
  ) {}
}
