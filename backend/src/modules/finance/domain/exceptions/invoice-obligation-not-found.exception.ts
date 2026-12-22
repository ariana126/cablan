import { DomainException } from '@framework/domain';

/** The invoice's agreement has no such obligation (area 3b). 404 `obligation-not-found`, with a sentence of its own. */
export class InvoiceObligationNotFound extends DomainException {
  constructor(
    public readonly invoiceReference: string,
    public readonly obligationId: string,
  ) {
    super(`Invoice ${invoiceReference} has no obligation ${obligationId}`);
  }
}
