import { DomainEvent } from '@framework/domain';

/**
 * A product registered by its full name alone, at the root and without a
 * family. An event of its own, so that the audit trail tells it apart from a
 * classified one (`ProductRegistered`), whose fields it has.
 */
export class TemporaryProductRegistered implements DomainEvent {
  constructor(
    public readonly productId: string,
    /** Its full name: a product has no other. */
    public readonly name: string,
    public readonly code: string,
    /** Always `null`: it sits at the root. */
    public readonly folderId: string | null,
    public readonly fullName: string,
    public readonly fullCode: string,
  ) {}
}
