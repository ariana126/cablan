import { DomainEvent } from '@framework/domain';

/**
 * A product's full name and/or full code changed though nobody edited it: the
 * classification it is named and placed by did, or the code of a folder above
 * it.
 */
export class ProductFullNameChanged implements DomainEvent {
  constructor(
    public readonly productId: string,
    public readonly previousFullName: string,
    public readonly newFullName: string,
    public readonly previousFullCode: string,
    public readonly newFullCode: string,
  ) {}
}
