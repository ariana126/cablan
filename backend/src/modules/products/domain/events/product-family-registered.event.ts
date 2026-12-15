import { DomainEvent } from '@framework/domain';

/** A product family was defined; its attributes by name, in both orders. */
export class ProductFamilyRegistered implements DomainEvent {
  constructor(
    public readonly familyId: string,
    public readonly name: string,
    public readonly treeOrder: readonly string[],
    public readonly nameOrder: readonly string[],
  ) {}
}
