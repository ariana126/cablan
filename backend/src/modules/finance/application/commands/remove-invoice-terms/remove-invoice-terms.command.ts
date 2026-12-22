import { Identity } from '@framework/domain';

/** A removal of an invoice's settlement terms (area 3b), by the signed-in user; `reason` is as typed (trimmed and required by the domain). */
export class RemoveInvoiceTermsCommand {
  constructor(
    public readonly reference: string,
    public readonly expectedVersion: number,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
