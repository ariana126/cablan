import { InvoiceTerm } from '@finance/domain/value/invoice-terms';
import { Identity } from '@framework/domain';

/**
 * A save of an invoice's settlement terms (area 3b), by the signed-in user:
 * the whole list, in the user's order. `expectedVersion` and
 * `expectedAmount` (its unlinked part, in Rial) are what the user saw;
 * `reason` is as typed (trimmed by the domain; required while terms are in
 * force).
 */
export class SaveInvoiceTermsCommand {
  constructor(
    public readonly reference: string,
    public readonly expectedVersion: number,
    public readonly expectedAmount: bigint,
    public readonly reason: string | null,
    public readonly terms: readonly InvoiceTerm[],
    public readonly actorId: Identity,
  ) {}
}
